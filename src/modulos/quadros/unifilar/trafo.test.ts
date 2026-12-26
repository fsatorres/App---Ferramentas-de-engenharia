import { unifilarDe } from '../../../estudos/unifilarEmitido';
import type { EstudoQuadros } from '../../../estudos/tipos';
import { ler, n, sobreposicoes, caixas } from '../../../testes/desenho';
import { carga, circuito, estudoQuadros, projetoComTrafo, quadro } from '../../../testes/quadros';
import type { Projeto, Transformador } from '../projeto';
import { calcularComRascunhos } from '../rascunhos';
import { desenharDiagrama, desenharFolha } from './desenho';
import { COLUNAS, montarFolhas, type Folha } from './folhas';

const folhasDe = (e: EstudoQuadros) => montarFolhas(e, calcularComRascunhos(e.projeto, e.rascunhos), new Date(2026, 11, 25));
const estudoDe = (p: Projeto, rascunhos: EstudoQuadros['rascunhos'] = {}) => estudoQuadros({ rascunhos, emissoes: [], projeto: p });
// O exemplo do projeto, com o alimentador do QDG desprezível para a queda bater com a dele.
const exemplo = (mudar: (p: Projeto) => void = () => {}, rascunhos: EstudoQuadros['rascunhos'] = {}) => {
  const p = projetoComTrafo();
  p.quadros[0].alimentador.comprimento = 0.01;
  mudar(p);
  return estudoDe(p, rascunhos);
};
const trafo = (p: Projeto): Transformador => p.quadros[1].transformador!;
const celula = (f: Folha, alvoId: string, coluna: (typeof COLUNAS)[number]) =>
  f.linhas.find((l) => l.alvoId === alvoId)!.celulas[COLUNAS.indexOf(coluna)];
const total = (f: Folha, comeco: string) => f.totais.find((t) => t.rotulo.startsWith(comeco))!;
const textos = (svg: string) => [...ler(svg).querySelectorAll('text')].map((t) => t.textContent!);

describe('exemplo do projeto', () => {
  const [qdg, qd2] = folhasDe(exemplo());

  test('a folha do quadro: trecho 1, transformador e trecho 2', () => {
    expect(qd2.entrada).toMatchObject({
      origem: 'Vem de QDG', tensoes: '380/220 V · 3F+T', disjuntor: '3P 80 A C', disjuntorEm: 'no QDG', geral: null,
      cabo: expect.stringMatching(/^3×25 \+ T \d+ mm²$/), condutores: { fases: 3, neutro: false }, marca: null,
    });
    expect(qd2.entrada!.detalhes).toEqual(['LSHF/A 70 °C · 30 m', 'queda 0,95%']);
    expect(qd2.entrada!.trafo).toMatchObject({
      tipo: 'isolador', marca: null,
      linhas: ['TR1 · Isolador', '75 kVA · Z 4%', 'Primário 380/220 V', 'Secundário 220/127 V', 'Triângulo-estrela', 'queda interna 2,07%'],
      depois: {
        tensoes: '220/127 V · 3F+N+T', disjuntor: '3P 160 A C', condutores: { fases: 3, neutro: true }, marca: null,
        cabo: expect.stringMatching(/^3×70 \(\d+\) \+ T \d+ mm²$/), detalhes: ['LSHF/A 70 °C · 5 m', 'queda 0,17%'],
      },
    });
    expect(qd2.resumo).toEqual(expect.arrayContaining(['Tensão: 220/127 V', 'Corrente antes do TR1 (380 V): 78,11 A', 'Corrente no quadro (220 V): 131,22 A']));
    expect(qd2.situacao.texto).toBe('ATENDE');
  });

  test('a tabela do quadro é toda do secundário', () => {
    expect(celula(qd2, 'c1', 'Tensão (V)')).toBe('220');
    const demandada = total(qd2, 'Corrente demandada do quadro (220 V)');
    expect(demandada.celulas[COLUNAS.indexOf('Ib (A)')]).toBe('131,22');
    expect(demandada.celulas.slice(-3)).toEqual(['131,22', '131,22', '131,22']);
    expect(total(qd2, 'Perdas')).toBeUndefined();
  });

  test('a folha de cima: corrente do primário, “via” e as perdas à parte', () => {
    expect(qdg.saidas[0]).toMatchObject({ destino: 'QD2', via: 'via TR1, 75 kVA, 380 V para 220 V', disjuntor: '3P 80 A C', condutores: { fases: 3, neutro: false }, marca: null });
    expect(celula(qdg, 'QD2', 'Tensão (V)')).toBe('380');
    expect(celula(qdg, 'QD2', 'Ib (A)')).toBe('78,11');
    expect(celula(qdg, 'QD2', 'Neutro (mm²)')).toBe('não há');
    expect(celula(qdg, 'QD2', 'A (A)')).toBe('78,11');
    expect(celula(qdg, 'QD2', 'Pot. (W)')).toBe('46.000');
    expect(qdg.linhas[0].extra).toContain('via TR1, 75 kVA, 380 V para 220 V');
    expect(total(qdg, 'Soma total').celulas[COLUNAS.indexOf('Pot. (W)')]).toBe('46.000');
    // 400 W em vazio mais 1400 W · (131,22 / 196,82)².
    expect(total(qdg, 'Perdas dos transformadores abaixo').celulas[COLUNAS.indexOf('Pot. (W)')]).toBe('1.022');
    for (const svg of [desenharFolha(qdg), desenharDiagrama(qdg)]) expect(textos(svg).join('|')).toContain('via TR1, 75 kVA, 380 V para 220 V');
  });

  test.each([['isolador', 'transformador'], ['auto', 'autotransformador']] as const)('símbolo do %s', (tipo, simbolo) => {
    const e = exemplo((p) => { trafo(p).tipo = tipo; if (tipo === 'auto') trafo(p).ligacao = 'estrela-estrela'; });
    const f = folhasDe(e)[1];
    for (const svg of [desenharFolha(f), desenharDiagrama(f)]) {
      const raiz = ler(svg);
      expect(raiz.querySelectorAll(`[data-simbolo="${simbolo}"]`)).toHaveLength(1);
      // O disjuntor do trecho 1 e o geral, que é o do trecho 2.
      expect(raiz.querySelectorAll('[data-parte="diagrama"] > [data-simbolo="disjuntor"]').length).toBe(2);
      expect(textos(svg)).toEqual(expect.arrayContaining(['Geral', '3P 160 A C', '75 kVA · Z 4%']));
      expect(sobreposicoes(svg)).toEqual([]);
    }
  });
});

describe('nunca ATENDE sem transformador em ordem', () => {
  test('sobrecarregado: marcado no desenho dele, na saída de cima e nas folhas abaixo', () => {
    const e = exemplo((p) => {
      trafo(p).potencia = 45;
      p.quadros.push(quadro('QD3', { paiId: 'QD2' }));
      p.circuitos.push(circuito('c3', 'QD3', 'ABC', [carga({ potencia: 1000 })]));
    });
    const [qdg, qd2, qd3] = folhasDe(e);
    expect(qd2.entrada!.trafo!.marca).toBe('NÃO ATENDE');
    expect(qd2.situacao).toMatchObject({ alerta: true, texto: expect.stringContaining('NÃO ATENDE') });
    expect(qdg.saidas[0].marca).toContain('NÃO ATENDE');
    expect(qd3.notas.map((x) => x.texto)).toContain('Alimentador ou transformador acima deste quadro com problema: QD2 (NÃO ATENDE).');
    expect(textos(desenharFolha(qd2))).toContain('NÃO ATENDE');
  });

  test('sem dados de placa: pendente, com “–” no que não foi calculado', () => {
    const [qdg, qd2] = folhasDe(exemplo((p) => { trafo(p).impedancia = null; }));
    expect(qd2.entrada!.trafo!.marca).toBe('PENDENTE');
    expect(qd2.entrada!.trafo!.linhas[1]).toBe('75 kVA · Z –%');
    expect(qd2.entrada!.marca).toBe('PENDENTE');
    expect(qd2.situacao.texto).not.toBe('ATENDE');
    expect(celula(qdg, 'QD2', 'A (A)')).toBe('–');
    expect(total(qdg, 'Perdas').celulas[COLUNAS.indexOf('Pot. (W)')]).toBe('–');
  });

  test.each(['potencia', 'tensaoLinha', 'impedancia'])('%s por terminar: nunca o valor antigo', (campo) => {
    const [qdg, qd2] = folhasDe(exemplo(() => {}, { 'QD2:trafo': { [campo]: '7,' } }));
    expect(qd2.entrada!.trafo!.marca).toContain('PENDENTE');
    const ditos = qd2.entrada!.trafo!.linhas.join('|');
    expect(ditos).toContain({ potencia: '– kVA', tensaoLinha: 'Secundário –/127 V', impedancia: 'Z –%' }[campo]!);
    if (campo === 'potencia') expect(qdg.saidas[0].via).toBe('via TR1, – kVA, 380 V para 220 V');
    if (campo === 'tensaoLinha') {
      expect(qdg.saidas[0].via).toBe('via TR1, 75 kVA, 380 V para – V');
      expect(celula(qd2, 'c1', 'Tensão (V)')).toBe('–');
    }
  });

  test('comprimento do trecho 2 por terminar', () => {
    const [, qd2] = folhasDe(exemplo(() => {}, { 'QD2:secundario': { comprimento: '5,' } }));
    expect(qd2.entrada!.trafo!.depois.detalhes[0]).toContain('comprimento –');
    expect(qd2.entrada!.trafo!.depois.marca).toContain('PENDENTE');
  });
});

describe('a corrente maior que as fases, sem circuito que a explique', () => {
  test('o grupo de ligação abaixo não é atribuído a um trecho', () => {
    // Cargas diferentes nas três fases do secundário e outra no QDG: a pior posição do grupo passa da mostrada.
    const e = exemplo((p) => {
      p.circuitos = [
        circuito('a', 'QD2', 'A', [carga({ potencia: 12700, unidade: 'VA' })]),
        circuito('q', 'QDG', 'C', [carga({ potencia: 11000, unidade: 'VA' })]),
      ];
    });
    const [qdg] = folhasDe(e);
    const ditos = [...qdg.resumo, ...qdg.totais.map((t) => t.rotulo)].join('|');
    expect(ditos).toContain('pior posição do grupo de ligação abaixo');
    expect(ditos).not.toContain('maior trecho');
  });
});

const LONGO = 'Transformador de isolamento da central de água gelada do edifício anexo, WWWWW MMMMM';
describe.each([['curtos', 'TR1'], ['longos', LONGO], ['longos sem espaço', 'W'.repeat(90)]])('nomes %s: nada por cima de nada', (_, nome) => {
  test.each([
    ['QDG', 1, 'isolador'], ['QDG', 18, 'auto'], [null, 3, 'isolador'], [null, 18, 'auto'],
  ] as const)('transformador abaixo de %s, %i saídas, %s', (paiId, quantas, tipo) => {
    const e = exemplo((p) => {
      const q = p.quadros[1];
      q.paiId = paiId;
      q.nome = nome === 'TR1' ? 'QD2' : nome;
      p.quadros[0].nome = q.nome;
      q.unifilar = { barramento: 100, dps: { quantidade: 4, tensao: 275, classe: 'I+II', corrente: 60 }, reservas: 4, entrada: LONGO };
      Object.assign(trafo(p), { nome, tipo, ...(tipo === 'auto' && { ligacao: 'estrela-estrela' }), potencia: 45 });
      p.circuitos = Array.from({ length: quantas }, (_, i) => circuito(`c${i}`, 'QD2', 'ABC'[i % 3], [carga({ potencia: 4000 })], { nome, numero: String(i + 1) }));
      p.aDistribuir = [carga()];
      p.recomecarNoTransformador = { motivo: `${LONGO}. `.repeat(4).trim() };
    });
    for (const f of folhasDe(e)) {
      for (const svg of [desenharFolha(f), desenharDiagrama(f)]) expect(sobreposicoes(svg)).toEqual([]);
      const raiz = ler(desenharFolha(f));
      const [d, t, c] = ['diagrama', 'tabela', 'carimbo'].map((parte) => {
        const { textos: a, tracos: b } = caixas(raiz.querySelector(`[data-parte="${parte}"]`)!);
        return { topo: Math.min(...[...a, ...b].map((x) => x.y1)), base: Math.max(...[...a, ...b].map((x) => x.y2)) };
      });
      expect(d.base).toBeLessThan(t.topo);
      expect(t.base).toBeLessThan(c.topo);
      for (const x of raiz.querySelectorAll('text')) expect(n(x, 'font-size') * 0.716).toBeGreaterThanOrEqual(1.8);
    }
  });
});

test('quadro de cima cheio, com as perdas na soma: a tabela não entra no carimbo', () => {
  const e = exemplo((p) => {
    p.circuitos.push(...Array.from({ length: 40 }, (_, i) => circuito(`g${i}`, 'QDG', 'ABC'[i % 3], [carga()], { nome: LONGO, numero: String(i + 1) })));
  });
  for (const f of folhasDe(e)) {
    const raiz = ler(desenharFolha(f));
    expect(sobreposicoes(desenharFolha(f))).toEqual([]);
    const { tracos: tabela } = caixas(raiz.querySelector('[data-parte="tabela"]')!);
    expect(Math.max(...tabela.map((x) => x.y2))).toBeLessThan(267);
  }
});

test('ao lado do transformador, a queda interna; e a comparação de revisões a enxerga', () => {
  const e = exemplo();
  expect(folhasDe(e)[1].entrada!.trafo!.linhas).toContain('queda interna 2,07%');
  const [, qd2] = unifilarDe(e, calcularComRascunhos(e.projeto, e.rascunhos)).quadros;
  expect(qd2.quedaInterna).toBeCloseTo(2.07, 2);
});

test('o nome comprido não fica sob a marca comprida no desenho do Word', () => {
  const e = exemplo((p) => {
    p.quadros[1].nome = 'Quadro de distribuição de um nome bem comprido';
    p.circuitos[0].trecho.disjuntor = 10;
    p.circuitos.push(circuito('sem', 'QD2', 'A', [carga({ potencia: 100 })], { trecho: { comprimento: null } }));
  });
  const [qdg] = folhasDe(e);
  expect(qdg.saidas[0].marca).toBe('NÃO ATENDE, PENDENTE NO QUADRO');
  for (const svg of [desenharFolha(qdg), desenharDiagrama(qdg)]) expect(sobreposicoes(svg)).toEqual([]);
});

const NOTA = 'ΔV acum. contada a partir do secundário do TR1, por escolha do projeto. Motivo: Tap ajustado';
const notasDe = (f: Folha) => f.notas.map((x) => x.texto);
const recomecado = (p: Projeto) => {
  p.recomecarNoTransformador = { motivo: 'Tap ajustado' };
  p.quadros.push(quadro('QD3', { paiId: 'QD2' }));
};

test('recomeçando, toda folha abaixo de um transformador diz de onde a queda se conta; a de cima não', () => {
  const [qdg, qd2, qd3] = folhasDe(exemplo(recomecado));
  expect(notasDe(qdg)).not.toContain(NOTA);
  expect(notasDe(qd2)).toContain(NOTA);
  expect(notasDe(qd3)).toContain(NOTA);
  for (const svg of [desenharFolha(qd3), desenharDiagrama(qd3)]) {
    expect(textos(svg).join(' ')).toContain('Tap ajustado');
    expect(sobreposicoes(svg)).toEqual([]);
  }
  // Sem o motivo o recomeço não vale, e nada se diz.
  for (const f of folhasDe(exemplo((p) => { p.recomecarNoTransformador = { motivo: ' ' }; }))) expect(notasDe(f).join()).not.toContain('ΔV acum.');
});

test('o motivo comprido quebra em linhas, inteiro', () => {
  const motivo = 'O tap do transformador foi ajustado em campo para compensar a queda até o primário, conforme o laudo de medição feito na obra.';
  const [, qd2] = folhasDe(exemplo((p) => { p.recomecarNoTransformador = { motivo }; }));
  for (const svg of [desenharFolha(qd2), desenharDiagrama(qd2)]) {
    const ditos = textos(svg).join(' ');
    expect(ditos).toContain('laudo');
    expect(ditos).toContain('feito na obra.');
  }
});
