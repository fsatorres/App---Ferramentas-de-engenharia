// O curto simplificado: só os disjuntores principais e os circuitos marcados, o kA mínimo e a especificação de compra.
import { ORIGEM_PADRAO } from '../../catalogo/fabrica';
import { carga, circuito, HEPR, monofasico, projeto, projetoComCurto, quadro, trafoDaCarga, transformador } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { kaMinimo, SERIE_DE_KA, textoDoConferido } from './curto';
import { marcarOsComDados, type Curto, type DisjuntorParticular, type LinhaDeDisjuntor, type Projeto, type Trecho } from './projeto';
import { calcularComRascunhos, type Rascunhos } from './rascunhos';
import { avisosDo } from './resumo';
import { sanear } from './sanear';

const FONTE = { modo: 'transformador', potencia: 150, impedancia: 3.5, perdasVazio: 0, perdasTotais: 1850, potenciaDeCurto: null, cabo: null } as const;
const cabo = (dados: Partial<Trecho>): Partial<Trecho> => ({ origemCabo: ORIGEM_PADRAO, arranjo: '3 condutores em trifólio', ...dados });
const DEZ = { capacidade: { ka: 10, tensao: 380 } };
const LINHA: LinhaDeDisjuntor = {
  id: 'l', nome: 'Linha', fonte: '', curvas: ['B', 'C', 'D'], capacidades: [{ ate: 440, ka: 10 }], correntes: [{ de: 1, ate: 1000, disparo: null, energia: null }],
};
// QDG a 15 m do transformador de 150 kVA; `t`, tomadas, e `m`, uma carga trifásica de 32 A.
function referencia(particulares: Record<string, DisjuntorParticular> = {}, doCurto: Partial<Curto> = {}, doM: Partial<Trecho> = {}): Projeto {
  return projeto({
    tensaoLinha: 380, tensaoFase: 220, curto: { ligado: true, fonte: { ...FONTE }, disjuntores: [], particulares, ...doCurto },
    quadros: [quadro('QDG', { alimentador: cabo({ comprimento: 15, secao: 70, disjuntor: 125 }) })],
    circuitos: [
      circuito('t', 'QDG', 'A', [carga({ potencia: 1000 })], { trecho: cabo({ comprimento: 25, secao: 2.5, disjuntor: 16 }) }),
      circuito('m', 'QDG', 'ABC', [carga({ id: 'k2', potencia: 4000 })], { trecho: cabo({ comprimento: 10, secao: 6, disjuntor: 32, ...doM }) }),
    ],
  });
}
const curtoDe = (p: Projeto) => calcularProjeto(p).curto!;
const ANALISAR = { analisar: true } as const;
const PEDE = (x: string, y: string) => `Escolha o kA do disjuntor: o curto aqui é de ${x} kA; use ${y} kA ou mais.`;

describe('kA mínimo', () => {
  test.each([[6550, 10], [4390, 4.5], [1200, 3], [6000, 6], [6001, 10], [100000, 100], [100500, 101], [100001, 101], [101000, 101]])('%d A: %d kA', (ik, ka) => {
    expect(kaMinimo(ik)).toBe(ka);
  });

  test('a série', () => {
    expect(SERIE_DE_KA).toEqual([3, 4.5, 5, 6, 10, 15, 16, 18, 20, 25, 35, 36, 50, 65, 70, 85, 100]);
  });

  test('a corrente nunca se escreve de um jeito que o kA pedido pareça sobrar', () => {
    const p = referencia({}, { fonte: { modo: 'corrente', maxima: 6.001, minima: null } });
    expect(curtoDe(p).linhas.QDG).toMatchObject({ kaMinimo: 10, interrupcao: { classe: 'pendente', texto: PEDE('6,001', '10') }, casas: { maxima: 3 } });
    expect(curtoDe(p).linhas.QDG.especificacao).toBe('Disjuntor 3P 125 A, curva C, mínimo 10 kA em 380 V, I²t máximo de 64.802.500 A²s no curto de 6,001 kA');
  });
});

describe('quem é analisado', () => {
  test('o projeto de referência: só o alimentador; com 10 kA nele, atende', () => {
    const k = curtoDe(referencia());
    expect(k.origem.maxima! / 1000).toBeCloseTo(6.99, 2);
    expect(k.quadros.QDG.maxima! / 1000).toBeCloseTo(6.55, 2);
    expect(Object.keys(k.linhas)).toEqual(['QDG']);
    expect(k.pendencias).toEqual([{ alvoId: 'QDG', mensagem: PEDE('6,99', '10') }]);
    const r = calcularProjeto(referencia({ QDG: DEZ }));
    expect(r).toMatchObject({ atende: true, pendencias: [] });
    expect(r.circuitos.t).not.toHaveProperty('curto');
  });

  test('num quadro abaixo, o geral e o alimentador; sem o geral, o alimentador responde', () => {
    const p = referencia({ QDG: DEZ, QD1: DEZ, 'QD1:geral': DEZ });
    p.quadros.push(quadro('QD1', { paiId: 'QDG', alimentador: cabo({ comprimento: 10, secao: 25, disjuntor: 50 }) }));
    p.circuitos[1].quadroId = 'QD1';
    expect(Object.keys(curtoDe(p).linhas).sort()).toEqual(['QD1', 'QD1:geral', 'QDG']);
    expect(calcularProjeto(p).atende).toBe(true);
    p.quadros[1].geral = null;
    expect(Object.keys(curtoDe(p).linhas).sort()).toEqual(['QD1', 'QDG']);
    expect(calcularProjeto(p).atende).toBe(true);
  });

  test('o circuito marcado entra, com os dois trechos se tem transformador', () => {
    const p = referencia({ QDG: DEZ, m: ANALISAR });
    expect(curtoDe(p).linhas.m.interrupcao).toMatchObject({ classe: 'pendente', texto: PEDE('6,55', '10') });
    expect(calcularProjeto(p).atende).toBe(false);
    p.circuitos[1].transformador = trafoDaCarga({ secundario: cabo({ comprimento: 2, secao: 6, disjuntor: 20 }) });
    expect(Object.keys(curtoDe(p).linhas)).toEqual(['QDG', 'm', 'm:secundario']);
    delete p.curto!.particulares.m;
    expect(Object.keys(curtoDe(p).linhas)).toEqual(['QDG']);
  });

  test('o não marcado não deixa pendência, aviso nem linha, mesmo com o que falta nele', () => {
    const p = referencia({ QDG: DEZ });
    p.circuitos[1].transformador = trafoDaCarga({ ligacao: 'estrela-estrela', secundario: cabo({ comprimento: 2, secao: 6, disjuntor: 20 }) });
    p.circuitos[1].comNeutro = false;
    p.circuitos.push(circuito('s', 'QDG', 'A', [carga({ id: 'k3', reserva: true })]));
    const k = curtoDe(p);
    expect(k.pendencias).toEqual([]);
    expect(k.avisos.join()).not.toContain('só há cargas de reserva');
    expect(Object.keys(k.linhas)).toEqual(['QDG']);
  });

  test('sem quadro calculado: sem undefined nem NaN', () => {
    const p = projeto({ circuitos: [], curto: { ligado: true, fonte: { ...FONTE }, disjuntores: [], particulares: {} } });
    expect(JSON.stringify(curtoDe(p), (_, v) => (v === undefined || Number.isNaN(v) ? 'RUIM' : v))).not.toMatch(/RUIM|undefined|NaN/);
  });
});

describe('interrupção', () => {
  test('a ordem: o kA escolhido, a linha escolhida, a primeira que serve', () => {
    const FORTE = { ...LINHA, id: 'f', nome: 'Forte', capacidades: [{ ate: 440, ka: 25 }] };
    const ka = (meu: DisjuntorParticular) => curtoDe(referencia({ QDG: meu }, { disjuntores: [LINHA, FORTE] })).linhas.QDG.capacidade;
    expect([ka({}), ka({ linhaId: 'f' }), ka({ linhaId: 'f', capacidade: { ka: 6, tensao: 380 } })]).toEqual([10, 25, 6]);
  });

  test('kA insuficiente: não atende e diz qual usar', () => {
    const { interrupcao, sugestoes } = curtoDe(referencia({ QDG: { capacidade: { ka: 6, tensao: 380 } } })).linhas.QDG;
    expect(interrupcao.classe).toBe('nao-atende');
    expect(sugestoes).toEqual(['Use um disjuntor de 10 kA ou mais em 380 V.']);
  });

  test('kA escolhido em tensão menor: pendente, e pede para escolher de novo', () => {
    const { interrupcao } = curtoDe(referencia({ QDG: { capacidade: { ka: 10, tensao: 220 } } })).linhas.QDG;
    expect(interrupcao).toMatchObject({ classe: 'pendente', texto: `O kA deste disjuntor foi escolhido para até 220 V, e ele está em 380 V. ${PEDE('6,99', '10')}` });
  });

  test('linha escolhida que foi excluída, ou que não serve: diz por quê, e o kA a escolher', () => {
    expect(curtoDe(referencia({ QDG: { linhaId: 'x' } })).linhas.QDG.interrupcao.texto).toBe(`A linha de disjuntores escolhida não está mais no projeto. ${PEDE('6,99', '10')}`);
    const curta = { ...LINHA, correntes: [{ ...LINHA.correntes[0], ate: 63 }] };
    expect(curtoDe(referencia({ QDG: { linhaId: 'l' } }, { disjuntores: [curta] })).linhas.QDG.interrupcao)
      .toMatchObject({ classe: 'pendente', texto: `A linha Linha não serve ao disjuntor de 125 A, curva C, em 380 V. ${PEDE('6,99', '10')}` });
  });

  test('sem a Ik, só a fonte fica pendente na lista', () => {
    const k = curtoDe(referencia({}, { fonte: { modo: 'corrente', maxima: null, minima: null } }));
    expect(k.pendencias).toHaveLength(1);
    expect(k.linhas.QDG).toMatchObject({ kaMinimo: null, especificacao: null, interrupcao: { classe: 'pendente' } });
    expect(k.avisosDosQuadros).toEqual({});
  });
});

describe('disparo, só quando ligado', () => {
  const longo = (doCurto: Partial<Curto> = {}) => {
    const p = referencia({ QDG: DEZ, t: { ...DEZ, ...ANALISAR } }, doCurto);
    p.circuitos[0].trecho.comprimento = 60;
    return p;
  };

  test('desligado: nada calculado nem pendente, inclusive a mínima da fonte', () => {
    const k = curtoDe(longo());
    expect(k.linhas.t).toMatchObject({ minimaNoFim: null, tipoDaMinima: null, interrupcao: { classe: 'atende' } });
    for (const campo of ['disparo', 'comprimentoMaximo', 'secaoASugerir']) expect(k.linhas.t).not.toHaveProperty(campo);
    expect(calcularProjeto(longo({ fonte: { modo: 'corrente', maxima: 6, minima: null } }))).toMatchObject({ atende: true, pendencias: [] });
    expect(JSON.stringify(k.avisos)).not.toMatch(/disparo|Ik mínima/);
  });

  test.each([['acima da máxima', 99], ['negativa', -1], ['zero', 0]])('desligado, a mínima da fonte %s não conta; ligado, conta', (_, minima) => {
    const p = longo();
    const com = (valor: number | null, ligado: Partial<Curto> = {}) =>
      calcularProjeto({ ...p, curto: { ...p.curto!, fonte: { modo: 'corrente', maxima: 6, minima: valor }, ...ligado } });
    expect(com(minima)).toEqual(com(null));
    expect(com(minima)).toMatchObject({ atende: true, pendencias: [], curto: { origem: { maxima: expect.closeTo(6000, 6) } } });
    expect(com(minima, { verificarDisparo: true }).curto!.pendencias[0].mensagem).toMatch(/Ik mínima/);
  });

  test('ligado: só nas linhas analisadas, e a mínima da fonte volta a ser pedida', () => {
    const k = curtoDe(longo({ verificarDisparo: true }));
    expect(k.linhas.t.disparo!.classe).toBe('nao-atende');
    expect(k.linhas.QDG.disparo!.classe).toBe('atende');
    expect(Object.keys(k.linhas)).toEqual(['QDG', 't']);
    expect(curtoDe(longo({ verificarDisparo: true, fonte: { modo: 'corrente', maxima: 6, minima: null } })).pendencias[0].mensagem).toContain('Ik mínima na origem');
  });

  test('campos por terminar: os do disparo só prendem com ele ligado; os do I²t e os de quem não é analisado, nunca', () => {
    const r = (rascunhos: Rascunhos, doCurto: Partial<Curto> = {}) =>
      calcularComRascunhos(referencia({ QDG: DEZ, m: { ...DEZ, ...ANALISAR } }, { disjuntores: [LINHA], ...doCurto }), rascunhos).atende;
    const doDisparo: Rascunhos[] = [{ m: { 'curto:disparo': '1,' } }, { curto: { 'fonte.minima': '1,' } }, { curto: { 'disjuntores.l.correntes.0.disparo': '1,' } }];
    for (const x of doDisparo) expect([r(x), r(x, { verificarDisparo: true })], JSON.stringify(x)).toEqual([true, false]);
    const semUso: Rascunhos[] = [{ m: { 'curto:i2t': '1,', 'curto:ik': '' } }, { t: { 'curto:ka': '1,' } }, { curto: { 'disjuntores.l.correntes.0.energia.desde': '1,' } }];
    for (const x of semUso) {
      expect(r(x, { verificarDisparo: true }), JSON.stringify(x)).toBe(true);
    }
    expect([r({ m: { 'curto:ka': '1,' } }), r({ curto: { 'fonte.potencia': '1,' } })]).toEqual([false, false]);
  });
});

describe('I²t máximo e especificação', () => {
  const m = (doM: Partial<Trecho> = {}, doCurto: Partial<Curto> = {}, mudar: (p: Projeto) => void = () => {}) => {
    const p = referencia({ m: ANALISAR }, doCurto, doM);
    mudar(p);
    return curtoDe(p).linhas;
  };

  test('6 mm² de PVC', () => {
    expect(m().m).toMatchObject({
      i2tMaximo: 476100, kaMinimo: 10, especificacao: 'Disjuntor 3P 32 A, curva C, mínimo 10 kA em 380 V, I²t máximo de 476.100 A²s no curto de 6,55 kA',
    });
  });

  test('HEPR: k de 143, e o I²t arredondado para baixo', () => {
    const x = m({ origemCabo: HEPR, arranjo: null, secao: 2.5, disjuntor: 16 }, {}, (p) => {
      Object.assign(p.circuitos[1].trecho.instalacao, { tipoCabo: 'unipolar', classe: 90 });
    }).m;
    expect(x.i2tMaximo).toBe((143 * 2.5) ** 2);
    expect(x.especificacao).toContain('I²t máximo de 127.806 A²s');
  });

  test('o neutro reduzido manda', () => {
    const x = m({ secao: 35, neutroReduzido: true, disjuntor: 63 }, {}, (p) => { p.circuitos[1].comNeutro = true; }).m;
    expect(x.i2tMaximo).toBe((115 * 25) ** 2);
  });

  test('isolação fora da Tabela 30: sem I²t, e o texto termina na tensão', () => {
    const x = m({}, {}, (p) => { p.cabos = p.cabos.map((c) => ({ ...c, isolacao: 'SHF1' })); });
    expect(x.m).toMatchObject({ i2tMaximo: null, especificacao: 'Disjuntor 3P 32 A, curva C, mínimo 10 kA em 380 V' });
  });

  test('o geral, e o do trecho 2 de um quadro com transformador: sem I²t', () => {
    const p = referencia();
    p.quadros.push(quadro('QD1', { paiId: 'QDG', alimentador: cabo({ comprimento: 10, secao: 25, disjuntor: 50 }) }));
    p.circuitos[1].quadroId = 'QD1';
    expect(curtoDe(p).linhas['QD1:geral']).toMatchObject({ i2tMaximo: null, especificacao: 'Disjuntor 3P 50 A, curva C, mínimo 6 kA em 380 V' });
    p.quadros[1].transformador = transformador({ secundario: cabo({ comprimento: 5, secao: 50, disjuntor: 100 }) });
    const { linhas } = curtoDe(p);
    expect(linhas['QD1:secundario']).toMatchObject({ i2tMaximo: null, especificacao: expect.stringMatching(/^Disjuntor 3P 100 A, curva C, mínimo \S+ kA em 220 V$/) });
    expect(linhas.QD1.especificacao).toContain('I²t máximo de');
  });

  test('sem curva acima de 125 A, e em linha de catálogo que não a tem', () => {
    const p = referencia();
    p.quadros[0].alimentador = { ...p.quadros[0].alimentador, disjuntor: 160, secao: 95 };
    expect(curtoDe(p).linhas.QDG.especificacao).toMatch(/^Disjuntor 3P 160 A, mínimo 10 kA/);
    expect(m({}, { disjuntores: [{ ...LINHA, curvas: null }] }).m.especificacao).toMatch(/^Disjuntor 3P 32 A, mínimo 10 kA/);
  });

  test('polos pelas fases do circuito', () => {
    expect(curtoDe(referencia({ t: ANALISAR })).linhas.t.especificacao).toBe('Disjuntor 1P 16 A, curva C, mínimo 10 kA em 220/380 V, I²t máximo de 82.656 A²s no curto de 6,55 kA');
  });
});

describe('tensão do disjuntor de 1 polo', () => {
  const particular = { analisar: true, capacidade: { ka: 10, tensao: 380 } } as const;

  test('fase-neutro e entre fases; o kA e a tensão conferida continuam os entre fases', () => {
    const t = curtoDe(referencia({ t: particular })).linhas.t;
    expect(t.especificacao).toContain('Disjuntor 1P 16 A, curva C, mínimo 10 kA em 220/380 V,');
    expect(t.interrupcao.classe).toBe('atende');
    expect(t.disjuntor?.tensao).toBe(380);
  });

  test('em 220/127 V', () => {
    const p = { ...referencia({ t: ANALISAR }), tensaoLinha: 220, tensaoFase: 127 };
    expect(curtoDe(p).linhas.t.especificacao).toContain(' em 127/220 V,');
  });

  test('depois de um transformador monofásico com neutro, as duas são iguais: um valor só', () => {
    const p = referencia({ t: ANALISAR });
    p.circuitos[0].transformador = monofasico({ comNeutro: true, tensaoLinha: 220, secundario: cabo({ comprimento: 5, secao: 4, disjuntor: 16 }) });
    expect(curtoDe(p).linhas['t:secundario'].especificacao).toMatch(/^Disjuntor 1P 16 A, curva C, mínimo \S+ kA em 220 V,/);
  });

  test('2 e 3 polos ficam com a entre fases', () => {
    const p = referencia({ m: ANALISAR });
    expect(curtoDe(p).linhas.m.especificacao).toContain('Disjuntor 3P 32 A, curva C, mínimo 10 kA em 380 V,');
    Object.assign(p.circuitos[1], { fases: ['A', 'B'], cargas: [carga({ potencia: 4000 })] });
    expect(curtoDe(p).linhas.m.especificacao).toContain('Disjuntor 2P 32 A, curva C, mínimo 10 kA em 380 V,');
  });
});

test('acima de 125 A a curva não se diz, no disjuntor conferido como na especificação', () => {
  const p = referencia();
  expect(textoDoConferido(curtoDe(p).linhas.QDG)).toBe('125 A C');
  p.quadros[0].alimentador = { ...p.quadros[0].alimentador, disjuntor: 160, secao: 95 };
  const linha = curtoDe(p).linhas.QDG;
  expect(textoDoConferido(linha)).toBe('160 A');
  expect(linha.especificacao).toMatch(/^Disjuntor 3P 160 A, mínimo/);
});

describe('aviso de cada quadro', () => {
  const AVISO = 'Curto neste quadro: 6,55 kA. Os disjuntores dos circuitos também precisam suportar esse valor, ou ter a proteção do disjuntor a montante confirmada pelo fabricante.';
  test('só onde há circuito não analisado, e fora dos avisos', () => {
    const p = referencia({ t: ANALISAR });
    const r = calcularProjeto(p);
    expect(r.curto!.avisosDosQuadros).toEqual({ QDG: AVISO });
    expect(JSON.stringify([r.curto!.avisos, r.curto!.pendencias, avisosDo(p, r, {})])).not.toContain('Curto neste quadro');
    expect(curtoDe(referencia({ t: ANALISAR, m: ANALISAR })).avisosDosQuadros).toEqual({});
  });
});

describe('projetos da 0.7.0', () => {
  test.each<[string, DisjuntorParticular]>([
    ['capacidade', DEZ], ['disparo', { disparo: 100 }], ['linhaId', { linhaId: 'l' }], ['energia', { energia: { ik: 1, i2t: 1, tensao: 380 } }],
    ['conferido', { conferido: { referencia: 'x', ik: 1, secao: 1, neutro: null, origemCabo: '', in: 1, curva: 'C', tensao: 1, linhaId: null, dadosDaLinha: null, proprios: null } }],
  ])('circuito com %s próprio passa a analisado, e nada se perde', (_, meu) => {
    const p = referencia({ QDG: DEZ, t: meu });
    expect(marcarOsComDados(p, {}).curto!.particulares).toEqual({ QDG: DEZ, t: { ...meu, analisar: true } });
  });

  test('pelo trecho depois do transformador, também', () => {
    const p = referencia({ 'm:secundario': { disparo: 100 } });
    expect(marcarOsComDados(p, {})).toBe(p); // sem transformador, não vale
    p.circuitos[1].transformador = trafoDaCarga();
    expect(marcarOsComDados(p, {}).curto!.particulares).toEqual({ 'm:secundario': { disparo: 100 }, m: ANALISAR });
  });

  test('só com texto por terminar, no trecho ou no de depois do transformador, também', () => {
    const p = referencia();
    p.circuitos[1].transformador = trafoDaCarga();
    expect(marcarOsComDados(p, { t: { 'curto:ka': '1,' } }).curto!.particulares).toEqual({ t: ANALISAR });
    expect(marcarOsComDados(p, { 'm:secundario': { 'curto:disparo': '1,' } }).curto!.particulares).toEqual({ m: ANALISAR });
    for (const x of [{ t: { comprimento: '1,' } }, { t: {} }, { QDG: { 'curto:ka': '1,' } }, { curto: { 'fonte.potencia': '1,' } }] as Rascunhos[]) expect(marcarOsComDados(p, x)).toBe(p);
  });

  test('o que não muda é o mesmo projeto: desligado, sem curto, sem dados ou já marcado', () => {
    const ps = [referencia({ t: DEZ }, { ligado: false }), { ...referencia(), curto: undefined }, referencia({ QDG: DEZ }), referencia({ t: { ...DEZ, ...ANALISAR } })];
    for (const p of ps) expect(marcarOsComDados(p, {})).toBe(p);
  });
});

test('escolhas de tipo errado viram pendência, e não uma verificação calada', () => {
  expect(sanear(referencia()).faltas).toEqual([]);
  expect(sanear(referencia({}, { verificarDisparo: 'sim' as never })).faltas).toEqual([{ alvoId: null, mensagem: 'Diga se o disparo no fim da linha é verificado no curto-circuito.' }]);
  expect(sanear(referencia({ t: { analisar: 1 as never } })).faltas).toEqual([{ alvoId: null, mensagem: 'Diga quais circuitos são analisados no curto-circuito.' }]);
});

test('marcar circuitos e ligar o disparo não mudam as Ik nem a interrupção dos outros', () => {
  const p = projetoComCurto();
  const tudo = curtoDe(p);
  delete p.curto!.verificarDisparo;
  for (const x of Object.values(p.curto!.particulares)) delete x.analisar;
  const so = curtoDe(p);
  expect([so.origem, so.quadros]).toEqual([tudo.origem, tudo.quadros]);
  expect(Object.keys(so.linhas).sort()).toEqual(['QD1', 'QD1:geral', 'QDG']);
  for (const [alvo, l] of Object.entries(so.linhas)) {
    const { noInicio, interrupcao, capacidade, kaMinimo: minimo, i2tMaximo, especificacao } = tudo.linhas[alvo];
    expect(l).toMatchObject({ noInicio, interrupcao, capacidade, kaMinimo: minimo, i2tMaximo, especificacao });
  }
});
