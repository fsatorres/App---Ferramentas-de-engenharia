import { estudoComQuadroAbaixo } from '../../testes/jusante';
import { carga, circuito, quadro } from '../../testes/quadros';
import { calcularComRascunhos } from './rascunhos';
import { montarConteudo } from './relatorio';
import {
  cargasQueImpedem, instaladaNoQuadro, linhasDosQuadrosAbaixo, nomesDosQuadros, potenciaDoQuadro, situacaoDoQuadro, situacaoDoTrecho,
} from './resumo';
import { desenharFolha } from './unifilar/desenho';
import { montarFolhas } from './unifilar/folhas';
import { COLUNAS } from './unifilar/tabela';

type Estudo = ReturnType<typeof estudoComQuadroAbaixo>;
const calc = (e: Estudo) => calcularComRascunhos(e.projeto, e.rascunhos);
const linhaQD1 = (e: Estudo) => linhasDosQuadrosAbaixo(e.projeto, calc(e), 'QDG', e.rascunhos)[0];
const folhas = (e: Estudo) => montarFolhas(e, calc(e), new Date(2026, 11, 25));
const celula = (celulas: string[], coluna: (typeof COLUNAS)[number]) => celulas[COLUNAS.indexOf(coluna)];
const doWord = (e: Estudo, titulo: string) => montarConteudo(e).secoes.flatMap((s) => s.blocos)
  .flatMap((b) => ('tabela' in b ? [b.tabela] : [])).find((t) => t.titulo === titulo)!.linhas;
const reprovar = (e: Estudo, id = 'QD1-3') => {
  const c = e.projeto.circuitos.find((x) => x.id === id)!;
  c.trecho = { ...c.trecho, secao: 1.5, comprimento: 300 };
  return e;
};

describe('a linha do quadro de baixo não parece melhor que o que há nele', () => {
  test('circuito reprovado dentro dele: tabela, Word e folha dizem, e onde', () => {
    const e = reprovar(estudoComQuadroAbaixo());
    expect(situacaoDoTrecho(e.projeto, calc(e).quadros.QD1).texto).toBe('ATENDE'); // o alimentador, sozinho
    expect(linhaQD1(e)).toMatchObject({ classe: 'nao-atende', situacao: 'NÃO ATENDE', onde: 'no quadro' });
    expect(doWord(e, 'QDG: proteção e queda').at(-1)!.at(-1)).toBe('NÃO ATENDE (no quadro)');
    const [f] = folhas(e);
    expect(f.linhas.at(-1)!.marca).toBe('NÃO ATENDE NO QUADRO');
    expect(f.saidas.find((s) => s.tipo === 'quadro')!.marca).toBe('NÃO ATENDE NO QUADRO');
  });

  test('num neto também; a árvore diz o mesmo', () => {
    const e = estudoComQuadroAbaixo();
    e.projeto.quadros.push(quadro('QD2', { paiId: 'QD1' }));
    e.projeto.circuitos.push(circuito('n', 'QD2', 'A', [carga()], { trecho: { comprimento: null } }));
    const r = calc(e);
    expect(linhaQD1(e).classe).toBe('pendente');
    expect(situacaoDoQuadro(e.projeto, r, 'QD1').classe).toBe('pendente');
    expect(situacaoDoQuadro(e.projeto, r, 'QDG').classe).toBe('pendente');
  });

  test('projetos sorteados: nenhuma linha melhor que um item abaixo dela', () => {
    let x = 7;
    const ate = (n: number) => { x = (x * 48271) % 2147483647; return x % n; };
    const PESO = { sem: 0, atende: 0, pendente: 1, 'nao-atende': 2 };
    let ruins = 0;
    for (let i = 0; i < 60; i++) {
      const e = estudoComQuadroAbaixo();
      e.projeto.quadros.push(quadro('QD2', { paiId: ate(2) ? 'QD1' : 'QDG' }));
      e.projeto.circuitos.push(circuito('n', 'QD2', 'A', ate(4) ? [carga({ potencia: 500 + ate(5) * 500 })] : []));
      for (const c of e.projeto.circuitos) {
        if (!ate(8)) c.trecho = { ...c.trecho, secao: 1.5, comprimento: 300 };
        if (!ate(12)) c.trecho = { ...c.trecho, comprimento: null };
      }
      const r = calc(e);
      const linhas = e.projeto.quadros.flatMap((q) => linhasDosQuadrosAbaixo(e.projeto, r, q.id, {}));
      for (const l of linhas) {
        const q = e.projeto.quadros.find((y) => y.id === l.id)!;
        const itens = [
          r.quadros[q.id], ...e.projeto.circuitos.filter((c) => c.quadroId === q.id).map((c) => r.circuitos[c.id]),
        ].map((t) => situacaoDoTrecho(e.projeto, t));
        const dosFilhos = e.projeto.quadros.filter((y) => y.paiId === q.id).map((y) => situacaoDoQuadro(e.projeto, r, y.id));
        const pior = Math.max(...[...itens, ...dosFilhos].map((s) => PESO[s.classe]));
        ruins += pior > 0 ? 1 : 0;
        expect(PESO[l.classe]).toBeGreaterThanOrEqual(pior);
        expect(l.classe).toBe(situacaoDoQuadro(e.projeto, r, l.id).classe);
      }
    }
    expect(ruins).toBeGreaterThan(20);
  });
});

test.each([
  ['vazio', []],
  ['só com reserva', [circuito('r', 'QD1', 'A', [carga({ reserva: true })])]],
])('quadro de baixo %s conta 0 na "Soma total" e diz por que não entra', (_, dele) => {
  const e = estudoComQuadroAbaixo();
  e.projeto.circuitos = [...e.projeto.circuitos.filter((c) => c.quadroId === 'QDG'), ...dele];
  const [f] = folhas(e);
  expect(celula(f.totais[0].celulas, 'Pot. (W)')).toBe('8.500');
  expect(f.totais[0].celulas.slice(-3)).not.toContain('–');
  expect(f.linhas.at(-1)!.extra).toContain('não entra na demanda');
  expect(linhaQD1(e).motivo).toContain('não entra na demanda');
});

test.each([0, NaN])('carga com potência %s é incompleta em toda parte', (potencia) => {
  const e = estudoComQuadroAbaixo();
  e.projeto.circuitos.push(circuito('x', 'QD1', 'A', [carga({ potencia: 1000 }), carga({ potencia })]));
  const [dele, doFilho] = folhas(e);
  expect(celula(doFilho.totais[0].celulas, 'Pot. (W)')).toBe('–');
  expect(celula(dele.totais[0].celulas, 'Pot. (W)')).toBe('–');
  expect(potenciaDoQuadro(e.projeto, 'QD1')).toBeNull();
  expect(instaladaNoQuadro(e.projeto, 'QDG')).toEqual({ propria: expect.closeTo(8.5), total: NaN });
  expect(linhaQD1(e).potencia).toBeNull();
});

test('a corrente do quadro de baixo sai mesmo sem o comprimento do alimentador, como na folha e no Word', () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.quadros[1].alimentador.comprimento = null;
  expect(linhaQD1(e).ib).toBe('18,72 A');
  expect(celula(folhas(e)[0].linhas.at(-1)!.celulas, 'Ib (A)')).toBe('18,72');
  expect(doWord(e, 'QDG: cargas e cabos').at(-1)![5]).toBe('18,72');
});

test('o rótulo da soma diz o que a soma por fase é, só quando há quadros', () => {
  const [dele, doFilho] = folhas(estudoComQuadroAbaixo());
  expect(dele.totais[0]).toMatchObject({
    rotulo: 'Soma total', nota: 'Fases: circuitos sem fator de demanda; quadros já com a demanda e a reserva deles',
  });
  expect(doFilho.totais[0].nota).toBeUndefined();
  expect(desenharFolha(dele)).toContain(dele.totais[0].nota!);
});

test('quadros de nomes iguais se distinguem', () => {
  const e = estudoComQuadroAbaixo();
  e.projeto.quadros.push(quadro('outro', { nome: 'QD1', paiId: 'QDG' }));
  expect([...nomesDosQuadros(e.projeto).values()]).toEqual(['QDG', 'QD1', 'QD1 (2)']);
  expect(linhasDosQuadrosAbaixo(e.projeto, calc(e), 'QDG', {}).map((l) => l.nome)).toEqual(['QD1', 'QD1 (2)']);
});

test('carga com o fator alterado sem motivo continua entre o que impede a demanda', () => {
  const c = circuito('x', 'QDG', 'A', [carga({ tipo: 'especifico', ajuste: { fator: 0.5, motivo: '', daTabela: null } })]);
  expect(cargasQueImpedem(estudoComQuadroAbaixo().projeto, {}, [c])).toHaveLength(1);
});

test.each([
  ['circuito ainda sem carga', [circuito('x', 'QD1', 'A', [])], '8.500'],
  ['circuito sem carga ao lado de reserva', [circuito('x', 'QD1', 'A', []), circuito('r', 'QD1', 'A', [carga({ reserva: true })])], '8.500'],
  ['carga sem potência válida', [circuito('x', 'QD1', 'A', [carga({ potencia: 0 })])], '–'],
])('na "Soma total" o quadro de baixo com %s segue o que a linha dele diz', (_, dele, soma) => {
  const e = estudoComQuadroAbaixo();
  e.projeto.circuitos = [...e.projeto.circuitos.filter((c) => c.quadroId === 'QDG'), ...dele];
  expect(celula(folhas(e)[0].totais[0].celulas, 'Pot. (W)')).toBe(soma);
});
