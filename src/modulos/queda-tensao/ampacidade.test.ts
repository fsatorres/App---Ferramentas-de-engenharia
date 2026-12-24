import { numeroDoPasso } from '../../nucleo/numeros';
import { cabo, comInstalacao, entrada, familia, instalacao } from '../../testes/dados';
import { calcular, menorSecao, menorSecaoDaFamilia, secaoMinima, type Entrada } from './calculo';

function resultado(e: Entrada) {
  const s = calcular(e);
  if (!s.ok) throw new Error(JSON.stringify(s.erros));
  return s.resultado;
}
const erros = (e: Entrada) => {
  const s = calcular(e);
  return s.ok ? [] : s.erros;
};
const titulos = (e: Entrada) => resultado(e).passos.map((p) => p.titulo);

test('sem instalação, não há ampacidade e a situação é a da queda', () => {
  const r = resultado(entrada());
  expect(r.ampacidade).toBeUndefined();
  expect(r.atendeQueda).toBe(true);
  expect(r.atende).toBe(true);
  expect(resultado(entrada({ limitePct: 0.1 }))).toMatchObject({ atende: false, atendeQueda: false });
});

test('15 circuitos: a queda atende, a ampacidade não, e a situação geral é NÃO ATENDE', () => {
  const r = resultado(comInstalacao());
  expect(r.corrente).toBeCloseTo(19.7628, 4);
  expect(r.ampacidade!.iz).toBeCloseTo(10.8, 10);
  expect(r.ampacidade!.atende).toBe(false);
  expect(r.atendeQueda).toBe(true);
  expect(r.atende).toBe(false);
});

test('ampacidade atende e queda não: a situação geral é NÃO ATENDE', () => {
  const r = resultado(comInstalacao({ cabo: familia[4], comprimento: 500 }));
  expect(r.ampacidade!.atende).toBe(true);
  expect(r).toMatchObject({ atende: false, atendeQueda: false });
});

test('corrente igual a Iz atende; um pouco acima, não', () => {
  const com = (a: number) => resultado(comInstalacao({ carga: { tipo: 'corrente', a } })).ampacidade!;
  expect(com(24 * 0.45).atende).toBe(true);
  expect(com(10.8).atende).toBe(true);
  expect(com(10.8001).atende).toBe(false);
});

test('os passos da ampacidade vêm depois da corrente de projeto e antes da resistência', () => {
  const t = titulos(comInstalacao());
  expect(t.slice(0, 4)).toEqual([
    'Corrente de projeto', 'Fator de agrupamento', 'Capacidade de condução corrigida', 'Resistência corrigida',
  ]);
  const emCorrente = titulos(comInstalacao({ carga: { tipo: 'corrente', a: 10 } }));
  expect(emCorrente.slice(0, 3)).toEqual([
    'Fator de agrupamento', 'Capacidade de condução corrigida', 'Resistência corrigida',
  ]);
  const r = resultado(comInstalacao());
  expect(r.ampacidade!.passos).toEqual(r.passos.slice(1, 3));
});

test('o passo de Iz mostra a comparação com a corrente', () => {
  const passo = (e: Entrada) => resultado(e).passos.find((p) => p.titulo === 'Capacidade de condução corrigida')!;
  const nao = passo(comInstalacao());
  expect(nao.limite).toBeCloseTo(19.7628, 4);
  expect(nao.referencia).toMatch(/^Corrente de projeto de 19,76 A maior que a capacidade Iz: não atende\. ABNT/);
  const sim = passo(comInstalacao({ cabo: familia[4] }));
  expect(sim.referencia).toMatch(/^Corrente de projeto de 19,76 A menor ou igual à capacidade Iz: atende\. ABNT/);
  // O arredondamento não esconde de que lado cada número está.
  const porPouco = passo(comInstalacao({ carga: { tipo: 'corrente', a: 10.8004 } }));
  expect(porPouco.referencia).toContain('de 10,8004 A maior');
  expect(numeroDoPasso(porPouco)).toBe('10,80');
});

test('os erros da instalação têm o campo instalacao.<nome>; os da entrada não ganham prefixo', () => {
  const campos = (e: Entrada) => erros(e).map((x) => x.campo);
  expect(campos(comInstalacao({ instalacao: instalacao({ metodo: '999' }) }))).toEqual(['instalacao.metodo']);
  expect(campos(comInstalacao({ instalacao: instalacao({ circuitos: 0 }) }))).toEqual(['instalacao.circuitos']);
  const isoladores = instalacao({ metodo: '18', disposicao: 'horizontal', circuitos: 1 });
  expect(campos(comInstalacao({ instalacao: isoladores, condutoresPorFase: 2 }))).toEqual(['condutoresPorFase']);
  // O mesmo problema não é apontado duas vezes.
  expect(campos(comInstalacao({ condutoresPorFase: 1.5 }))).toEqual(['condutoresPorFase']);
  expect(campos(comInstalacao({ cabo: cabo({ secao: NaN }) }))).toEqual(['secao']);
});

test('seção sem linha na tabela de ampacidade é erro da instalação, com a seção na mensagem', () => {
  expect(erros(comInstalacao({ cabo: cabo({ secao: 2 }) }))).toEqual([
    { campo: 'instalacao.secao', mensagem: 'A Tabela 36 não traz a seção de 2 mm² em cobre.' },
  ]);
});

test('o comprimento máximo continua só pela queda', () => {
  expect(resultado(comInstalacao()).comprimentoMax)
    .toBe(resultado(comInstalacao({ instalacao: undefined })).comprimentoMax);
});

describe('secaoMinima', () => {
  const resumo = (e: Entrada, catalogo = familia) => {
    const s = secaoMinima(e, catalogo)!;
    return [s.cabo?.secao ?? null, s.porQueda?.secao ?? null, s.porAmpacidade?.secao ?? null, s.criterio];
  };

  test('comprimento curto: a ampacidade decide; longo: a queda; no meio: os dois', () => {
    expect(resumo(comInstalacao({ comprimento: 10 }))).toEqual([10, 1.5, 10, 'ampacidade']);
    expect(resumo(comInstalacao({ comprimento: 150 }))).toEqual([16, 16, 10, 'queda']);
    expect(resumo(comInstalacao({ comprimento: 90 }))).toEqual([10, 10, 10, 'ambos']);
  });

  test('sem instalação, só a queda', () => {
    expect(resumo(comInstalacao({ instalacao: undefined, comprimento: 150 }))).toEqual([16, 16, null, 'queda']);
  });

  test('nenhuma seção atende: sem cabo, com o critério que falha', () => {
    expect(resumo(comInstalacao({ comprimento: 5000 }))).toEqual([null, null, 10, 'queda']);
    const muita = { carga: { tipo: 'corrente' as const, a: 200 } };
    expect(resumo(comInstalacao({ ...muita, comprimento: 0.1 }))).toEqual([null, 1.5, null, 'ampacidade']);
    expect(resumo(comInstalacao({ ...muita, comprimento: 5000 }))).toEqual([null, null, null, 'ampacidade']);
    expect(resumo(comInstalacao({ instalacao: undefined, comprimento: 5000 }))).toEqual([null, null, null, 'queda']);
  });

  test('seção sem linha na tabela não atende pela ampacidade, mas conta na queda', () => {
    const semLinha = cabo({ id: 'f-12', secao: 12, r: 1.8, x: 0.1 });
    const catalogo = [...familia, semLinha];
    expect(resumo(comInstalacao({ comprimento: 120 }), catalogo)).toEqual([16, 12, 10, 'queda']);
    expect(menorSecao(comInstalacao({ comprimento: 120 }), catalogo)!.secao).toBe(12);
  });

  test('menorSecao continua só pela queda', () => {
    expect(menorSecaoDaFamilia(comInstalacao(), familia)!.secao).toBe(1.5);
  });

  test('família fora do catálogo: undefined', () => {
    expect(secaoMinima(comInstalacao({ cabo: cabo({ origem: 'Outra' }) }), familia)).toBeUndefined();
    expect(secaoMinima(comInstalacao({ cabo: cabo({ origem: ' ' }) }), familia)).toBeUndefined();
  });

  test('cabos da mesma família e seção: o resultado não depende da ordem do catálogo', () => {
    const pior = cabo({ id: 'z-pior', secao: 10, r: 2.5, x: 0.1 });
    const e = comInstalacao({ comprimento: 50 });
    expect(secaoMinima(e, [...familia, pior])).toEqual(secaoMinima(e, [pior, ...familia].reverse()));
    expect(menorSecao(e, [...familia, pior])).toEqual(menorSecao(e, [pior, ...familia].reverse()));
    // O cabo do próprio cenário, quando atende, é o indicado.
    expect(secaoMinima({ ...e, cabo: familia[4] }, [pior, ...familia])!.cabo).toEqual(familia[4]);
    expect(secaoMinima({ ...e, cabo: pior }, [pior, ...familia])!.cabo).toEqual(pior);
  });
});
