// Curto-circuito básico. Os valores de referência são os do projeto da etapa, conferidos fora do app.
import { ORIGEM_PADRAO } from '../../catalogo/fabrica';
import { numeroDoPasso } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';
import { equacao } from '../../relatorio/equacao';
import { carga, circuito, HEPR, projeto, projetoComCurto, quadro, trafoDaCarga, transformador, monofasico } from '../../testes/quadros';
import { calcularProjeto } from './calculo';
import { limitesDeCurto } from './impedancia';
import { LINHAS_PRONTAS } from './linhasProntas';
import { ondeNoEstudo } from './onde';
import { nomeDoAlvo } from './projeto';
import type { Circuito, Curto, DisjuntorParticular, FonteDeCurto, LinhaDeDisjuntor, Projeto, Trecho } from './projeto';
import { calcularComRascunhos, sugerirSecoes, type Rascunhos } from './rascunhos';
import { avisosDo, situacaoDoProjeto, situacaoDoQuadro } from './resumo';
import { sanear } from './sanear';

const linha = (nome: string): LinhaDeDisjuntor => ({ id: nome, ...structuredClone(LINHAS_PRONTAS.find((x) => x.nome === nome)!) });
const PIOR_ANGULO = 9816.73; // A, no QDG com 10 kA na origem: a conta de malhas de 0° a 90°, de 0,1° em 0,1°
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
    emA(k.origem.maxima, 6988.9);
    expect(k.origem.tipo).toBe('trifásica');
    emA(k.quadros.QDG.maxima, 6551.9); // a trifásica é de 6.433,2 A
    expect(k.quadros.QDG.tipo).toBe('duas fases-neutro');
    expect(c.noInicio).toEqual(k.quadros.QDG);
    emA(c.minimaNoFim, 324.9);
    expect(c.tipoDaMinima).toBe('fase-neutro');
    emA(dados(caso({ comprimento: 60 })).c.minimaNoFim, 138.3);
  });

  test('transformador entre quadros: sem neutro no trecho 1, e a fase-neutro maior que a trifásica depois dele', () => {
    const { curto: k } = dados(comTrafo());
    emA(k.linhas.QD2.minimaNoFim, 2821.3);
    expect(k.linhas.QD2.tipoDaMinima).toBe('fase-fase');
    emA(k.quadros.QD2.maxima, 3440.9);
    expect(k.quadros.QD2.tipo).toBe('fase-neutro');
  });

  test('fonte por corrente e rede de 100 MVA', () => {
    const { curto: k, c } = dados(caso({}, { fonte: { modo: 'corrente', maxima: 10, minima: 6 } }));
    emA(k.origem.maxima, 10000);
    emA(c.minimaNoFim, 314.3);
    // Com a média tensão, a fase-neutro passa da trifásica (6.677,5 A, em impedancia.test.ts): a Z0 é só a do transformador.
    const { origem } = dados(caso({}, { fonte: { ...FONTE, potenciaDeCurto: 100 } })).curto;
    emA(origem.maxima, 6778.2);
    expect(origem.tipo).toBe('fase-neutro');
  });

  test('o cabo entre a fonte e a origem entra na conta', () => {
    const k = dados(caso({}, { fonte: { ...FONTE, cabo: { origemCabo: ORIGEM_PADRAO, arranjo: null, secao: 70, neutro: 70, condutoresPorFase: 1, comprimento: 15 } } })).curto;
    emA(k.origem.maxima, 6551.9);
  });
});

describe('duas fases ao neutro', () => {
  const comAlimentador = (comprimento: number, doCurto: Partial<Curto> = {}, trecho: Partial<Trecho> = {}) => {
    const p = caso(trecho, doCurto);
    p.quadros[0].alimentador.comprimento = comprimento;
    return dados(p);
  };

  test('a que passa da trifásica: com 25 m de alimentador, o Easy9 de 6 kA não atende', () => {
    const { curto: k, c } = comAlimentador(25, { disjuntores: [linha('Easy9 6 kA')] });
    emA(k.quadros.QDG.maxima, 6170.8); // trifásica: 6.084,6 A
    expect(c.noInicio.tipo).toBe('duas fases-neutro');
    expect(c.interrupcao.classe).toBe('nao-atende');
    expect(c.interrupcao.passos[0].referencia).toContain('Falta duas fases-neutro');
    expect(c.interrupcao.passos[0].valor).toBe(c.noInicio.maxima);
    emA(comAlimentador(26).curto.quadros.QDG.maxima, 6132.3);
  });

  test('fonte só em kA: nunca abaixo do pior ângulo, e perto dele', () => {
    const { maxima, tipo } = dados(caso({}, { fonte: { modo: 'corrente', maxima: 10, minima: 6 } })).curto.quadros.QDG;
    expect(tipo).toBe('duas fases-neutro');
    expect(maxima!).toBeGreaterThanOrEqual(PIOR_ANGULO);
    expect(maxima! / PIOR_ANGULO).toBeLessThan(1.005);
  });

  describe('o neutro leva mais que as fases depois do triângulo-estrela, no QD2', () => {
    const c1 = (secao: number, comNeutro: boolean, energia: LinhaDeDisjuntor['correntes'][0]['energia'] = null, meu: DisjuntorParticular = {}) => {
      const p = comTrafo({ disjuntores: [{ ...TUDO, correntes: [{ de: 1, ate: 1000, disparo: null, energia }] }], particulares: { c1: meu } });
      Object.assign(p.circuitos[0], { comNeutro, trecho: { ...p.circuitos[0].trecho, secao } });
      return dados(p).curto.linhas.c1;
    };
    const DO_NEUTRO = 'Corrente do neutro na falta de duas fases a ele';

    test('0,1 s', () => {
      emA(Math.sqrt(c1(16, true).cabo!.passos.at(-1)!.valor / 0.1), 3902.0);
      emA(Math.sqrt(c1(16, false).cabo!.passos.at(-1)!.valor / 0.1), 3440.9);
      // 10 mm² suportam 3.637 A por 0,1 s.
      expect([c1(10, false), c1(10, true)].map((x) => x.cabo!.classe)).toEqual(['atende', 'pendente']);
    });

    test('a interrupção continua com a Ik de fase', () => {
      const c = c1(10, true, null, { capacidade: { ka: 3.45, tensao: 220 } });
      emA(c.noInicio.maxima, 3440.9);
      expect(c.interrupcao.classe).toBe('atende');
    });

    test('o ponto do catálogo e o I²t próprio', () => {
      const energia = { desde: 1, tensao: 440, pontos: [{ ik: 3.45, i2t: 1000 }, { ik: 4, i2t: 2e6 }] };
      expect(c1(10, true, energia).cabo).toMatchObject({ classe: 'nao-atende', texto: expect.stringContaining('2.000.000') });
      const meu = (ik: number) => c1(10, true, null, { energia: { ik, i2t: 1000, tensao: 220 } }).cabo!;
      expect(meu(3.89)).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('3,90 kA') });
      expect(meu(3.91).classe).toBe('atende');
    });

    test('a conferência guarda a corrente do cabo', () => {
      const { aConferir } = c1(10, true);
      emA(aConferir!.ik, 3902.0);
      const com = (ik: number) => c1(10, true, null, { conferido: { referencia: 'x', ...aConferir!, ik } }).cabo!.classe;
      expect([com(aConferir!.ik), com(3500)]).toEqual(['atende', 'pendente']);
      emA(c1(10, false).aConferir!.ik, 3440.9);
    });

    test('num circuito de uma fase, o cabo leva a Ik de fase', () => {
      const p = comTrafo({ disjuntores: [{ ...TUDO, correntes: [{ de: 1, ate: 1000, disparo: null, energia: null }] }] });
      p.circuitos = [circuito('c1', 'QD2', 'A', [carga({ potencia: 500 })], { trecho: cabo({ comprimento: 5, secao: 10, disjuntor: 25 }) })];
      const { c1: c } = dados(p).curto.linhas;
      emA(c.aConferir!.ik, 3440.9);
      expect(c.aConferir!.ik).toBe(c.noInicio.maxima);
      expect(c.cabo!.passos.some((y) => y.titulo === DO_NEUTRO)).toBe(false);
    });

    test('a memória diz quando a do neutro mandou', () => {
      for (const x of [c1(16, true), c1(10, true)]) emA(x.cabo!.passos.find((y) => y.titulo === DO_NEUTRO)?.valor, 3902.0);
      expect(c1(16, false).cabo!.passos.some((y) => y.titulo === DO_NEUTRO)).toBe(false);
      expect(dados(caso()).c.cabo!.passos.some((y) => y.titulo === DO_NEUTRO)).toBe(false);
    });
  });

  test('aviso único do polo neutro, só quando há neutro', () => {
    const quantos = (p: Projeto) => dados(p).curto.avisos.filter((x) => x.includes('polo neutro')).length;
    expect([quantos(caso()), quantos(comTrafo())]).toEqual([1, 1]);
    const sem = caso();
    sem.quadros = [quadro('QDG', { alimentador: cabo({ comprimento: 10, secao: 25, disjuntor: 63 }), transformador: transformador({ potencia: null, secundario: cabo({ comprimento: 5 }) }) })];
    sem.circuitos = [];
    expect(quantos(sem)).toBe(0);
  });
});

// Valores de uma conta de malhas nas três fases, feita fora do app sobre a resistência e a reatância do catálogo.
describe('valores de fora', () => {
  const EASY9 = { disjuntores: [linha('Easy9 3 kA')] }; // 5 kA até 230 V e 3 kA até 400 V: diz a tensão usada
  const doCircuito = (fases: string, comNeutro: boolean, trafo?: ReturnType<typeof trafoDaCarga>, doCurto: Partial<Curto> = {}) => {
    const p = caso({}, doCurto);
    p.circuitos = [circuito('c', 'QDG', fases, [carga({ potencia: 500 })], { comNeutro, ...(trafo && { transformador: trafo }),
      trecho: cabo(trafo ? { comprimento: 20, secao: 4, disjuntor: 20 } : { comprimento: 25, secao: 2.5, disjuntor: 16 }) })];
    return dados(p).curto.linhas;
  };
  const DEPOIS = cabo({ comprimento: 10, secao: 6, disjuntor: 32 });

  test('alimentador com dois condutores por fase', () => {
    const p = caso();
    p.quadros[0].alimentador = { ...p.quadros[0].alimentador, condutoresPorFase: 2, paralelosConferidos: true, disjuntor: 160 };
    emA(dados(p).curto.quadros.QDG.maxima, 6808.5);
  });

  test('os trechos de cima à temperatura de serviço na mínima', () => {
    const p = caso();
    p.quadros[0].alimentador.comprimento = 100;
    emA(dados(p).c.minimaNoFim, 298.6, 0.05);
    const abaixo = comTrafo();
    abaixo.circuitos[0].comNeutro = true;
    emA(dados(abaixo).curto.linhas.c1.minimaNoFim, 1450.4);
  });

  test('circuito de duas fases sem neutro', () => {
    const { c } = doCircuito('AB', false);
    emA(c.minimaNoFim, 550.3);
    expect(c.tipoDaMinima).toBe('fase-fase');
  });

  test.each<[string, string, boolean, Parameters<typeof trafoDaCarga>[0], number, number, string]>([
    ['monofásico entre fases, com neutro', 'AB', false, { ligacao: 'monofasico', comNeutro: true }, 326.6, 256.7, 'fase-neutro'],
    ['monofásico entre fases, sem neutro', 'AB', false, { ligacao: 'monofasico', comNeutro: false }, 326.6, 256.7, 'fase-fase'],
    ['monofásico entre fase e neutro', 'A', true, { ligacao: 'monofasico', comNeutro: true }, 277.9, 216.1, 'fase-neutro'],
    ['estrela-estrela com neutro', 'ABC', true, { ligacao: 'estrela-estrela', comNeutro: true }, 846.2, 415.8, 'fase-neutro'],
    ['triângulo-estrela sem neutro', 'ABC', false, { ligacao: 'triangulo-estrela', comNeutro: false }, 833.8, 502.0, 'fase-fase'],
    ['triângulo-estrela com neutro', 'ABC', false, { ligacao: 'triangulo-estrela', comNeutro: true }, 907.7, 502.0, 'fase-fase'],
  ])('transformador de circuito: %s', (_, fases, comNeutro, trafo, maxima, minima, tipo) => {
    const t = trafo!.ligacao === 'monofasico' ? monofasico({ ...trafo, secundario: DEPOIS }) : trafoDaCarga({ ...trafo, secundario: DEPOIS });
    const { c, 'c:secundario': dois } = doCircuito(fases, comNeutro, t, EASY9);
    emA(dois.noInicio.maxima, maxima, 0.1);
    emA(dois.minimaNoFim, minima, 0.1);
    expect(dois.tipoDaMinima).toBe(tipo);
    expect([c.capacidade, dois.capacidade]).toEqual([3, 5]);
    expect(dois.avisos.join()).toMatch(/entre o transformador.*não é verificado/i);
  });

  test('quadro com transformador: cada disjuntor na tensão do lado dele', () => {
    const { linhas } = dados(comTrafo(EASY9, { secundario: cabo({ comprimento: 5, secao: 70, disjuntor: 63 }) })).curto;
    expect([linhas.QD2.capacidade, linhas['QD2:secundario'].capacidade]).toEqual([3, 5]);
  });

  test('linha sem curva e sem o disparo: pendente, e não o múltiplo', () => {
    expect(dados(caso({}, { disjuntores: [{ ...TUDO, curvas: null }] })).c.disparo).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('não tem curva') });
  });
});

describe('valores próprios e a tensão', () => {
  test.each([['capacidade', { capacidade: { ka: 20, tensao: 380 } }, 'interrupcao'], ['energia', { energia: { ik: 20, i2t: 20000, tensao: 380 } }, 'cabo']] as const)(
    '%s: vale até a tensão guardada', (_, meu, qual) => {
      const em = (tensaoLinha: number, tensaoFase: number, x: DisjuntorParticular = meu) =>
        dados(caso({}, { ...particular(x), disjuntores: [] }, { tensaoLinha, tensaoFase })).c[qual]!;
      expect(em(380, 220).classe).toBe('atende');
      expect(em(220, 127).classe).toBe('atende');
      expect(em(440, 254)).toMatchObject({ classe: 'pendente', texto: expect.stringMatching(/380 V.*440 V/) });
      const [chave, valor] = Object.entries(meu)[0];
      for (const tensao of [undefined, NaN, 0]) expect(em(380, 220, { [chave]: { ...valor, tensao } } as never).classe).toBe('pendente');
    });
});

// Aplica cada sugestão e confere que a verificação passa.
function aplicar(p: Projeto, alvo: string, texto: string): { p: Projeto; qual: 'interrupcao' | 'disparo' | 'cabo' } | null {
  const novo = structuredClone(p);
  const dono = [...novo.quadros, ...novo.circuitos].find((x) => alvo === x.id || alvo === `${x.id}:secundario`)!;
  const t = alvo.endsWith(':secundario') ? dono.transformador!.secundario : 'alimentador' in dono ? dono.alimentador : dono.trecho;
  const calculado = calcularProjeto(p);
  const { dimensionado } = [...Object.entries(calculado.quadros), ...Object.entries(calculado.circuitos)]
    .map(([id, r]) => (id === alvo ? r : `${id}:secundario` === alvo ? r.secundario : undefined)).find(Boolean)!;
  t.secao = dimensionado!.secao;
  t.disjuntor = dimensionado!.in;
  const n = (re: RegExp) => { const m = re.exec(texto); return m && Number(m[1].replaceAll('.', '').replace(',', '.')); };
  const secao = n(/^Aumente a seção para ([\d.,]+) mm²/);
  if (secao) { t.secao = secao; return { p: novo, qual: texto.includes('Ik mínima') ? 'disparo' : 'cabo' }; }
  const curva = /curva ([BC]),/.exec(texto);
  if (curva) { t.curva = curva[1] as 'B'; return { p: novo, qual: 'disparo' }; }
  const metros = n(/comprimento máximo é de ([\d.,]+) m/);
  if (metros !== null) { t.comprimento = metros; return { p: novo, qual: 'disparo' }; }
  const meu = (x: DisjuntorParticular) => { novo.curto!.particulares[alvo] = { ...novo.curto!.particulares[alvo], ...x }; };
  const disparo = n(/garantido até ([\d.,]+) A/);
  if (disparo) { meu({ disparo }); return { p: novo, qual: 'disparo' }; }
  const ka = n(/pelo menos ([\d.,]+) kA/);
  if (ka) { meu({ capacidade: { ka, tensao: n(/kA em ([\d.,]+) V/)! } }); return { p: novo, qual: 'interrupcao' }; }
  return null; // as que só dizem que não há seção
}
const conferirSugestoes = (p: Projeto) => Object.entries(calcularProjeto(p).curto!.linhas).flatMap(([alvo, l]) => [...l.sugestoes, ...(l.secaoASugerir ? sugerirSecoes(p, {}, alvo) : [])].flatMap((texto) => {
  if (alvo.endsWith(':geral')) return [];
  const feito = aplicar(p, alvo, texto);
  if (!feito) return texto.startsWith('Nenhuma') ? [] : [`não reconhecida: ${texto}`];
  const v = calcularProjeto(feito.p).curto!.linhas[alvo][feito.qual];
  return v === undefined || v.classe === 'atende' ? [] : [`${alvo}: ${texto} -> ${v.classe}: ${v.texto}`];
}));

describe('sugestões', () => {
  const reduzido = (neutroCarregado = false, comprimento = 60) => {
    const p = caso();
    p.circuitos = [circuito('c', 'QDG', 'ABC', [carga({ potencia: 20000 })], { comNeutro: true,
      trecho: cabo({ comprimento, secao: 25, disjuntor: 50, neutroReduzido: true, neutroCarregado }) })];
    return p;
  };

  test('25 mm² com neutro reduzido: conta com o neutro que a seção maior teria', () => {
    const p = reduzido();
    // Com 35 mm² o neutro continua de 25 mm².
    const { minimaNoFim } = dados({ ...p, circuitos: [{ ...p.circuitos[0], trecho: { ...p.circuitos[0].trecho, secao: 35 } }] }).c;
    const comNeutroCheio = dados({ ...reduzido(true), circuitos: [{ ...p.circuitos[0], trecho: { ...p.circuitos[0].trecho, secao: 35, neutroCarregado: true } }] }).c.minimaNoFim!;
    expect(comNeutroCheio).toBeGreaterThan(minimaNoFim! + 5);
    const disparo = (minimaNoFim! + comNeutroCheio) / 2; // só passa com o neutro igual à fase
    const texto = (carregado: boolean) => sugerirSecoes({ ...reduzido(carregado), curto: curto({ particulares: { c: { disparo } } }) }, {}, 'c').join(' ');
    expect(texto(true)).toContain('para 35 mm²');
    expect(texto(false)).toMatch(/para (50|70) mm²/);
    for (const carregado of [false, true]) expect(conferirSugestoes({ ...reduzido(carregado), curto: curto({ particulares: { c: { disparo } } }) })).toEqual([]);
  });

  test('duas fases com neutro: o neutro reduzido não se aplica', () => {
    const p = reduzido();
    p.circuitos[0] = { ...p.circuitos[0], fases: ['A', 'B'], cargas: [carga({ potencia: 5000 })] };
    const com35 = dados({ ...p, circuitos: [{ ...p.circuitos[0], trecho: { ...p.circuitos[0].trecho, secao: 35 } }] }).c.minimaNoFim!;
    expect(sugerirSecoes({ ...p, curto: curto({ particulares: { c: { disparo: com35 - 1 } } }) }, {}, 'c').join(' ')).toContain('para 35 mm²');
  });

  test('sorteio: toda sugestão, aplicada, resolve', () => {
    let semente = 7;
    const r = () => { semente = (semente * 48271) % 2147483647; return semente / 2147483647; };
    const um = <T,>(x: readonly T[]) => x[Math.floor(r() * x.length)];
    let quantas = 0;
    for (let i = 0; i < 80; i++) {
      const t = () => cabo({ comprimento: 5 + 90 * r(), curva: um(['B', 'C', 'D']), neutroReduzido: r() < 0.5, neutroCarregado: r() < 0.3, ...(r() < 0.5 && { secao: um([4, 10, 25, 35]) }) });
      const p = caso({}, { disjuntores: [um([linha('ComPacT NSXm F'), linha('Easy9 6 kA'), linha('Easy9 3 kA'), TUDO])] });
      p.quadros[0].alimentador = { ...p.quadros[0].alimentador, ...t(), secao: null, disjuntor: null };
      p.circuitos = [0, 1, 2].map((j) => circuito(`c${j}`, 'QDG', um(['A', 'AB', 'ABC']), [carga({ potencia: um([800, 3000]) })], { comNeutro: true, trecho: t() }));
      quantas += Object.values(calcularProjeto(p).curto!.linhas).reduce((n, l) => n + l.sugestoes.length, 0);
      expect(conferirSugestoes(p), `caso ${i}`).toEqual([]);
    }
    expect(quantas).toBeGreaterThan(100);
  });
});

describe('disparo', () => {
  test('C16 atende com 25 m e não com 60 m; os comprimentos máximos', () => {
    const { c } = dados(caso());
    expect(c.disparo!.classe).toBe('atende');
    emA(c.comprimentoMaximo, 51.7, 0.05);
    const longe = dados(caso({ comprimento: 60 }));
    expect(longe.c.disparo).toMatchObject({ classe: 'nao-atende', texto: expect.stringContaining('160 A') });
    expect(longe.c.sugestoes.join(' ')).toMatch(/curva B.*51,7 m/);
    expect(sugerirSecoes(caso({ comprimento: 60 }), {}, 'c')).toEqual(['Aumente a seção para 4 mm²: a Ik mínima passa a garantir o disparo.']);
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
    expect(c.interrupcao).toMatchObject({ classe: 'nao-atende', texto: expect.stringContaining('6,55') });
    expect(c.linha!.nome).toBe('Easy9 6 kA');
    expect(situacaoDoProjeto(caso({}, { disjuntores: [linha('Easy9 6 kA')] }), r).texto).toMatch(/^NÃO ATENDE/);
    expect(dados(caso({}, { ...particular({ capacidade: { ka: 10, tensao: 380 } }), disjuntores: [linha('Easy9 6 kA')] })).c.interrupcao.classe).toBe('atende');
  });

  test('NSXm F de 16 A: interrompe, não dispara, e o cabo depende da seção', () => {
    const NSXM = { disjuntores: [linha('ComPacT NSXm F')] };
    const { c } = dados(caso({}, NSXM));
    expect([c.interrupcao, c.disparo!, c.cabo!].map((v) => v.classe)).toEqual(['atende', 'nao-atende', 'nao-atende']);
    expect(c.disparo!.texto).toContain('600');
    expect(c.cabo!.passos.map((x) => x.valor)).toEqual([82656.25, 110000]);
    expect(sugerirSecoes(caso({}, NSXM), {}, 'c').join(' ')).toContain('4 mm², que suporta');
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
    const p = caso({}, { disjuntores: [TUDO], particulares: { 'QD1:geral': { capacidade: { ka: 1, tensao: 380 } } } });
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
    expect(com({ desde: 6.56 }).classe).toBe('pendente');
    expect(com({ tensao: 230 }).classe).toBe('pendente');
    expect(com({ pontos: [{ ik: 7, i2t: 82657 }] }).classe).toBe('nao-atende');
  });

  test('o I²t digitado só vale até a Ik dele', () => {
    const com = (ik: number) => dados(caso({}, particular({ energia: { ik, i2t: 20000, tensao: 380 } }))).c.cabo!;
    expect(com(6.56).classe).toBe('atende');
    expect(com(6.55)).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('6,55') });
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
      ['a Ik subiu', { ik: 6000 }, /corrente de curto no cabo passou/], ['a seção caiu', { secao: 4 }, /seção diminuiu/], ['o neutro caiu', { neutro: 4 }, /neutro diminuiu/],
      ['outro cabo', { origemCabo: HEPR }, /cabo mudou/], ['outro In', { in: 20 }, /corrente do disjuntor/], ['outra curva', { curva: 'B' }, /curva/],
      ['outra linha', { linhaId: 'outra' }, /linha do disjuntor/], ['neutro acrescentado', { neutro: null }, /ganhou neutro/],
      ...[null, 0, NaN, undefined].map((v): [string, object, RegExp] => [`seção ${v}`, { secao: v }, /faltam/]),
      ...[0, NaN, undefined].map((v): [string, object, RegExp] => [`neutro ${v}`, { neutro: v }, /faltam/]), ['Ik perdida', { ik: NaN }, /faltam/],
      ['outra tensão', { tensao: 220 }, /tensão/], ['tensão perdida', { tensao: undefined }, /tensão/], ['dados da linha perdidos', { dadosDaLinha: undefined }, /linha/], ['valores próprios perdidos', { proprios: undefined }, /próprios/],
    ])('deixa de valer: %s', (_, outra, motivo) => {
      expect(com(outra)).toMatchObject({ classe: 'pendente', texto: expect.stringMatching(motivo) });
    });

    // A mesma família, com o mesmo nome, e outro material ou outra isolação.
    test.each<[string, number, Partial<Cabo>, Partial<Cabo>, boolean]>([
      ['HEPR para PVC em 2,5 mm²', 2.5, { isolacao: 'HEPR' }, { isolacao: 'PVC' }, false],
      ['cobre para alumínio em 16 mm²', 16, { material: 'cobre' }, { material: 'aluminio' }, false],
      ['PVC para HEPR em 2,5 mm²', 2.5, { isolacao: 'PVC' }, { isolacao: 'HEPR' }, true],
    ])('%s: vale só se o cabo de agora suporta ao menos o mesmo', (_, secao, antes, agora, vale) => {
      const de = (cabo: Partial<Cabo>, meu: DisjuntorParticular = {}) => {
        // 600 A de disparo: a de 16 mm² também depende da conferência.
        const p = caso({ secao }, { disjuntores: [{ ...semEnergia, correntes: [{ de: 1, ate: 1000, disparo: 6000, energia: null }] }], ...particular(meu) });
        p.cabos = p.cabos.map((c) => ({ ...c, ...cabo }));
        return dados(p).c;
      };
      const { suporta, ...semEle } = de(antes).aConferir!;
      expect(suporta).toBe((limitesDeCurto({ ...caso().cabos[0], isolacao: 'LSHF/A', secao, ...antes })!.k * secao) ** 2);
      // O R a 20 °C do alimentador também muda com o material: com folga na corrente, só o cabo decide.
      const cabo = de(agora, { conferido: { referencia: 'x', suporta, ...semEle, ik: semEle.ik * 1.01 } }).cabo!;
      if (vale) expect(cabo.classe).toBe('atende');
      else expect(cabo).toMatchObject({ classe: 'pendente', texto: expect.stringMatching(/o cabo suporta menos: [\d.]+ A²s, e o conferido, [\d.]+ A²s/) });
      // De antes deste campo, ou com ele estragado: cai.
      for (const sem of [semEle, { ...semEle, suporta: NaN }, { ...semEle, suporta: 0 }]) {
        expect(de(antes, { conferido: { referencia: 'x', ...sem } }).cabo).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('falta a energia que o cabo conferido suporta') });
      }
    });

    test('a Ik que subiu pouco sai com as casas que a separam da conferida', () => {
      const { ik } = conferido();
      const [, antes, agora] = /passou de ([\d,]+) para ([\d,]+) kA/.exec(com({ ik: ik * 0.9999 }).texto)!;
      expect(antes).not.toBe(agora);
    });

    test('continua valendo se a Ik cai ou a seção sobe', () => {
      expect(com({ ik: 9000 }).classe).toBe('atende');
      expect(com({}, { secao: 4 }).classe).toBe('atende');
    });

    const com1 = (mudar: (x: LinhaDeDisjuntor) => void) => { const x = structuredClone(semEnergia); mudar(x); return com({}, {}, [x]); };
    test.each<[string, (x: LinhaDeDisjuntor) => void]>([
      ['nome', (x) => { x.nome = 'Outra'; }], ['fonte', (x) => { x.fonte = 'outra'; }], ['capacidade', (x) => { x.capacidades[0].ka = 60; }],
      ['disparo', (x) => { x.correntes[0].disparo = 150; }],
      ['energia', (x) => { x.correntes[0].energia = { desde: 0.1, tensao: 440, pontos: [{ ik: 1, i2t: 1 }] }; }],
    ])('mudou %s da linha usada, com o mesmo id: não vale mais', (_, mudar) => {
      expect(com1(mudar)).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('os dados da linha do disjuntor mudaram') });
    });

    test('a ordem das chaves do I²t da linha não a derruba', () => {
      const comEnergia = (energia: LinhaDeDisjuntor['correntes'][0]['energia']): LinhaDeDisjuntor => ({ ...TUDO, correntes: [{ de: 1, ate: 1000, disparo: null, energia }] });
      const antes = comEnergia({ desde: 0.1, tensao: 440, pontos: [{ ik: 1, i2t: 2 }] });
      const { aConferir } = dados(caso({}, { disjuntores: [antes] })).c;
      const depois = (energia: LinhaDeDisjuntor['correntes'][0]['energia']) =>
        dados(caso({}, { disjuntores: [comEnergia(energia)], ...particular({ conferido: { referencia: 'x', ...aConferir! } }) })).c.cabo!;
      expect(depois({ pontos: [{ i2t: 2, ik: 1 }], tensao: 440, desde: 0.1 }).classe).toBe('atende');
      for (const outra of [{ desde: 0.2 }, { tensao: 400 }, { pontos: [{ ik: 1, i2t: 3 }] }, { pontos: [{ ik: 1.1, i2t: 2 }] }]) {
        expect(depois({ desde: 0.1, tensao: 440, pontos: [{ ik: 1, i2t: 2 }], ...outra }).texto).toContain('os dados da linha do disjuntor mudaram');
      }
    });

    test.each<[string, DisjuntorParticular]>([
      ['disparo', { disparo: 150 }], ['capacidade', { capacidade: { ka: 20, tensao: 380 } }], ['energia', { energia: { ik: 1, i2t: 1, tensao: 380 } }],
    ])('mudou %s próprio do disjuntor: não vale mais', (_, meu) => {
      const classe = (antes: DisjuntorParticular, agora: DisjuntorParticular) => {
        const c = dados(caso({}, { disjuntores: [semEnergia], ...particular(antes) })).c.aConferir!;
        return dados(caso({}, { disjuntores: [semEnergia], ...particular({ ...agora, conferido: { referencia: 'x', ...c } }) })).c.cabo!;
      };
      expect(classe(meu, meu).classe).toBe('atende');
      for (const v of [classe({}, meu), classe(meu, {})]) expect(v).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('os valores próprios do disjuntor mudaram') });
    });

    test('disjuntor particular nulo, de um arquivo estragado: como se não houvesse', () => {
      expect(dados(caso({}, { disjuntores: [semEnergia], particulares: { c: null as never } })).c).toEqual(dados(caso({}, { disjuntores: [semEnergia] })).c);
    });

    test('a tensão do quadro mudou: não vale mais, mesmo com a Ik menor', () => {
      const p = caso({}, { disjuntores: [semEnergia], particulares: { c: { conferido: { ...conferido(), ik: 9000 } } } }, { tensaoLinha: 440, tensaoFase: 254 });
      expect(dados(p).c.cabo).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('a tensão mudou') });
    });

    test('não passa por cima de um I²t que reprova', () => {
      expect(com({}, {}, [{ ...TUDO, correntes: [{ ...TUDO.correntes[0], energia: { desde: 1, tensao: 440, pontos: [{ ik: 50, i2t: 9e9 }] } }] }]).classe).toBe('nao-atende');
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
    // Diz o quadro, o comprimento e as duas condições; continua aviso, não pendência.
    const aviso = k.semProtecao['QD2:secundario'];
    for (const dito of ['QD2', '5 m', 'risco de curto', 'combustíveis']) expect(aviso).toContain(dito);
    expect(r.pendencias.join(' ')).not.toContain('5.3.5.3');
    expect(dados(caso()).curto.semProtecao).toEqual({});
  });

  test('o KT de cada transformador no caminho sai na memória da Ik máxima, e não na da mínima', () => {
    const { linhas } = dados(comTrafo()).curto;
    const [maxima, minima] = [linhas.c1.interrupcao, linhas.c1.disparo!].map((v) => v.passos[0].referencia);
    expect(maxima).toContain('KT (IEC 60909): 0,9783 no transformador da fonte; 0,9768 no transformador TR1');
    expect(minima).not.toContain('KT');
    expect(linhas.QD2.interrupcao.passos[0].referencia).toContain('KT (IEC 60909): 0,9783 no transformador da fonte');
    const emKa = dados(comTrafo({ fonte: { modo: 'corrente', maxima: 10, minima: 6 } })).curto.linhas;
    expect(emKa.QD2.interrupcao.passos[0].referencia).not.toContain('KT');
    expect(emKa.c1.interrupcao.passos[0].referencia).toContain('KT (IEC 60909): 0,9768 no transformador TR1');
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
    expect(dois).toMatchObject({ noInicio: { tipo: 'duas fases-neutro' }, disparo: { classe: expect.any(String) }, cabo: { classe: expect.any(String) } });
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
  test('só reservas: “–”, sem pendência, com um aviso que diz quem é', () => {
    const p = caso({ secao: 4 });
    p.quadros.push(quadro('QR', { paiId: 'QDG', alimentador: cabo({ comprimento: 10 }), geral: { corrente: 63 } }), quadro('QS', {
      paiId: 'QR', alimentador: cabo({ comprimento: 10 }), transformador: transformador({ secundario: cabo({ comprimento: 5 }) }) }));
    p.circuitos.push(circuito('r', 'QS', 'A', [carga({ reserva: true })], { trecho: cabo({ comprimento: 5 }) }));
    const { curto: k, r } = dados(p);
    for (const id of ['QR', 'QS']) expect(k.quadros[id]).toEqual({ maxima: null, tipo: null });
    expect(Object.keys(k.linhas).sort()).toEqual(['QDG', 'c']);
    expect(k.pendencias).toEqual([]);
    const avisos = k.avisos.filter((x) => x.includes('só há cargas de reserva'));
    expect(avisos).toHaveLength(3);
    for (const nome of ['QR', 'QS', nomeDoAlvo(p, 'r')]) expect(avisos.some((x) => x.includes(nome)), nome).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/);
    expect(r.atende).toBe(true);
    expect(situacaoDoProjeto(p, r).texto).toBe('ATENDE');
  });

  describe('só reservas, mas com o que resolver: continua pendente', () => {
    const comReserva = (mudar: (c: Circuito) => void = () => {}) => {
      const p = caso({ secao: 4 });
      p.circuitos.push(circuito('r', 'QDG', 'A', [carga({ reserva: true })], { trecho: cabo({ comprimento: 5 }) }));
      mudar(p.circuitos[1]);
      return p;
    };
    const pendente = (r: ReturnType<typeof calcularProjeto>, alvo = 'r') => {
      expect(r.curto!.linhas[alvo]?.interrupcao.classe).toBe('pendente');
      expect(r.curto!.avisos.some((x) => x.includes('só há cargas de reserva'))).toBe(false);
      expect(r.atende).toBe(false);
    };

    test('sem nada a resolver, não há linha', () => {
      const r = calcularProjeto(comReserva());
      expect([r.atende, Object.keys(r.curto!.linhas)]).toEqual([true, ['QDG', 'c']]);
    });

    test('com pendência no trecho', () => {
      pendente(calcularProjeto(comReserva((c) => { c.trecho.comprimento = undefined as never; })));
    });

    test('com pendência só no trecho depois do transformador', () => {
      const p = comReserva((c) => { c.comNeutro = true; c.transformador = monofasico({ comNeutro: true, secundario: cabo({ comprimento: undefined }) }); });
      pendente(calcularProjeto(p), 'r:secundario');
    });

    test('com campo por terminar nele', () => {
      pendente(calcularComRascunhos(comReserva(), { r: { comprimento: '5,' } }));
    });

    test('à espera de um campo de outro trecho', () => {
      pendente(calcularProjeto(comReserva(), { campos: new Set(), esperam: new Set(['r']) }));
    });

    test('um quadro sem circuito nenhum', () => {
      const p = comReserva();
      p.quadros.push(quadro('QV', { paiId: 'QDG', alimentador: cabo({ comprimento: 10 }) }));
      const { curto: k, r } = dados(p);
      for (const id of ['QV', 'QV:geral']) expect(k.linhas[id].interrupcao.classe, id).toBe('pendente');
      expect(r.atende).toBe(false);
    });

    test('um circuito sem carga nenhuma não é de reserva, nem o quadro que o tem', () => {
      const p = comReserva();
      p.quadros.push(quadro('QV', { paiId: 'QDG', alimentador: cabo({ comprimento: 10 }) }));
      p.circuitos.push({ ...p.circuitos[1], id: 'v', quadroId: 'QV', cargas: [] }, { ...p.circuitos[1], id: 'w', quadroId: 'QV', cargas: [carga({ reserva: true })] });
      const { curto: k, r } = dados(p);
      for (const id of ['v', 'QV', 'QV:geral']) expect(k.linhas[id].interrupcao.classe, id).toBe('pendente');
      expect(k.linhas).not.toHaveProperty('w');
      expect(r.atende).toBe(false);
    });
  });

  test('sem dimensionamento por outro motivo continua pendente', () => {
    const vazio = caso({ secao: 4 });
    vazio.quadros.push(quadro('QV', { paiId: 'QDG', alimentador: cabo({ comprimento: 10 }) }));
    const semCabo = caso({ secao: 4 });
    semCabo.circuitos.push(circuito('r', 'QDG', 'A', [carga()], { trecho: cabo({ comprimento: null }) }));
    const misto = caso({ secao: 4 });
    misto.circuitos.push(circuito('r', 'QDG', 'A', [carga({ reserva: true }), carga({ potencia: NaN })], { trecho: cabo({ comprimento: 5 }) }));
    for (const [p, id] of [[vazio, 'QV'], [semCabo, 'r'], [misto, 'r']] as const) {
      const { curto: k, r } = dados(p);
      expect(k.linhas[id].interrupcao.classe).toBe('pendente');
      expect(r.atende).toBe(false);
    }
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

  test('rascunhos do curto: só com ele ligado, e nunca os de um geral que não existe mais', () => {
    const DO_CURTO = { curto: { 'fonte.potencia': '' }, c: { 'curto:capacidade': '1,' } };
    const p = caso({ secao: 4 });
    const desligado = { ...p, curto: { ...p.curto!, ligado: false } };
    const { curto: _, ...sem } = p;
    for (const x of [desligado, sem as Projeto]) {
      const { guardado, ...r } = calcularComRascunhos(x, DO_CURTO);
      expect(r).toEqual(guardado);
      expect(r.atende).toBe(true);
    }
    expect(calcularComRascunhos(p, { 'QDG:geral': { 'curto:capacidade': '1,' }, 'x:geral': { 'curto:capacidade': '' }, sumiu: { 'curto:capacidade': '' } }).atende).toBe(true);
    const comGeral = structuredClone(p);
    comGeral.quadros.push(quadro('QD1', { paiId: 'QDG', alimentador: cabo({ comprimento: 10, secao: 16, disjuntor: 50 }) }));
    comGeral.circuitos.push(circuito('d', 'QD1', 'ABC', [carga({ potencia: 3000 })], { trecho: cabo({ comprimento: 5, secao: 4, disjuntor: 16 }) }));
    const rascunho = { 'QD1:geral': { 'curto:capacidade': '1,' } };
    expect(calcularProjeto(comGeral).atende).toBe(true);
    expect(calcularComRascunhos(comGeral, rascunho).atende).toBe(false);
    comGeral.quadros[1].geral = null;
    expect(calcularComRascunhos(comGeral, rascunho).atende).toBe(true);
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

  test('avisos: o cabo até a origem não é verificado, e com origem em transformador ou gerador, o gerador pede conta à parte', () => {
    const de = (dado: Partial<Curto>, origem: Projeto['origem'] = 'trafo-ou-gerador') => dados(caso({}, dado, { origem })).curto.avisos;
    const cabo = { origemCabo: ORIGEM_PADRAO, arranjo: null, secao: 70, neutro: 70, condutoresPorFase: 1, comprimento: 5 };
    expect(de({}).filter((x) => x.includes('até a origem'))).toEqual([]);
    expect(de({ fonte: { ...FONTE, cabo } }).filter((x) => /até a origem.*capacidade, queda nem curto-circuito/.test(x))).toHaveLength(1);
    expect(de({}).filter((x) => /para o transformador informado.*gerador.*disparo/.test(x))).toHaveLength(1);
    expect(de({ fonte: { modo: 'corrente', maxima: 10, minima: 6 } }).filter((x) => /para a corrente informada.*gerador/.test(x))).toHaveLength(1);
    expect(de({}, 'entrega-bt').join()).not.toContain('gerador');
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

describe('sugestão de seção depois do transformador de um circuito, com a de antes automática', () => {
  // O trecho 1 diminui quando o 2 aumenta, porque os dois dividem a queda.
  const comDois = (dadosDoTrafo: Parameters<typeof trafoDaCarga>[0], doCurto: Partial<Curto>, primeiro: Partial<Trecho>, potencia = 7000, segundo: Partial<Trecho> = {}) => {
    const p = caso({}, doCurto);
    p.circuitos = [circuito('c', 'QDG', 'ABC', [carga({ potencia })], {
      numero: '7', nome: 'Torno', comNeutro: false, trecho: cabo({ comprimento: 60, disjuntor: 25, ...primeiro }),
      transformador: trafoDaCarga({ ...dadosDoTrafo, secundario: cabo({ comprimento: 60, disjuntor: 25, ...segundo }) }),
    })];
    return p;
  };
  const sugerida = (textos: string[]) => {
    const [, secao] = /^Aumente a seção para (\S+) mm²/.exec(textos.find((x) => x.startsWith('Aumente')) ?? '') ?? [];
    return secao === undefined ? null : Number(secao.replace(',', '.'));
  };
  const comSecoes = (p: Projeto, segunda: number, primeira: number | null = null) => {
    const novo = structuredClone(p);
    novo.circuitos[0].transformador!.secundario.secao = segunda;
    novo.circuitos[0].trecho.secao = primeira;
    return calcularProjeto(novo);
  };

  test('de um disparo reprovado, só sai a que resolve mesmo, ou a ordem de fixar o trecho 1', () => {
    const vistos = { simples: 0, fixando: 0, nenhuma: 0 };
    for (const comprimento of [40, 80, 120]) {
      for (const depois of [20, 40, 70]) {
        for (let disparo = 100; disparo <= 420; disparo += 8) {
          const p = comDois({}, { particulares: { 'c:secundario': { disparo } } }, { comprimento }, 7000, { comprimento: depois });
          const r = calcularProjeto(p);
          if (r.curto!.linhas['c:secundario'].disparo!.classe !== 'nao-atende') continue;
          const sugestoes = sugerirSecoes(p, {}, 'c:secundario');
          const secao = sugerida(sugestoes);
          if (secao === null) { vistos.nenhuma++; continue; }
          const primeira = r.circuitos.c.dimensionado!.secao;
          const fixar = sugestoes.find((x) => x.startsWith('Aumente'))!.includes('fixe');
          vistos[fixar ? 'fixando' : 'simples']++;
          expect(comSecoes(p, secao, fixar ? primeira : null).curto!.linhas['c:secundario'].disparo!.classe, `${comprimento} ${depois} ${disparo}`).toBe('atende');
          if (fixar) expect(sugestoes.join(' ')).toContain(`fixe em ${String(primeira).replace('.', ',')} mm² a seção de ${nomeDoAlvo(p, 'c')}`);
        }
      }
    }
    expect(vistos.simples).toBeGreaterThan(0);
    expect(vistos.fixando).toBeGreaterThan(0);
  });

  test('com a de antes fixada, a sugestão é a de sempre', () => {
    const p = comDois({}, { particulares: { 'c:secundario': { disparo: 450 } } }, { secao: 10 });
    const { disparo } = calcularProjeto(p).curto!.linhas['c:secundario'];
    const sugestoes = sugerirSecoes(p, {}, 'c:secundario');
    expect(disparo!.classe).toBe('nao-atende');
    expect(comSecoes(p, sugerida(sugestoes)!, 10).curto!.linhas['c:secundario'].disparo!.classe).toBe('atende');
    expect(sugestoes.join(' ')).not.toContain('fixe');
  });
});

describe('curto ausente ou danificado', () => {
  const classes = (p: Projeto) => {
    const { atende, curto: k, pendencias } = calcularProjeto(p);
    return { atende, semLer: pendencias.some((x) => /não puderam ser lid|dado ausente/.test(x.mensagem)), linhas: Object.fromEntries(Object.entries(k?.linhas ?? {}).map(([id, l]) => [id, [l.interrupcao, l.disparo, l.cabo].map((v) => v?.classe)])) };
  };

  test.each([['nulo', null], ['texto', 'x'], ['lista', []], ['vazio', {}], ['ligado de outro tipo', { ...curto(), ligado: 'sim' }], ['ligado nulo', { ...curto(), ligado: null }]])(
    '%s: não quebra, não atende e diz o que há', (_, valor) => {
      const r = calcularProjeto({ ...caso({ secao: 4 }), curto: valor as never });
      expect(r.atende).toBe(false);
      expect(r.pendencias).toContainEqual({ alvoId: null, mensagem: expect.stringContaining('curto-circuito') });
      expect(calcularComRascunhos({ ...caso({ secao: 4 }), curto: valor as never }, { c: { comprimento: '1,' } }).atende).toBe(false);
    });

  // Troca cada valor do curto por outro de tipo errado.
  test('qualquer valor de tipo errado: não quebra, e nada que reprovava ou estava pendente passa a atender', () => {
    type Solto = Record<string, unknown>;
    const inteiro = projetoComCurto();
    const reprovado = projetoComCurto();
    Object.assign(reprovado.curto!.particulares, { c1: {}, c2: { linhaId: 'l1' }, 'QD1:geral': { capacidade: { ka: 1, tensao: 380 } } });
    const lugares = (v: unknown, caminho: string[] = []): string[][] => (v && typeof v === 'object'
      ? Object.entries(v).flatMap(([k, x]) => [[...caminho, k], ...lugares(x, [...caminho, k])]) : []);
    for (const base of [inteiro, reprovado]) {
      const antes = classes(base);
      for (const caminho of lugares(base.curto)) {
        if (base === inteiro && caminho[1] !== 'c1') continue; // só a conferência difere entre os dois
        for (const valor of [null, undefined, 'x', 0, [], {}, [null]]) {
          const p = structuredClone(base);
          const dono = caminho.slice(0, -1).reduce((x, k) => x[k] as Solto, p.curto as unknown as Solto);
          const original = dono[caminho.at(-1)!];
          dono[caminho.at(-1)!] = valor;
          const onde = `${caminho.join('.')} = ${JSON.stringify(valor)}`;
          let depois: ReturnType<typeof classes>;
          try { depois = classes(p); } catch (erro) { throw new Error(`${onde}: ${String(erro)}`, { cause: erro }); }
          if (caminho[0] === 'ligado' && valor !== true) expect(depois.atende, onde).toBe(false);
          // Sem os dados próprios valem os da linha, e a falta deles é admitida; o que não se lê deixa uma pendência no projeto.
          if (caminho[0] === 'particulares' && caminho.length < 4 && (valor === undefined || JSON.stringify(valor) === '{}')) continue;
          // Um número ou uma lista no lugar de outros é um dado que se lê: a linha pode deixar de servir, e valer a seguinte.
          if (caminho[0] === 'disjuntores' && ((valor === 0 && typeof original === 'number') || (Array.isArray(valor) && !valor.length && Array.isArray(original)))) continue;
          if (depois.semLer) {
            expect(depois.atende, onde).toBe(false);
            continue;
          }
          for (const [id, vs] of Object.entries(antes.linhas)) {
            vs.forEach((v, i) => { if (v !== 'atende') expect(depois.linhas[id]?.[i], `${onde}, ${id}`).not.toBe('atende'); });
          }
        }
      }
    }
  });

  test('o cálculo diz só que há seção a sugerir; a sugestão sai à parte, e com o que está por terminar', () => {
    const p = caso({ comprimento: 60 });
    const { c } = dados(p);
    expect(c).toMatchObject({ secaoASugerir: true });
    expect(c.sugestoes.join(' ')).not.toContain('seção para');
    expect(dados(caso()).c).not.toHaveProperty('secaoASugerir');
    expect(sugerirSecoes(caso(), {}, 'c')).toEqual([]);
    expect(sugerirSecoes(p, { c: { comprimento: '6,' } }, 'c')).toEqual([]);
    expect(sugerirSecoes(p, {}, 'não existe')).toEqual([]);
    expect(sugerirSecoes({ ...p, curto: undefined }, {}, 'c')).toEqual([]);
    expect(sugerirSecoes({ ...p, curto: { ...p.curto!, ligado: false } }, {}, 'c')).toEqual([]);
  });

  test('o resultado gravado, que a tela usa só para a demanda, não leva o curto', () => {
    const p = caso({ comprimento: 60 });
    const semCurto = calcularProjeto({ ...p, curto: undefined });
    for (const r of [{}, { c: { comprimento: '6,' } }] as Rascunhos[]) expect(calcularComRascunhos(p, r).guardado).toEqual(semCurto);
    expect(calcularComRascunhos(p, {})).toMatchObject(calcularProjeto(p));
  });

  test('sanear tira os dados próprios de disjuntor que não existe mais, e só eles', () => {
    const p = projetoComCurto();
    const antes = structuredClone(p.curto!);
    expect(sanear(p).projeto.curto).toEqual(antes);
    Object.assign(p.curto!.particulares, { sumiu: { disparo: 1 }, 'QDG:geral': {}, 'c1:secundario': {}, 'c3:trafo': {} });
    const { projeto: limpo, faltas } = sanear(p);
    expect(limpo.curto).toEqual(antes);
    expect(faltas).toEqual([]);
    expect(p.curto!.particulares).toHaveProperty('sumiu');
    p.quadros[1].geral = null;
    delete p.circuitos[2].transformador;
    expect(Object.keys(sanear(p).projeto.curto!.particulares)).toEqual(['c2', 'c3', 'c1']);
  });

  test('sanear não conserta calado: lista e dados próprios ilegíveis viram pendência', () => {
    for (const parte of [{ disjuntores: null }, { particulares: undefined }, { particulares: [] }]) {
      const p = projetoComCurto();
      Object.assign(p.curto!, parte);
      expect(sanear(p).faltas, JSON.stringify(parte)).toHaveLength(1);
      p.curto!.ligado = false;
      expect(sanear(p).faltas).toEqual([]);
    }
  });
});

// A seção maior do circuito muda o agrupamento do eletroduto, e com ele a seção do alimentador que está no mesmo.
test('acha a seção que só resolve porque o alimentador, no mesmo eletroduto, também aumenta', () => {
  const t = (comprimento: number, eletroduto = '', curva: 'B' | 'C' | 'D' = 'B') => ({ origemCabo: 'Corfio Corfitox Flexível 750 V', arranjo: null, comprimento, eletroduto, curva });
  const c = (id: string, quadroId: string, potencia: number, trecho: Partial<Trecho>, comNeutro = true) =>
    circuito(id, quadroId, 'ABC', [carga({ potencia })], { comNeutro, trecho });
  const p = projeto({
    origem: 'trafo-ou-gerador',
    tensaoLinha: 380, tensaoFase: 220, curto: curto({ fonte: { modo: 'corrente', maxima: 10, minima: 8 } }),
    quadros: [
      quadro('Q0', { alimentador: t(29.5, '', 'C') }),
      quadro('Q1', { paiId: 'Q0', alimentador: t(31.25, 'E1', 'D'), transformador: transformador({ potencia: 75, impedancia: 4, perdasVazio: 400, perdasTotais: 1800, secundario: { ...t(34.3, '', 'D'), neutroReduzido: true } }) }),
      quadro('Q2', { paiId: 'Q1', alimentador: t(16.25, 'E2', 'D') }),
      quadro('Q3', { paiId: 'Q1', alimentador: t(27.5) }),
    ],
    circuitos: [
      c('c0', 'Q0', 5000, t(33.75, '', 'D'), false),
      { ...c('c1', 'Q0', 2000, t(16.5, '', 'D'), false), transformador: trafoDaCarga({ potencia: 15, impedancia: 4, perdasVazio: 100, perdasTotais: 450, secundario: { ...t(54.8, 'E2', 'D'), origemCabo: 'Corfio HEPR Flexível 0,6/1 kV unipolar' } }) },
      c('c2', 'Q2', 5000, t(22.25, 'E1')), c('c3', 'Q2', 800, t(5, 'E2', 'D')), c('c4', 'Q0', 5000, t(56.75, 'E2')),
      c('c5', 'Q3', 2000, t(97, 'E1'), false), c('c6', 'Q3', 800, t(62.5, 'E1')),
    ],
  });
  const antes = calcularProjeto(p);
  expect(antes.curto!.linhas.c3.disparo!.classe).toBe('nao-atende');
  const [texto] = sugerirSecoes(p, {}, 'c3');
  const secao = Number(/^Aumente a seção para ([\d.,]+) mm²/.exec(texto)?.[1].replace(',', '.'));
  // Com os outros trechos fixados como estão hoje, ela não resolveria.
  const com = (fixar: boolean) => {
    const novo = structuredClone(p);
    novo.circuitos.find((x) => x.id === 'c3')!.trecho.secao = secao;
    if (fixar) for (const q of novo.quadros) q.alimentador.secao = antes.quadros[q.id].dimensionado!.secao;
    return calcularProjeto(novo).curto!.linhas.c3.disparo!.classe;
  };
  expect(com(false)).toBe('atende');
  expect(com(true)).toBe('nao-atende');
});

describe('textos curtos: a fonte uma vez e sem casas a mais', () => {
  const c16 = (meu: DisjuntorParticular = {}) => dados(caso({}, { disjuntores: [linha('Easy9 6 kA')], particulares: { c: meu } })).c;
  const textos = (c: ReturnType<typeof c16>) => [c.interrupcao, c.disparo!, c.cabo!].map((v) => v.texto).join(' ');

  test('nos motivos e na memória, só o nome da linha; a fonte completa fica na linha usada', () => {
    const c = dados(caso({}, { disjuntores: [linha('ComPacT NSXm E')] })).c;
    expect(textos(c)).toContain('(ComPacT NSXm E)');
    expect(textos(c)).not.toContain('catálogo');
    expect(c.linha!.fonte).toContain('Schneider, catálogo ComPacT');
    for (const v of [c.interrupcao, c.disparo!, c.cabo!]) {
      const referencias = v.passos.map((x) => x.referencia).join(' ').toLowerCase();
      expect(referencias).toContain('compact nsxm e, ver a tabela de disjuntores');
      expect(referencias).not.toContain('schneider');
    }
  });

  test('correntes em A sem casas a partir de 100 A; I²t e k²S² inteiros', () => {
    expect(c16().disparo!.texto).toContain('Ik mínima de 325 A no fim da linha, maior ou igual aos 160 A');
    expect(c16().cabo!.texto).toContain('O cabo suporta 82.656 A²s');
    const comNsxm = dados(caso({}, { disjuntores: [linha('ComPacT NSXm E')] })).c.cabo!;
    expect(comNsxm.texto).toContain('I²t do disjuntor de 110.000 A²s');
    expect(comNsxm.texto).toContain('acima dos 82.656 A²s');
    expect(comNsxm.passos.map((x) => numeroDoPasso(x))).toEqual(['82.656', '110.000']);
    expect(numeroDoPasso(c16().disparo!.passos[0])).toBe('325');
    expect(c16().interrupcao.texto).toContain('6,00 kA (Easy9 6 kA)');
  });

  test('quando o arredondamento igualaria os lados do que não atende, saem as casas que os separam', () => {
    const disparo = c16({ disparo: 325.2 }).disparo!;
    expect(disparo.classe).toBe('nao-atende');
    expect(disparo.texto).toContain('Ik mínima de 324,9 A no fim da linha, menor que os 325,2 A');
    expect(numeroDoPasso(disparo.passos[0])).toBe('324,9');
    const cabo = c16({ energia: { ik: 20, i2t: 82656.4, tensao: 440 } }).cabo!;
    expect(cabo.classe).toBe('nao-atende');
    expect(cabo.texto).toContain('de 82.656,4 A²s');
    expect(cabo.texto).toContain('acima dos 82.656,3 A²s');
  });
});

describe('I²t por corrente nominal e a fonte dele', () => {
  const PONTOS = { desde: 0.1, tensao: 440, pontos: [{ ik: 20, i2t: 20000 }] };
  const dividida = (energia: LinhaDeDisjuntor['correntes'][0]['energia']): LinhaDeDisjuntor => {
    const x = linha('Easy9 6 kA');
    const cortes = [6, 10, 16, 20, 25, 32, 40, 50, 63];
    x.correntes = cortes.slice(1).map((ate, i) => ({ de: cortes[i], ate, disparo: null, energia: ate === 16 ? energia : null }));
    return x;
  };
  const com = (disjuntor: number, energia = PONTOS as LinhaDeDisjuntor['correntes'][0]['energia']) =>
    dados(caso({ disjuntor, secao: 4 }, { disjuntores: [dividida(energia)] })).c;

  test('Easy9 dividida, I²t só no de 16 A: o circuito de 16 A usa, o de 20 A continua pendente', () => {
    expect(com(16).cabo).toMatchObject({ classe: 'atende', texto: expect.stringContaining('I²t do disjuntor de 20.000 A²s') });
    expect(com(20).cabo).toMatchObject({ classe: 'pendente', texto: expect.stringContaining('não o traz') });
  });

  test('a fonte do I²t sai com a linha usada, não na memória; em branco, sem mudar o veredito', () => {
    const referencias = (energia: NonNullable<typeof PONTOS & { fonte?: string }>) => com(16, energia).cabo!.passos.map((x) => x.referencia).join(' ');
    for (const x of [PONTOS, { ...PONTOS, fonte: 'Curva X' }]) expect(referencias(x)).not.toMatch(/fonte do I²t|Curva X|Schneider/);
    expect(com(16).linha).toMatchObject({ fonteDoI2t: '' });
    expect(com(16, { ...PONTOS, fonte: ' Curva X ' } as never).linha).toMatchObject({ fonteDoI2t: 'Curva X' });
    expect(com(16).cabo!.texto).not.toContain('fonte');
    expect(com(20).linha).not.toHaveProperty('fonteDoI2t');
    for (const nome of ['ComPacT NSXm E', 'ComPacT NSX N, 400 e 630 A']) {
      const x = linha(nome);
      expect(x.correntes.map((f) => f.energia!.fonte)).toEqual(x.correntes.map(() => x.fonte));
    }
  });

  test('mudar a fonte do I²t derruba a conferência', () => {
    const semValor = (fonte?: string) => ({ ...TUDO, correntes: [{ de: 1, ate: 1000, disparo: null, energia: { desde: 50, tensao: 440, pontos: [{ ik: 60, i2t: 1 }], ...(fonte && { fonte }) } }] });
    const { aConferir } = dados(caso({}, { disjuntores: [semValor()] })).c;
    const cabo = (fonte?: string) => dados(caso({}, { disjuntores: [semValor(fonte)], ...particular({ conferido: { referencia: 'x', ...aConferir! } }) })).c.cabo!;
    expect(cabo().classe).toBe('atende');
    expect(cabo('outra').texto).toContain('os dados da linha do disjuntor mudaram');
  });

  test('linha sem curva: nem o que foi conferido, nem os motivos, nem a memória trazem a letra', () => {
    const semCurva = linha('ComPacT NSXm E');
    semCurva.correntes[0].energia = null;
    const c = dados(caso({}, { disjuntores: [semCurva] })).c;
    expect(c.disjuntor).toEqual({ in: 16, curva: null, tensao: 380 });
    const tudo = [c.interrupcao, c.disparo!, c.cabo!].flatMap((v) => [v.texto, ...v.passos.map((x) => `${x.titulo} ${x.referencia ?? ''}`)]).join(' ');
    expect(tudo).toContain('disjuntor de 16 A, para');
    expect(tudo).not.toMatch(/curva/i);
    // Trocar a letra, que não entra, não derruba a conferência.
    const outra = dados(caso({ curva: 'B' }, { disjuntores: [semCurva], ...particular({ conferido: { referencia: 'x', ...c.aConferir! } }) })).c;
    expect(outra.cabo!.classe).toBe('atende');
  });

  test('num não atende que pede mais casas, a linha diz quantas, em kA', () => {
    const c16 = (meu: DisjuntorParticular) => dados(caso({}, { disjuntores: [linha('Easy9 6 kA')], particulares: { c: meu } })).c;
    expect(c16({ disparo: 325.2 }).casas).toEqual({ minima: 4 });
    const max = c16({}).noInicio.maxima!;
    expect(c16({ capacidade: { ka: (max - 1) / 1000, tensao: 380 } }).casas).toEqual({ maxima: 3 });
    expect(c16({})).not.toHaveProperty('casas');
  });

  test('campo por terminar na linha: diz a linha, a faixa, o ponto e o rótulo do editor', () => {
    const p = caso({ secao: 4 }, { disjuntores: [{ ...TUDO, id: 'l' }] });
    const dito = (campo: string) => calcularComRascunhos(p, { curto: { [`disjuntores.l.${campo}`]: 'x' } }).pendencias.map((x) => x.mensagem).join(' ');
    for (const [campo, rotulo] of [
      ['capacidades.0.ate', 'tensão 1, Até (V)'], ['capacidades.0.ka', 'tensão 1, Capacidade (kA)'], ['correntes.0.de', 'faixa 1, In de (A)'],
      ['correntes.0.ate', 'faixa 1, In até (A)'], ['correntes.0.disparo', 'faixa 1, Disparo (A)'], ['correntes.0.energia.desde', 'faixa 1, Vale a partir de (kA)'],
      ['correntes.0.energia.tensao', 'faixa 1, I²t até (V)'], ['correntes.0.energia.pontos.0.ik', 'faixa 1, ponto 1, Ik (kA)'],
      ['correntes.0.energia.pontos.0.i2t', 'faixa 1, ponto 1, I²t (A²s)'],
    ]) expect(dito(campo)).toContain(`Curto-circuito: linha “Folgada”, ${rotulo}: “x” não é um número claro.`);
  });
});
