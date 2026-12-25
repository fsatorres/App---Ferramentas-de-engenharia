// Os dados do desenho: opcionais, guardados inteiros, e sem efeito nenhum sobre o cálculo.
import { comEmissao, detalharDivergenciasQuadros, novaEmissaoQuadros } from '../../estudos/emissao';
import { exportarBackup, exportarEstudo, importar, lerArquivo, type Conflito } from '../../estudos/arquivo';
import { banco } from '../../estudos/banco';
import { abrirEstudo, salvarEstudo } from '../../estudos/estudos';
import { versaoMinima } from '../../estudos/modulos';
import type { EstudoQuadros } from '../../estudos/tipos';
import { anotarPendente, lerPendentes } from '../../telas/pendentes';
import { carga, circuito, estudoQuadros, projeto, quadro } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { circuitosDoQuadro, reservasMinimas, type DadosDoUnifilar, type Projeto } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { conclusaoSugerida, montarConteudo } from './relatorio';
import { avisoDoBarramento, avisosDo } from './resumo';

const DADOS: DadosDoUnifilar = {
  barramento: 100, dps: { quantidade: 4, tensao: 275, classe: 'I+II', corrente: 12.5 }, reservas: 3, entrada: 'Eletroduto <aço> & “2”',
};

test.each([[0, 2], [1, 2], [6, 2], [7, 3], [12, 3], [13, 4], [30, 4], [31, 5], [40, 6], [60, 9], [100, 15]])(
  'reserva mínima com %i circuitos: %i', (n, minimo) => expect(reservasMinimas(n)).toBe(minimo));

test('os circuitos de um quadro incluem os quadros ligados direto nele, e não os de mais abaixo', () => {
  const p = projeto({
    quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' }), quadro('QD2', { paiId: 'QD1' })],
    circuitos: [circuito('a', 'QDG', 'A', []), circuito('b', 'QDG', 'B', [carga()]), circuito('c', 'QD1', 'C', [carga()])],
  });
  expect(['QDG', 'QD1', 'QD2'].map((id) => circuitosDoQuadro(p, id))).toEqual([3, 2, 0]);
});

// ---- Gravação ----

const antigo = (): EstudoQuadros => estudoQuadros({
  rascunhos: { QDG: { comprimento: '12,' } }, emissoes: [],
  projeto: projeto({ circuitos: [circuito('c', 'QDG', 'A', [carga({ id: 'k' })])] }),
});
const com = (mudar: (e: EstudoQuadros) => void) => {
  const e = antigo();
  mudar(e);
  return e;
};
const completo = () => com((e) => {
  e.projeto.quadros[0].unifilar = structuredClone(DADOS);
  e.projeto.circuitos[0].observacao = 'Comando por temporizador';
  e.projeto.semMedidor = true;
  e.rascunhos.QDG['unifilar:barramento'] = '1.250';
});
const versao = (texto: string) => (JSON.parse(texto) as { versao: number }).versao;

describe('gravação', () => {
  beforeEach(async () => {
    localStorage.clear();
    await Promise.all(banco.tables.map((t) => t.clear()));
  });

  test.each<[string, () => EstudoQuadros, number]>([['com tudo', completo, 5], ['sem nada', antigo, 3]])(
    '%s: volta idêntico do banco, do arquivo, do backup e da edição pendente', async (_, fazer, esperada) => {
      const e = fazer();
      const igual = (lido: unknown) => {
        const { alteradoEm: _a, versaoApp: _v, ...resto } = lido as EstudoQuadros;
        const { alteradoEm: _b, versaoApp: _w, ...original } = e;
        expect(resto).toStrictEqual(original);
      };
      anotarPendente(e);
      expect(lerPendentes().map((p) => p.problema)).toEqual(['']);
      igual(lerPendentes()[0].estudo);
      const arquivo = exportarEstudo(e);
      expect(versao(arquivo)).toBe(esperada);
      await salvarEstudo(e);
      igual(await abrirEstudo(e.id));
      const { texto, deFora } = await exportarBackup();
      expect([versao(texto), deFora]).toEqual([esperada, []]);
      for (const conteudo of [arquivo, texto]) {
        await banco.estudos.clear();
        const lido = lerArquivo(conteudo);
        if (!lido.ok) throw new Error(lido.mensagem);
        await importar(lido.conteudo, 'substituir' satisfies Conflito);
        igual(await abrirEstudo(e.id));
      }
    });

  test.each<[string, (e: EstudoQuadros) => void]>([
    ['dados do quadro', (e) => { e.projeto.quadros[0].unifilar = { barramento: null, dps: null, reservas: null, entrada: '' }; }],
    ['observação do circuito', (e) => { e.projeto.circuitos[0].observacao = 'x'; }],
    ['medidor oculto', (e) => { e.projeto.semMedidor = true; }],
    ['só um texto por terminar', (e) => { e.rascunhos.QDG['unifilar:reservas'] = '3,'; }],
  ])('%s basta para a versão 5', (_, mudar) => expect(versaoMinima(com(mudar))).toBe(5));
});

// ---- Neutralidade ----

function sortear(semente: number): Projeto {
  let s = semente;
  const um = <T,>(lista: T[]): T => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return lista[(s >>> 8) % lista.length];
  };
  const trecho = () => ({ comprimento: um([5, 30, 90, null]), eletroduto: um(['', 'E1']), secao: um([null, null, 10]) });
  const quadros = ['Q0', 'Q1', 'Q2'].map((id, i) => quadro(id, { paiId: i ? `Q${um([0, i - 1])}` : null, alimentador: trecho() }));
  return projeto({
    quadros,
    circuitos: Array.from({ length: 6 }, (_, i) => circuito(`c${i}`, um(quadros).id, um(['A', 'AB', 'ABC']), [
      carga({ id: `k${i}`, tipo: um(['agua', 'iluminacao', 'especifico']), potencia: um([0, 500, 6000]), reserva: um([false, false, true]) }),
    ], { trecho: trecho() })),
  });
}

test('com e sem os dados do desenho, e com textos deles por terminar, o resultado é o mesmo, inclusive as pendências', () => {
  let atendem = 0;
  for (let semente = 1; semente <= 25; semente++) {
    const p = sortear(semente);
    const novo: Projeto = {
      ...p, semMedidor: true, quadros: p.quadros.map((q) => ({ ...q, unifilar: { ...DADOS, barramento: 1 } })),
      circuitos: p.circuitos.map((c) => ({ ...c, observacao: 'x' })),
    };
    const doDesenho = { 'unifilar:barramento': '6,', 'unifilar:reservas': 'x', 'unifilar:tensao': '', 'unifilar:quantidade': '1,5' };
    const outros = { c0: { comprimento: '1,' }, Q1: { reservaPct: 'x' } };
    const sem = calcularComRascunhos(p, {});
    expect(calcularComRascunhos(novo, {})).toEqual(sem);
    expect(calcularComRascunhos(novo, { Q0: doDesenho, Q1: doDesenho })).toEqual(sem);
    expect(calcularComRascunhos(novo, { ...outros, Q0: doDesenho, Q1: { ...outros.Q1, ...doDesenho } })).toEqual(calcularComRascunhos(p, outros));
    atendem += Object.values(sem.circuitos).filter((c) => c.dimensionado?.atende).length;
  }
  expect(atendem).toBeGreaterThan(20);
});

test('o relatório não conta o campo do desenho entre os por terminar', () => {
  const e = { ...antigo(), rascunhos: {} };
  const outro = { ...e, rascunhos: { QDG: { 'unifilar:reservas': '3,' } } };
  expect(JSON.stringify(montarConteudo(outro))).toBe(JSON.stringify(montarConteudo(e)));
  expect(conclusaoSugerida(outro)).toBe(conclusaoSugerida(e));
});

// ---- Barramento ----

describe('barramento menor que o disjuntor geral', () => {
  const p = (barramento: number | null) => projeto({
    quadros: [quadro('QDG', { alimentador: { disjuntor: 100, secao: 50 }, unifilar: { ...DADOS, barramento } })],
    circuitos: [circuito('c', 'QDG', 'ABC', [carga({ potencia: 20000 })])],
  });
  const mensagem = 'Barramento de 63 A menor que o disjuntor geral de 100 A.';

  test('avisa, sem ser pendência nem impedir ATENDE', () => {
    const r = calcularProjeto(p(63));
    expect(r.quadros.QDG.dimensionado!.in).toBe(100);
    expect([r.atende, r.pendencias, r.quadros.QDG.avisos.includes(mensagem)]).toEqual([true, [], false]);
    expect(avisosDo(p(63), r)).toContainEqual({ alvoId: 'QDG', mensagem });
  });

  test('igual, maior, em branco ou sem disjuntor dimensionado: sem aviso', () => {
    for (const b of [100, 125, null]) expect(avisoDoBarramento(p(b).quadros[0], calcularProjeto(p(b)))).toBeNull();
    const vazio = { ...p(63), circuitos: [] };
    expect(avisoDoBarramento(vazio.quadros[0], calcularProjeto(vazio))).toBeNull();
  });

  test('com o campo por terminar, o valor antigo não gera aviso', () => {
    const rascunhos = { QDG: { 'unifilar:barramento': '12,' } };
    expect(avisosDo(p(63), calcularComRascunhos(p(63), rascunhos), rascunhos).map((a) => a.mensagem)).not.toContain(mensagem);
  });
});

// ---- Relatório e emissão ----

const DIAGRAMA = [{ nome: 'Unifilar do quadro QDG, folha 1 de 1', bytes: new Uint8Array([1]) }];
const secoes = (e: EstudoQuadros, opcoes = {}) => montarConteudo(e, opcoes).secoes;
const comDesenho = () => com((e) => {
  e.rascunhos = { QDG: { 'unifilar:barramento': '12,' } };
});

test('com o diagrama, uma seção deitada depois da árvore, com uma imagem por folha; sem ele, o conteúdo de sempre', () => {
  const e = antigo();
  const com_ = secoes(e, { diagrama: DIAGRAMA });
  const titulos = com_.map((s) => s.titulo);
  expect(titulos[titulos.indexOf('Árvore de quadros') + 1]).toBe('Diagrama unifilar');
  const secao = com_.find((s) => s.titulo === 'Diagrama unifilar')!;
  expect(secao.deitada).toBe(true);
  expect(secao.blocos).toEqual([{ imagem: DIAGRAMA[0] }]);
  expect(com_.filter((s) => s !== secao)).toEqual(secoes(e));
  expect(secoes(e).map((s) => s.titulo)).not.toContain('Diagrama unifilar');
});

test('campo do desenho por terminar: contado e listado só com o diagrama', () => {
  const e = comDesenho();
  const resumo = (opcoes = {}) => JSON.stringify(secoes(e, opcoes)[0]);
  expect(resumo()).not.toContain('Campos por terminar');
  expect(resumo({ diagrama: DIAGRAMA })).toContain('["Campos por terminar","1"]');
  const secao = secoes(e, { diagrama: DIAGRAMA }).find((s) => s.titulo === 'Diagrama unifilar')!;
  expect(JSON.stringify(secao.blocos)).toContain('Quadro QDG: Corrente do barramento');
});

describe('registro dos dados do desenho na emissão', () => {
  const emitir = (e: EstudoQuadros, comUnifilar: boolean) =>
    comEmissao(e, novaEmissaoQuadros(e, 'x', new Date(2026, 0, 5), comUnifilar));
  const doProjeto = (e: EstudoQuadros) => detalharDivergenciasQuadros(e).find((d) => d.alvoId === null)?.campos ?? [];
  const mudancas: [string, (e: EstudoQuadros) => void][] = [
    ['barramento', (e) => { e.projeto.quadros[0].unifilar = { ...DADOS, barramento: 63 }; }],
    ['DPS', (e) => { e.projeto.quadros[0].unifilar = { ...DADOS, dps: null }; }],
    ['reservas', (e) => { e.projeto.quadros[0].unifilar = { ...DADOS, reservas: 4 }; }],
    ['observação da entrada', (e) => { e.projeto.quadros[0].unifilar = { ...DADOS, entrada: 'Outra' }; }],
    ['observação de circuito', (e) => { e.projeto.circuitos[0].observacao = 'Outra'; }],
    ['medidor', (e) => { delete e.projeto.semMedidor; }],
    ['campo por terminar', (e) => { e.rascunhos.QDG['unifilar:reservas'] = '3,'; }],
  ];

  test.each(mudancas)('%s mudou depois: o projeto diverge', (_, mudar) => {
    const e = emitir(completo(), true);
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
    mudar(e);
    expect(doProjeto(e)).toEqual(['unifilar']);
  });

  test.each(mudancas)('%s mudou, mas a emissão saiu sem o diagrama: nada a apontar', (_, mudar) => {
    const e = emitir(completo(), false);
    expect(e.emissoes[0]).not.toHaveProperty('unifilar');
    mudar(e);
    expect(doProjeto(e)).toEqual([]);
  });

  test('o que é vazio não conta como mudança', () => {
    const e = emitir(antigo(), true);
    e.projeto.quadros[0].unifilar = { barramento: null, dps: null, reservas: null, entrada: '  ' };
    e.projeto.circuitos[0].observacao = '';
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
  });

  test('o registro pede a versão 5 e volta inteiro do arquivo; o leitor recusa outra forma', () => {
    const e = emitir(antigo(), true);
    expect(versaoMinima(e)).toBe(5);
    const texto = exportarEstudo(e);
    expect(versao(texto)).toBe(5);
    const lido = lerArquivo(texto);
    expect(lido.ok && lido.conteudo.tipo === 'estudo' && lido.conteudo.estudo.emissoes).toEqual(e.emissoes);
    const torto = JSON.parse(texto) as { estudo: { emissoes: { unifilar: unknown }[] } };
    torto.estudo.emissoes[0].unifilar = 1;
    expect(lerArquivo(JSON.stringify(torto)).ok).toBe(false);
  });
});
