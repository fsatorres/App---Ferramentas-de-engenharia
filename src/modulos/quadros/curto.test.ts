// Curto-circuito básico. Os valores de referência são os do projeto da etapa, conferidos fora do app.
import { ORIGEM_PADRAO } from '../../catalogo/fabrica';
import { equacao } from '../../relatorio/equacao';
import { carga, circuito, HEPR, projeto, quadro, trafoDaCarga, transformador, monofasico } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { LINHAS_PRONTAS } from './linhasProntas';
import { ondeNoEstudo } from './onde';
import type { Circuito, Curto, DisjuntorParticular, FonteDeCurto, LinhaDeDisjuntor, Projeto, Trecho } from './projeto';
import { calcularComRascunhos, type Rascunhos } from './rascunhos';
import { avisosDo, situacaoDoProjeto, situacaoDoQuadro } from './resumo';

const linha = (nome: string): LinhaDeDisjuntor => ({ id: nome, ...structuredClone(LINHAS_PRONTAS.find((x) => x.nome === nome)!) });
const FONTE = { modo: 'transformador', potencia: 150, impedancia: 3.5, perdasVazio: 0, perdasTotais: 1850, potenciaDeCurto: null, cabo: null } as const;
// Uma linha que serve a tudo, com I²t folgado: isola o que o teste quer ver.
const TUDO: LinhaDeDisjuntor = {
  id: 'tudo', nome: 'Folgada', fonte: 'catálogo de teste', curvas: ['B', 'C', 'D'], capacidades: [{ ate: 440, ka: 50 }],
  correntes: [{ de: 1, ate: 1000, disparo: null, energia: { desde: 0.1, pontos: [{ ik: 50, i2t: 50000 }], tensao: 440 } }],
};
const curto = (dados: Partial<Curto> = {}): Curto => ({ ligado: true, fonte: { ...FONTE }, disjuntores: [TUDO], particulares: {}, ...dados });
const cabo = (dados: Partial<Trecho>): Partial<Trecho> => ({ origemCabo: ORIGEM_PADRAO, arranjo: '3 condutores em trifólio', ...dados });
const ORIGEM_AO_QDG = quadro('QDG', { alimentador: cabo({ comprimento: 15, secao: 70, disjuntor: 125 }) });
const luz = (dados: Partial<Trecho> = {}) => circuito('c', 'QDG', 'A', [carga({ potencia: 1000 })], { trecho: cabo({ comprimento: 25, secao: 2.5, disjuntor: 16, ...dados }) });

const caso = (doCircuito: Partial<Trecho> = {}, doCurto: Partial<Curto> = {}, resto: Partial<Projeto> = {}) =>
  projeto({ tensaoLinha: 380, tensaoFase: 220, quadros: [structuredClone(ORIGEM_AO_QDG)], circuitos: [luz(doCircuito)], curto: curto(doCurto), ...resto });
const dados = (p: Projeto) => { const r = calcularProjeto(p); return { r, curto: r.curto!, c: r.curto!.linhas.c }; };
const comTrafo = (doCurto: Partial<Curto> = {}, trafo: Parameters<typeof transformador>[0] = {}) => projeto({
  tensaoLinha: 380, tensaoFase: 220, curto: curto(doCurto),
  quadros: [structuredClone(ORIGEM_AO_QDG), quadro('QD2', {
    paiId: 'QDG', alimentador: cabo({ comprimento: 30, secao: 25, disjuntor: 63 }),
    transformador: transformador({ perdasVazio: 0, perdasTotais: 1400, secundario: cabo({ comprimento: 5, secao: 70, disjuntor: 125 }), ...trafo }),
  })],
  circuitos: [circuito('c1', 'QD2', 'ABC', [carga({ potencia: 5000 })], { trecho: cabo({ comprimento: 5, secao: 6, disjuntor: 25 }) })],
});
const emA = (recebido: number | null | undefined, esperado: number, folga = 0.5) => {
  expect(recebido).toEqual(expect.any(Number));
  expect(Math.abs(recebido! - esperado), `${recebido} e não ${esperado}`).toBeLessThanOrEqual(folga);
};
const particular = (dados: DisjuntorParticular, doCurto: Partial<Curto> = {}) => ({ particulares: { c: dados }, ...doCurto });

describe('correntes de referência', () => {
  test('origem, quadro e fim do circuito', () => {
    const { curto: k, c } = dados(caso());
    emA(k.origem.maxima, 6837.0);
    expect(k.origem.tipo).toBe('trifásica');
    emA(k.quadros.QDG.maxima, 6304.9);
    expect(k.quadros.QDG.tipo).toBe('trifásica');
    expect(c.noInicio).toEqual(k.quadros.QDG);
    emA(c.minimaNoFim, 324.9);
    expect(c.tipoDaMinima).toBe('fase-neutro');
    emA(dados(caso({ comprimento: 60 })).c.minimaNoFim, 138.3);
  });

  test('transformador entre quadros: sem neutro no trecho 1, e a fase-neutro maior que a trifásica depois dele', () => {
    const { curto: k } = dados(comTrafo());
    emA(k.linhas.QD2.minimaNoFim, 2821.3);
    expect(k.linhas.QD2.tipoDaMinima).toBe('fase-fase');
    emA(k.quadros.QD2.maxima, 3375.7);
    expect(k.quadros.QD2.tipo).toBe('fase-neutro');
  });

  test('fonte por corrente e rede de 100 MVA', () => {
    const { curto: k, c } = dados(caso({}, { fonte: { modo: 'corrente', maxima: 10, minima: 6 } }));
    emA(k.origem.maxima, 10000);
    emA(k.quadros.QDG.maxima, 9323.4);
    emA(c.minimaNoFim, 314.3);
    // Com a média tensão, a fase-neutro passa da trifásica (6.538,7 A, em impedancia.test.ts): a Z0 é só a do transformador.
    const { origem } = dados(caso({}, { fonte: { ...FONTE, potenciaDeCurto: 100 } })).curto;
    emA(origem.maxima, 6635.3);
    expect(origem.tipo).toBe('fase-neutro');
  });

  test('o cabo entre a fonte e a origem entra na conta', () => {
    const k = dados(caso({}, { fonte: { ...FONTE, cabo: { origemCabo: ORIGEM_PADRAO, arranjo: null, secao: 70, neutro: 70, condutoresPorFase: 1, comprimento: 15 } } })).curto;
    emA(k.origem.maxima, 6304.9);
  });
});

describe('disparo', () => {
  test('C16 atende com 25 m e não com 60 m; os comprimentos máximos', () => {
    const { c } = dados(caso());
    expect(c.disparo!.classe).toBe('atende');
    emA(c.comprimentoMaximo, 51.7, 0.05);
    const longe = dados(caso({ comprimento: 60 }));
    expect(longe.c.disparo).toMatchObject({ classe: 'nao-atende', texto: expect.stringContaining('160,00 A') });
    expect(longe.c.sugestoes.join(' ')).toMatch(/curva B.*4 mm².*51,7 m/);
    expect(longe.r.circuitos.c.pendencias).toContain(longe.c.disparo!.texto);
    expect(longe.r.atende).toBe(false);
    emA(dados(caso({ curva: 'B' })).c.comprimentoMaximo, 104.3, 0.2);
    emA(dados(caso({ secao: 4 })).c.comprimentoMaximo, 83.3, 0.2);
  });

  test('no comprimento máximo passa; um pouco além, não', () => {
    const maximo = dados(caso()).c.comprimentoMaximo!;
    expect(dados(caso({ comprimento: maximo * (1 - 1e-6) })).c.disparo!.classe).toBe('atende');
    expect(dados(caso({ comprimento: maximo * (1 + 1e-6) })).c.disparo!.classe).toBe('nao-atende');
  });

  test('sem linha, o múltiplo da curva só até 125 A', () => {
    const grande = (disjuntor: number) => dados(caso({ secao: 95, disjuntor, comprimento: 5 }, { disjuntores: [] })).c;
    expect(grande(125).disparo!.classe).toBe('atende');
    expect(grande(160).disparo).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('125 A') });
  });

  test('NSX de 200 A sem ajuste: 2.400 A', () => {
    const { c } = dados(caso({ secao: 95, disjuntor: 200, comprimento: 5 }, { disjuntores: [linha('ComPacT NSX F, 16 a 250 A')] }));
    expect(c.disparo!.passos[0].limite).toBe(2400);
  });

  test('o valor próprio prevalece, e o inválido não volta ao da linha', () => {
    expect(dados(caso({}, particular({ disparo: 300 }))).c.disparo!.passos[0].limite).toBe(300);
    expect(dados(caso({}, particular({ disparo: 400 }))).c.disparo!.classe).toBe('nao-atende');
    for (const disparo of [NaN, 0, -1, null as never]) expect(dados(caso({}, particular({ disparo }))).c.disparo!.classe).toBe('pendente');
  });

  test('só a Ik máxima da fonte: o disparo e o cabo que depende dele ficam pendentes', () => {
    const { c, r } = dados(caso({}, { fonte: { modo: 'corrente', maxima: 10, minima: null } }));
    expect(c.interrupcao.classe).toBe('atende');
    expect(c.disparo!.classe).toBe('pendente');
    expect(r.atende).toBe(false);
  });
});

describe('interrupção', () => {
  test('Easy9 de 6 kA no QDG não atende; a de 10 kA informada atende', () => {
    const { c, r } = dados(caso({}, { disjuntores: [linha('Easy9 6 kA')] }));
    expect(c.interrupcao).toMatchObject({ classe: 'nao-atende', texto: expect.stringContaining('6,3') });
    expect(c.linha!.nome).toBe('Easy9 6 kA');
    expect(situacaoDoProjeto(caso({}, { disjuntores: [linha('Easy9 6 kA')] }), r).texto).toMatch(/^NÃO ATENDE/);
    expect(dados(caso({}, { ...particular({ capacidade: 10 }), disjuntores: [linha('Easy9 6 kA')] })).c.interrupcao.classe).toBe('atende');
  });

  test('NSXm F de 16 A: interrompe, não dispara, e o cabo depende da seção', () => {
    const NSXM = { disjuntores: [linha('ComPacT NSXm F')] };
    const { c } = dados(caso({}, NSXM));
    expect([c.interrupcao, c.disparo!, c.cabo!].map((v) => v.classe)).toEqual(['atende', 'nao-atende', 'nao-atende']);
    expect(c.disparo!.texto).toContain('600');
    expect(c.cabo!.passos.map((x) => x.valor)).toEqual([82656.25, 110000]);
    expect(c.sugestoes.join(' ')).toContain('4 mm², que suporta');
    const maior = dados(caso({ secao: 4 }, NSXM)).c.cabo!;
    expect(maior.classe).toBe('atende');
    expect(maior.passos[0].valor).toBeCloseTo(211600, 3);
  });

  test('tensão acima da linha (440/254 V com linha até 400 V): pendente', () => {
    const p = caso({}, { disjuntores: [linha('Easy9 6 kA')] }, { tensaoLinha: 440, tensaoFase: 254 });
    const { c, r } = dados(p);
    expect(c.interrupcao).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('440 V') });
    expect(r.atende).toBe(false);
  });

  test('a primeira que serve; a escolhida prevalece; a que não serve ou sumiu deixa pendente', () => {
    const duas = [linha('Easy9 3 kA'), linha('Easy9 6 kA')];
    const com = (linhaId?: string) => dados(caso({}, { disjuntores: duas, ...(linhaId && particular({ linhaId })) })).c;
    expect(com().linha!.id).toBe('Easy9 3 kA');
    expect(com('Easy9 6 kA').linha!.id).toBe('Easy9 6 kA');
    expect(com('não há')).toMatchObject({ linha: null, interrupcao: { classe: 'pendente' }, disparo: { classe: 'pendente' } });
    expect(dados(caso({ curva: 'B' }, { disjuntores: duas, ...particular({ linhaId: 'Easy9 6 kA' }) })).c.interrupcao.classe).toBe('pendente');
    expect(dados(caso({ curva: 'D' }, { disjuntores: duas })).c.interrupcao.classe).toBe('pendente');
  });

  test('o disjuntor geral: só a interrupção, no barramento, e é do quadro', () => {
    const p = caso({}, { disjuntores: [TUDO], particulares: { 'QD1:geral': { capacidade: 1 } } });
    p.quadros.push(quadro('QD1', { paiId: 'QDG', alimentador: cabo({ comprimento: 10, secao: 16, disjuntor: 50 }) }));
    p.circuitos.push(circuito('d', 'QD1', 'ABC', [carga({ potencia: 3000 })], { trecho: cabo({ comprimento: 5, secao: 2.5, disjuntor: 16 }) }));
    const { curto: k, r } = dados(p);
    const geral = k.linhas['QD1:geral'];
    expect(geral).toMatchObject({ noInicio: k.quadros.QD1, minimaNoFim: null, interrupcao: { classe: 'nao-atende' } });
    expect(geral).not.toHaveProperty('disparo');
    expect(geral).not.toHaveProperty('cabo');
    expect(r.quadros.QD1.pendencias).toEqual([]);
    expect(situacaoDoQuadro(p, r, 'QD1')).toMatchObject({ classe: 'nao-atende', onde: 'no quadro' });
    expect(situacaoDoProjeto(p, r)).toEqual({ texto: 'NÃO ATENDE', naoAtendem: ['QD1:geral'] });
    p.quadros[1].geral = null;
    expect(calcularProjeto(p).curto!.linhas).not.toHaveProperty('QD1:geral');
  });
});

describe('cabo', () => {
  test('0,1 s só vale com o disparo aprovado', () => {
    const grosso = { secao: 25, disjuntor: 16 };
    const sem = { disjuntores: [{ ...TUDO, correntes: [{ de: 1, ate: 1000, disparo: null, energia: null }] }] };
    expect(dados(caso(grosso, sem)).c.cabo).toMatchObject({ classe: 'atende', texto: expect.stringContaining('0,1 s') });
    const semDisparo = dados(caso(grosso, { ...sem, ...particular({ disparo: 5000 }) })).c;
    expect([semDisparo.disparo!.classe, semDisparo.cabo!.classe]).toEqual(['nao-atende', 'pendente']);
  });

  test('o I²t: primeiro ponto com Ik igual ou maior, sem interpolar, dentro da validade', () => {
    const energia = { desde: 6, pontos: [{ ik: 6, i2t: 1000 }, { ik: 7, i2t: 80000 }, { ik: 10, i2t: 90000 }], tensao: 400 };
    const com = (outra: object) => dados(caso({}, { disjuntores: [{ ...TUDO, correntes: [{ de: 1, ate: 1000, disparo: null, energia: { ...energia, ...outra } }] }] })).c.cabo!;
    expect(com({}).passos[1].valor).toBe(80000);
    expect(com({ pontos: [{ ik: 6.2, i2t: 1 }] }).classe).toBe('pendente'); // acima do último
    expect(com({ desde: 6.4 }).classe).toBe('pendente');
    expect(com({ tensao: 230 }).classe).toBe('pendente');
    expect(com({ pontos: [{ ik: 7, i2t: 82657 }] }).classe).toBe('nao-atende');
  });

  test('o I²t digitado só vale até a Ik dele', () => {
    const com = (ik: number) => dados(caso({}, particular({ energia: { ik, i2t: 20000 } }))).c.cabo!;
    expect(com(6.31).classe).toBe('atende');
    expect(com(6.3)).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('6,3') });
  });

  test('a menor entre fase e neutro', () => {
    const p = caso({ secao: 50, disjuntor: 100, neutroReduzido: true }, {});
    p.circuitos = [circuito('c', 'QDG', 'ABC', [carga({ potencia: 5000 })], { comNeutro: true, trecho: cabo({ comprimento: 5, secao: 50, disjuntor: 100, neutroReduzido: true }) })];
    const { r, c } = dados(p);
    expect(r.circuitos.c.dimensionado!.neutro).toBe(25);
    expect(c.cabo!.passos[0].valor).toBeCloseTo((115 * 25) ** 2, 3);
  });

  test('HEPR: k de 143', () => {
    const p = caso({ origemCabo: HEPR, arranjo: null, tempCondutor: 90, instalacao: { ...luz().trecho.instalacao, tipoCabo: 'unipolar', classe: 90 } });
    expect(dados(p).c.cabo!.passos[0].valor).toBeCloseTo((143 * 2.5) ** 2, 3);
  });

  describe('conferência no catálogo', () => {
    const semEnergia: LinhaDeDisjuntor = { ...TUDO, correntes: [{ de: 1, ate: 1000, disparo: null, energia: null }] };
    const base = () => caso({}, { disjuntores: [semEnergia] });
    const conferido = () => ({ referencia: 'catálogo X, p. 3', ...dados(base()).c.aConferir! });
    const com = (outra: object, trecho: Partial<Trecho> = {}, disjuntores = [semEnergia]) =>
      dados(caso(trecho, { disjuntores, particulares: { c: { conferido: { ...conferido(), ...outra } } } })).c.cabo!;

    test('sem ela, pendente; com ela, atende e cita a referência', () => {
      expect(dados(base()).c.cabo).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('82.656') });
      expect(com({})).toMatchObject({ classe: 'atende', texto: expect.stringContaining('catálogo X, p. 3') });
      expect(com({ referencia: ' ' }).classe).toBe('pendente');
    });

    test.each([
      ['a Ik subiu', { ik: 6000 }, /Ik passou/], ['a seção caiu', { secao: 4 }, /seção diminuiu/], ['o neutro caiu', { neutro: 4 }, /neutro diminuiu/],
      ['outro cabo', { origemCabo: HEPR }, /cabo mudou/], ['outro In', { in: 20 }, /corrente do disjuntor/], ['outra curva', { curva: 'B' }, /curva/],
      ['outra linha', { linhaId: 'outra' }, /linha do disjuntor/], ['neutro acrescentado', { neutro: null }, /ganhou neutro/],
      ...[null, 0, NaN, undefined].map((v): [string, object, RegExp] => [`seção ${v}`, { secao: v }, /faltam/]),
      ...[0, NaN, undefined].map((v): [string, object, RegExp] => [`neutro ${v}`, { neutro: v }, /faltam/]), ['Ik perdida', { ik: NaN }, /faltam/],
    ])('deixa de valer: %s', (_, outra, motivo) => {
      expect(com(outra)).toMatchObject({ classe: 'pendente', texto: expect.stringMatching(motivo) });
    });

    test('continua valendo se a Ik cai ou a seção sobe', () => {
      expect(com({ ik: 9000 }).classe).toBe('atende');
      expect(com({}, { secao: 4 }).classe).toBe('atende');
    });

    test('não passa por cima de um I²t que reprova', () => {
      expect(com({ linhaId: 'tudo' }, {}, [{ ...TUDO, correntes: [{ ...TUDO.correntes[0], energia: { desde: 1, tensao: 440, pontos: [{ ik: 50, i2t: 9e9 }] } }] }]).classe).toBe('nao-atende');
    });
  });
});

describe('fonte', () => {
  test.each<[string, object]>([
    ['potência', { potencia: null }], ['impedância', { impedancia: null }], ['impedância zero', { impedancia: 0, perdasTotais: 0 }],
    ['perdas', { perdasTotais: null }], ['Sk zero', { potenciaDeCurto: 0 }], ['Sk ausente', { potenciaDeCurto: undefined }], ['cabo ausente', { cabo: undefined }],
    ['cabo sem dados', { cabo: { origemCabo: '', arranjo: null, secao: null, neutro: null, condutoresPorFase: 1, comprimento: null } }],
    ['cabo sem neutro', { cabo: { origemCabo: ORIGEM_PADRAO, arranjo: null, secao: 70, neutro: null, condutoresPorFase: 1, comprimento: 5 } }],
  ])('%s: tudo pendente, e a falta dita uma vez', (_, falta) => {
    const { r, curto: k, c } = dados(caso({}, { fonte: { ...FONTE, ...falta } as FonteDeCurto }));
    expect(k.origem).toEqual({ maxima: null, tipo: null });
    expect(k.quadros.QDG).toEqual({ maxima: null, tipo: null });
    expect(c).toMatchObject({ minimaNoFim: null, interrupcao: { classe: 'pendente' }, disparo: { classe: 'pendente' }, cabo: { classe: 'pendente' } });
    expect(k.pendencias.length).toBeGreaterThan(0);
    expect(k.pendencias.every((x) => x.alvoId === null && x.mensagem.startsWith('Fonte do curto-circuito: '))).toBe(true);
    expect(r.atende).toBe(false);
  });

  test('mínima maior que a máxima: erro', () => {
    const { curto: k } = dados(caso({}, { fonte: { modo: 'corrente', maxima: 5, minima: 6 } }));
    expect(k.pendencias).toEqual([{ alvoId: null, mensagem: expect.stringContaining('não pode ser maior') }]);
  });

  test('a rede infinita tem aviso; com a potência de curto, não', () => {
    const infinita = (p: Projeto) => avisosDo(p, calcularProjeto(p)).some((a) => a.mensagem.includes('rede é considerada infinita'));
    expect(infinita(caso())).toBe(true);
    expect(infinita(caso({}, { fonte: { ...FONTE, potenciaDeCurto: 100 } }))).toBe(false);
  });
});

describe('transformadores', () => {
  test('quadro com transformador: o trecho 2 só tem a interrupção, com o aviso do item 5.3.5.3 a)', () => {
    const p = comTrafo();
    const { curto: k, r } = dados(p);
    const dois = k.linhas['QD2:secundario'];
    expect(dois.noInicio).toEqual(k.quadros.QD2);
    expect(dois).not.toHaveProperty('disparo');
    expect(avisosDo(p, r)).toContainEqual({ alvoId: 'QD2:secundario', mensagem: expect.stringContaining('5.3.5.3 a)') });
    expect(k.linhas).not.toHaveProperty('QD2:geral');
  });

  const noCircuito = (trafo: ReturnType<typeof trafoDaCarga>, fases = 'ABC', comNeutro = false) => {
    const p = caso();
    p.circuitos = [circuito('c', 'QDG', fases, [carga({ potencia: 1500 })], {
      comNeutro, transformador: trafo, trecho: cabo({ comprimento: 20, secao: 4, disjuntor: 20 }) })];
    return dados(p);
  };
  const DEPOIS = cabo({ comprimento: 10, secao: 6, disjuntor: 32 });

  test('de circuito: as três verificações também no trecho 2, a partir da saída dele', () => {
    const { curto: k } = noCircuito(trafoDaCarga({ comNeutro: true, secundario: DEPOIS }));
    const dois = k.linhas['c:secundario'];
    expect(Object.values(dois).length).toBeGreaterThan(8);
    expect(dois).toMatchObject({ noInicio: { tipo: 'fase-neutro' }, disparo: { classe: expect.any(String) }, cabo: { classe: expect.any(String) } });
    expect(dois.noInicio.maxima!).toBeLessThan(k.quadros.QDG.maxima!);
  });

  test('monofásico: entre fases e entre fase e neutro', () => {
    const entreFases = noCircuito(monofasico({ secundario: DEPOIS }), 'AB').curto.linhas['c:secundario'];
    expect(entreFases.noInicio).toMatchObject({ maxima: expect.any(Number), tipo: 'fase-fase' });
    const comNeutro = noCircuito(monofasico({ comNeutro: true, secundario: DEPOIS }), 'A', true).curto.linhas['c:secundario'];
    expect(comNeutro.noInicio).toMatchObject({ maxima: expect.any(Number), tipo: 'fase-neutro' });
  });

  test('estrela-estrela: sem o neutro antes, a fase-neutro não se calcula e nada depois dele atende', () => {
    const sem = noCircuito(trafoDaCarga({ ligacao: 'estrela-estrela', comNeutro: true, secundario: DEPOIS }));
    expect(sem.curto.linhas['c:secundario']).toMatchObject({ noInicio: { maxima: null }, interrupcao: { classe: 'pendente' } });
    expect(sem.curto.pendencias).toContainEqual({ alvoId: 'c:secundario', mensagem: expect.stringContaining('fase-neutro') });
    expect(sem.r.atende).toBe(false);
    const com = noCircuito(trafoDaCarga({ ligacao: 'estrela-estrela', comNeutro: true, secundario: DEPOIS }), 'ABC', true);
    expect(com.curto.linhas['c:secundario'].noInicio.maxima).toEqual(expect.any(Number));
  });

  test('sem a placa: o que está depois espera, sem NaN', () => {
    const p = comTrafo({}, { impedancia: null });
    const { curto: k, r } = dados(p);
    expect(k.quadros.QD2).toEqual({ maxima: null, tipo: null });
    expect(k.linhas.c1.interrupcao.classe).toBe('pendente');
    expect(JSON.stringify(k)).not.toMatch(/NaN|Infinity/);
    expect(r.atende).toBe(false);
  });
});

describe('o que falta', () => {
  test('quadro só com reservas: “–” nele e no que vem abaixo', () => {
    const p = caso();
    p.quadros.push(quadro('QR', { paiId: 'QDG', alimentador: cabo({ comprimento: 10 }) }), quadro('QS', { paiId: 'QR', alimentador: cabo({ comprimento: 10 }) }));
    p.circuitos.push(circuito('r', 'QS', 'A', [carga({ reserva: true })], { trecho: cabo({ comprimento: 5 }) }));
    const { curto: k, r } = dados(p);
    for (const id of ['QR', 'QS']) expect(k.quadros[id]).toEqual({ maxima: null, tipo: null });
    expect(k.linhas.r).toMatchObject({ minimaNoFim: null, interrupcao: { classe: 'pendente' } });
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/);
    expect(r.atende).toBe(false);
    expect(k.linhas.c.interrupcao.classe).toBe('atende'); // o que não depende dele continua
  });

  test('campo por terminar: a linha e o que vem abaixo esperam, e o resto continua', () => {
    const p = comTrafo();
    const r = calcularComRascunhos(p, { QD2: { comprimento: '30,' } });
    expect(r.curto!.linhas.QDG.interrupcao.classe).toBe('atende');
    for (const id of ['QD2', 'QD2:secundario', 'c1']) expect(r.curto!.linhas[id].interrupcao.classe, id).toBe('pendente');
    expect(r.curto!.quadros.QD2.maxima).toBeNull();
    expect(r.atende).toBe(false);
  });

  test('campo do próprio curto por terminar: não muda o dimensionamento, e não atende', () => {
    const p = caso({ secao: 4 });
    const certo = calcularProjeto(p);
    expect(certo.atende).toBe(true);
    for (const rascunhos of [{ curto: { 'fonte.potencia': '' } }, { curto: { 'disjuntores.0.ka': '6,' } }, { c: { 'curto:capacidade': '1,' } }] as Rascunhos[]) {
      const r = calcularComRascunhos(p, rascunhos);
      expect(r.atende).toBe(false);
      expect(r.circuitos.c.dimensionado).toEqual(certo.circuitos.c.dimensionado);
      expect(r.curto!.linhas.c.interrupcao.classe).toBe('pendente');
    }
  });

  test.each<[string, Partial<Circuito>]>([['uma fase sem neutro', { comNeutro: false }], ['sem fases', { fases: [] }], ['quadro que não existe', { quadroId: 'x' }]])(
    'circuito impossível (%s): sem resultado, sem quebrar', (_, dado) => {
      for (const transformador of [undefined, monofasico()]) {
        const p = caso();
        p.circuitos[0] = { ...p.circuitos[0], ...dado, ...(transformador && { transformador }) };
        const { r, c } = dados(p);
        expect(c.disparo!.classe).toBe('pendente');
        expect(r.atende).toBe(false);
      }
    });

  test('dados gerais com erro: tudo pendente, sem repetir a falta', () => {
    const { curto: k, r } = dados(caso({}, {}, { tensaoFase: 100 }));
    expect(k.pendencias).toEqual([]);
    expect(k.linhas.c.interrupcao.classe).toBe('pendente');
    expect(r.atende).toBe(false);
  });
});

describe('ligado e desligado', () => {
  test('desligado ou ausente: o mesmo resultado; ligado: o mesmo dimensionamento', () => {
    const p = comTrafo();
    const { curto: _, ...sem } = p;
    const semCurto = calcularProjeto(sem as Projeto);
    expect(calcularProjeto({ ...p, curto: { ...p.curto!, ligado: false } })).toEqual(semCurto);
    expect(semCurto).not.toHaveProperty('curto');
    const com = calcularProjeto(p);
    for (const id of ['QDG', 'QD2']) expect(com.quadros[id].dimensionado).toEqual(semCurto.quadros[id].dimensionado);
  });

  test('o projeto que passa em tudo atende', () => {
    const p = caso({ secao: 4 });
    const { r } = dados(p);
    expect(r.pendencias).toEqual([]);
    expect(r.atende).toBe(true);
    expect(situacaoDoProjeto(p, r).texto).toBe('ATENDE');
    expect(situacaoDoQuadro(p, r, 'QDG').classe).toBe('atende');
  });

  test('avisos: k abaixo de 10 mm² e motores', () => {
    const p = caso();
    p.circuitos[0].cargas = [carga({ tipo: 'motor-mono', potencia: 500, rendimento: 0.8 })];
    const avisos = dados(p).curto.avisos.join(' ');
    expect(avisos).toMatch(/motores/);
    expect(avisos).toMatch(/10 mm²/);
  });

  test('a memória: as contas viram equação no Word', () => {
    const { curto: k } = dados(comTrafo());
    const passos = Object.values(k.linhas).flatMap((l) => [l.interrupcao, l.disparo, l.cabo]).flatMap((v) => v?.passos ?? []);
    expect(passos.length).toBeGreaterThan(5);
    for (const x of passos.filter((y) => y.titulo.startsWith('Ik '))) {
      expect(equacao(x.formula), x.formula).toBeTruthy();
      expect(equacao(x.substituicao), x.substituicao).toBeTruthy();
    }
  });
});

test('o lugar de um dado do curto num arquivo recusado', () => {
  const estudo = { projeto: caso({}, { particulares: { 'c:secundario': {} } }) };
  const lugar = (campo: string) => ondeNoEstudo(estudo, `projeto.curto.${campo}`);
  expect(lugar('fonte.impedancia')).toBe('curto-circuito, fonte: impedância');
  expect(lugar('disjuntores[0].capacidades[1].ka')).toContain('linha de disjuntores 1');
  expect(lugar('particulares.c:secundario.capacidade')).toContain('dados próprios de um disjuntor');
  expect(lugar('particulares.c:secundario.capacidade')).not.toContain('c:secundario');
});
