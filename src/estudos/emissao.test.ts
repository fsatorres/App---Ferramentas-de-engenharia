import pacote from '../../package.json';
import { cabo, comInstalacao, entrada, estudo } from '../testes/dados';
import { calcular } from '../modulos/queda-tensao/calculo';
import { nomeArquivo } from '../relatorio/modelo';
import { calcularProjeto } from '../modulos/quadros/calculo';
import { carga, circuito, estudoQuadros, projeto, quadro } from '../testes/quadros';
import { comEmissao, emissaoDaRevisao, juntarEmissoes, novaEmissao, normalizarRevisao, proximaRevisao } from './emissao';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from './emissaoQuadros';
import type { EstudoQuadros } from './tipos';

test('a emissão guarda o resultado de cada cenário, a data local e a versão', () => {
  const e = estudo({ cenarios: [{ id: 'c1', nome: 'A', entrada: entrada({ cabo: cabo() }), rascunho: null }] });
  const saida = calcular(e.cenarios[0].entrada!);
  expect(novaEmissao(e, ' Inicial ', new Date(2026, 0, 5, 23, 30))).toEqual({
    revisao: '01', data: '2026-01-05', descricao: 'Inicial', versaoApp: pacote.version,
    resultados: [{
      cenarioId: 'c1', quedaPct: saida.ok && saida.resultado.quedaPct, limitePct: 4, atende: true,
    }],
  });
});

test('reemitir a mesma revisão substitui o registro, que passa a ser o último', () => {
  const de = (revisao: string, descricao: string) => ({
    revisao, descricao, data: '2026-01-01', versaoApp: '1', resultados: [],
  });
  const e = estudo({ emissoes: [de('00', 'a'), de('01', 'b')] });
  expect(comEmissao(e, de('00', 'c')).emissoes.map((x) => x.descricao)).toEqual(['b', 'c']);
  expect(comEmissao(e, de('02', 'd')).emissoes.map((x) => x.descricao)).toEqual(['a', 'b', 'd']);
});

test.each([['00', '01'], ['9', '10'], ['09', '10'], ['A', 'B'], ['b', 'c'], ['Z', null], ['1A', null], ['', null]])(
  'depois da revisão %j vem %j', (atual, proxima) => {
    expect(proximaRevisao(atual)).toBe(proxima);
  });

test.each([['00', '00'], [' 00 ', '00'], ['R00', '00'], ['r 01', '01'], ['  A   1 ', 'A 1'], ['R', 'R'], ['Rev', 'Rev']])(
  'a revisão %j vale como %j', (escrita, vale) => {
    expect(normalizarRevisao(escrita)).toBe(vale);
  });

test('grafias da mesma revisão são uma só, inclusive contra registros antigos', () => {
  const antigo = { revisao: 'R00 ', descricao: 'a', data: '2026-01-01', versaoApp: '1', resultados: [] };
  const e = estudo({ revisao: ' r00', emissoes: [antigo] });
  expect(emissaoDaRevisao(e)).toBe(antigo);
  const nova = novaEmissao(e, 'b', new Date(2026, 0, 2));
  expect(nova.revisao).toBe('00');
  expect(comEmissao(e, nova).emissoes).toEqual([nova]);
  expect(proximaRevisao('R01 ')).toBe('02');
  expect(nomeArquivo(e)).toBe(nomeArquivo(estudo({ revisao: '00' })));
});

test('com instalação, a emissão guarda Iz e a situação geral', () => {
  const e = estudo({ cenarios: [{ id: 'c1', nome: 'A', entrada: comInstalacao(), rascunho: null }] });
  const [emitido] = novaEmissao(e, '', new Date(2026, 0, 5)).resultados;
  expect(emitido.atende).toBe(false);
  expect(emitido.iz).toBeCloseTo(10.8, 10);
});

test('sem instalação, a emissão não ganha o campo iz', () => {
  expect(novaEmissao(estudo(), '', new Date(2026, 0, 5)).resultados[0]).not.toHaveProperty('iz');
});

describe('projeto de quadros', () => {
  const base = () => estudoQuadros({
    rascunhos: {},
    emissoes: [],
    projeto: projeto({
      quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' })],
      circuitos: [
        circuito('c1', 'QD1', 'A', [carga({ id: 'k1' })]),
        circuito('c2', 'QD1', 'B', [carga({ id: 'k2', potencia: 2000 })]),
        circuito('r', 'QD1', 'C', [carga({ id: 'k3', reserva: true })]),
      ],
    }),
  });
  const emitir = (e: EstudoQuadros) => comEmissao(e, novaEmissaoQuadros(e, ' Inicial ', new Date(2026, 0, 5)));
  const depois = (mudar: (e: EstudoQuadros) => void) => {
    const e = structuredClone(emitir(base()));
    mudar(e);
    return detalharDivergenciasQuadros(e);
  };

  test('a emissão guarda o projeto, cada quadro e cada circuito', () => {
    const e = base();
    const r = calcularProjeto(e.projeto);
    const emissao = novaEmissaoQuadros(e, ' Inicial ', new Date(2026, 0, 5));
    expect(emissao).toMatchObject({
      revisao: '00', data: '2026-01-05', descricao: 'Inicial', atende: r.atende, demandaKva: r.demanda!.demandaKva,
    });
    expect(emissao.resultados.map((x) => x.alvoId)).toEqual(['QDG', 'QD1', 'c1', 'c2', 'r']);
    const { ib, quedaAcumuladaPct, dimensionado } = r.circuitos.c2;
    expect(dimensionado!.secao).toBeGreaterThan(0);
    expect(emissao.resultados[3]).toEqual({
      alvoId: 'c2', nome: 'c2', secao: dimensionado!.secao, in: dimensionado!.in, ib, iz: dimensionado!.iz, quedaAcumuladaPct, atende: true,
    });
    // Só com reservas não há o que afirmar.
    expect(emissao.resultados[4]).toMatchObject({ secao: 0, in: 0, iz: 0, atende: false });
  });

  test('emitido na 0.4.2 com a queda do alimentador menor que a real: diverge a queda, dele e dos circuitos; só trifásico, nada', () => {
    const emitidoAntes = (fases: string[]) => {
      const e = base();
      e.projeto.quadros = [quadro('QDG', { alimentador: { comprimento: 15 } })];
      e.projeto.circuitos = fases.map((f, i) => circuito(`c${i}`, 'QDG', f, [carga({ id: `k${i}`, tipo: 'especifico', potencia: 5500, unidade: 'W', fp: 1 })]));
      return emitir(e);
    };
    const e = emitidoAntes(['AB', 'AB', 'C']);
    e.emissoes[0].versaoApp = '0.4.2';
    for (const x of e.emissoes[0].resultados) x.quedaAcumuladaPct -= 0.3; // o que a conta por fase deixava de fora
    expect(detalharDivergenciasQuadros(e).map((d) => [d.alvoId, d.campos, d.situacao]))
      .toEqual(['QDG', 'c0', 'c1', 'c2'].map((id) => [id, ['quedaAcumuladaPct'], null]));
    const trifasico = emitidoAntes(['ABC', 'ABC']);
    // O valor que a 0.4.2 dava: √3 · I · L · R sobre 220 V.
    const { ib, dimensionado } = calcularProjeto(trifasico.projeto).quadros.QDG;
    trifasico.emissoes[0].resultados[0].quedaAcumuladaPct = Math.sqrt(3) * ib * 0.015 * dimensionado!.calculo.rCorrigido / 220 * 100;
    expect(detalharDivergenciasQuadros(trifasico)).toEqual([]);
  });

  test('queda de alimentador que mudou em emissão anterior à 0.4.3 leva a marca da correção; sem mudança, sem queda ou emitida depois, não', () => {
    const marcados = (versaoApp: string, mudar: (e: EstudoQuadros) => void = (e) => { e.emissoes[0].resultados[1].quedaAcumuladaPct -= 0.1; }) =>
      depois((e) => { e.emissoes[0].versaoApp = versaoApp; mudar(e); }).filter((d) => d.quedaCorrigida).map((d) => d.alvoId);
    expect(marcados('0.4.2')).toEqual(['QD1']);
    expect(marcados('0.3.10')).toEqual(['QD1']);
    for (const versao of ['0.4.3', '0.4.10', '0.10.0', '1.0.0']) expect(marcados(versao)).toEqual([]);
    expect(marcados('0.4.2', () => {})).toEqual([]);
    expect(marcados('0.4.2', (e) => { e.projeto.circuitos[0].trecho.comprimento = null; })).toEqual([]);
  });

  test('emitido na 0.5.0 com duas fases, neutro e FP diferentes: diverge a queda desse circuito; os outros e o alimentador, nada', () => {
    const e = base();
    const va = (id: string, potencia: number, fp: number) => carga({ id, potencia, unidade: 'VA', fp });
    const trecho = { comprimento: 100, secao: 70 };
    e.projeto.quadros = [quadro('QDG')];
    e.projeto.circuitos = [
      circuito('misto', 'QDG', 'AB', [va('k1', 22930, 1), va('k2', 677, 0.5)], { comNeutro: true, trecho }),
      circuito('igual', 'QDG', 'AB', [va('k3', 9000, 0.9), va('k4', 677, 0.9)], { comNeutro: true, trecho }),
      circuito('semNeutro', 'QDG', 'CA', [va('k5', 9000, 1), va('k6', 677, 0.5)], { trecho }),
    ];
    const emitido = emitir(e);
    emitido.emissoes[0].versaoApp = '0.5.0';
    const doMisto = emitido.emissoes[0].resultados.find((x) => x.alvoId === 'misto')!;
    expect(doMisto.atende).toBe(false);
    // O que a 0.5.0 dava ao circuito: 3,9048%, dentro dos 4%.
    Object.assign(doMisto, { quedaAcumuladaPct: calcularProjeto(e.projeto).quadros.QDG.quedaAcumuladaPct + 3.904808540148056, atende: true });
    expect(detalharDivergenciasQuadros(emitido)).toEqual([
      { alvoId: 'misto', nome: 'misto', presenca: 'mantido', campos: ['quedaAcumuladaPct'], situacao: { emitida: true, atual: false }, duasFasesCorrigida: true },
    ]);
  });

  // QDG alimentado; `misto`: duas fases com neutro e FP diferentes. Os outros não são desse tipo.
  const comDuasFases = () => {
    const e = base();
    const va = (id: string, potencia: number, fp: number) => carga({ id, potencia, unidade: 'VA', fp });
    const trecho = { comprimento: 20 };
    e.projeto.quadros = [quadro('QDG', { alimentador: { comprimento: 15 } })];
    e.projeto.circuitos = [
      circuito('misto', 'QDG', 'AB', [va('k1', 5000, 1), va('k2', 600, 0.5)], { comNeutro: true, trecho }),
      circuito('igual', 'QDG', 'AB', [va('k3', 5000, 0.9), va('k4', 600, 0.9)], { comNeutro: true, trecho }),
      circuito('semNeutro', 'QDG', 'CA', [va('k5', 5000, 1), va('k6', 600, 0.5)], { trecho }),
      circuito('tri', 'QDG', 'ABC', [va('k7', 5000, 1), va('k8', 600, 0.5)], { comNeutro: true, trecho }),
    ];
    return emitir(e);
  };
  const notas = (versaoApp: string, mudados: string[]) => {
    const e = comDuasFases();
    e.emissoes[0].versaoApp = versaoApp;
    for (const x of e.emissoes[0].resultados) if (mudados.includes(x.alvoId)) x.quedaAcumuladaPct -= 0.1;
    const d = detalharDivergenciasQuadros(e);
    return { alimentadores: d.filter((x) => x.quedaCorrigida).map((x) => x.alvoId), duasFases: d.filter((x) => x.duasFasesCorrigida).map((x) => x.alvoId) };
  };

  test('a nota da 0.6.0 pede mudança na queda do próprio circuito, não só na acumulada', () => {
    const mudou = (campo: 'QDG' | 'todos') => {
      const e = comDuasFases();
      e.emissoes[0].versaoApp = '0.5.0';
      // O alimentador ficou mais comprido: todas as acumuladas sobem o mesmo.
      if (campo === 'QDG') e.projeto.quadros[0].alimentador.comprimento = 25;
      else e.projeto.circuitos[0].trecho.comprimento = 25;
      return detalharDivergenciasQuadros(e).filter((x) => x.campos.includes('quedaAcumuladaPct')).map((x) => [x.alvoId, x.duasFasesCorrigida]);
    };
    expect(mudou('QDG')).toEqual(['QDG', 'misto', 'igual', 'semNeutro', 'tri'].map((id) => [id, undefined]));
    expect(mudou('todos')).toEqual([['misto', true]]);
  });

  test.each([
    ['0.4.2', ['QDG'], ['QDG'], []],
    ['0.4.2', ['misto'], [], ['misto']],
    ['0.4.3', ['misto'], [], ['misto']],
    ['0.5.0', ['misto'], [], ['misto']],
    ['0.5.0', ['QDG'], [], []],
    ['0.5.0', ['igual', 'semNeutro', 'tri'], [], []],
    ['0.4.2', ['igual', 'semNeutro', 'tri'], [], []],
    ['0.4.2', ['QDG', 'misto', 'igual'], ['QDG'], []], // só a do alimentador, que todas acumulam
    ['0.6.0', ['QDG', 'misto'], [], []],
  ])('emitido na %s com a queda mudada em %j: correção dos alimentadores em %j e das duas fases em %j', (versao, mudados, alimentadores, duasFases) => {
    expect(notas(versao, mudados)).toEqual({ alimentadores, duasFases });
  });

  test('sem emissão, ou sem mudança, nada diverge', () => {
    expect(detalharDivergenciasQuadros(base())).toEqual([]);
    expect(depois(() => {})).toEqual([]);
    // Nome e descrição não são resultados.
    expect(depois((e) => { e.nome = 'Outro'; e.projeto.circuitos[0].nome = 'Outro'; })).toEqual([]);
  });

  test('mudar uma carga aponta a demanda, o circuito e os quadros acima, e não os outros', () => {
    const d = depois((e) => { e.projeto.circuitos[1].cargas[0].potencia = 2500; });
    expect(d.map((x) => x.alvoId)).toEqual(expect.arrayContaining([null, 'QDG', 'QD1', 'c2']));
    expect(d.find((x) => x.alvoId === null)).toEqual({ alvoId: null, nome: 'Galpão de exemplo', presenca: 'mantido', campos: ['demandaKva'], situacao: null });
    expect(d.find((x) => x.alvoId === 'c2')!.campos).toContain('ib');
    expect(d.find((x) => x.alvoId === 'r')).toBeUndefined();
  });

  test('fixar seção e disjuntor maiores aponta seção, In, Iz e queda só no circuito', () => {
    const d = depois((e) => { Object.assign(e.projeto.circuitos[0].trecho, { secao: 10, disjuntor: 32 }); });
    expect(d).toEqual([{ alvoId: 'c1', nome: 'c1', presenca: 'mantido', campos: ['secao', 'in', 'iz', 'quedaAcumuladaPct'], situacao: null }]);
  });

  test('o que deixou de ter como calcular diverge, com a situação', () => {
    const d = depois((e) => { e.projeto.circuitos[0].trecho.comprimento = null; });
    expect(d.find((x) => x.alvoId === 'c1')).toMatchObject({ campos: expect.arrayContaining(['secao', 'in', 'iz']), situacao: { emitida: true, atual: false } });
    expect(d.find((x) => x.alvoId === null)).toMatchObject({ situacao: { emitida: true, atual: false } });
  });

  test('circuito novo e circuito excluído são ditos pelo nome', () => {
    const d = depois((e) => {
      e.projeto.circuitos[1] = { ...e.projeto.circuitos[1], id: 'c9', nome: '', numero: '7', cargas: [carga({ id: 'k9', potencia: 2000 })] };
    });
    expect(d).toEqual([
      { alvoId: 'c9', nome: 'Circuito 7', presenca: 'novo', campos: [], situacao: null },
      { alvoId: 'c2', nome: 'c2', presenca: 'excluido', campos: [], situacao: null },
    ]);
  });

  test('uma emissão por revisão; a junção mantém a local', () => {
    const e = emitir(emitir(base()));
    expect(e.emissoes).toHaveLength(1);
    expect(emissaoDaRevisao(e)).toBe(e.emissoes[0]);
    const doArquivo = [{ ...e.emissoes[0], descricao: 'arquivo' }, { ...e.emissoes[0], revisao: '01' }];
    expect(juntarEmissoes(doArquivo, e.emissoes)).toEqual([e.emissoes[0], doArquivo[1]]);
  });

  test('campo por terminar não sai como calculado na emissão', () => {
    const e = base();
    e.rascunhos = { c1: { comprimento: '12,' } };
    const emissao = novaEmissaoQuadros(e, '', new Date(2026, 0, 5));
    expect(emissao.atende).toBe(false);
    expect(emissao.resultados.find((x) => x.alvoId === 'c1')).toMatchObject({ secao: 0, atende: false });
  });

  test('o texto por terminar diverge do que se emitiu', () => {
    const d = depois((e) => { e.rascunhos = { c1: { comprimento: '12,' } }; });
    expect(d.find((x) => x.alvoId === 'c1')).toMatchObject({ situacao: { emitida: true, atual: false } });
  });
});
