import { numeroDoPasso } from '../../nucleo/numeros';
import { cabo, comInstalacao, entrada, familia, instalacao } from '../../testes/dados';
import type { Cabo } from '../../nucleo/tipos';
import type { Instalacao } from '../ampacidade/calculo';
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
  expect(nao.comparacao).toBe('Corrente de projeto de 19,76 A maior que a capacidade Iz: não atende.');
  expect(nao.referencia).toMatch(/^ABNT NBR 5410:2004: Tabela 33/);
  const sim = passo(comInstalacao({ cabo: familia[4] }));
  expect(sim.comparacao).toBe('Corrente de projeto de 19,76 A menor ou igual à capacidade Iz: atende.');
  // O arredondamento não esconde de que lado cada número está.
  const porPouco = passo(comInstalacao({ carga: { tipo: 'corrente', a: 10.8004 } }));
  expect(porPouco.comparacao).toContain('de 10,8004 A maior');
  expect(numeroDoPasso(porPouco)).toBe('10,8000');
});

// O que o passo imprime: a corrente, a capacidade e a relação afirmada entre as duas.
function par(e: Entrada) {
  const r = resultado(e);
  const passo = r.passos.find((p) => p.titulo === 'Capacidade de condução corrigida')!;
  const [, corrente] = /^Corrente de projeto de ([\d.,]+) A/.exec(passo.comparacao!)!;
  const lido = (t: string) => Number(t.replaceAll('.', '').replace(',', '.'));
  return {
    corrente, iz: numeroDoPasso(passo), atende: r.ampacidade!.atende,
    diferenca: lido(corrente) - lido(numeroDoPasso(passo)),
  };
}
const casas = (t: string) => t.split(',')[1]?.length ?? 0;

test('corrente e Iz que arredondam para o mesmo número ganham casas até se distinguirem', () => {
  const e = comInstalacao({
    cabo: familia[0], carga: { tipo: 'corrente', a: 11.3805 }, instalacao: instalacao({ circuitos: 4 }),
  });
  expect(par(e)).toMatchObject({ corrente: '11,381', iz: '11,375', atende: false });
});

test('perto do limite, o par impresso nunca contradiz o veredito', () => {
  const desvios = [0, 1e-12, 5e-10, 2e-9, 1e-7, 1e-5, 4e-4, 1e-3, 4.9e-3, 5e-3, 5.5e-3, 0.01, 0.0123];
  for (const secao of [0, 1, 2, 3, 4, 5]) {
    for (const circuitos of [1, 2, 3, 4, 5, 6, 9, 12, 16, 20]) {
      const base = comInstalacao({ cabo: familia[secao], instalacao: instalacao({ circuitos }) });
      const iz = resultado(base).ampacidade!.iz;
      for (const desvio of desvios.flatMap((d) => [d, -d])) {
        const p = par({ ...base, carga: { tipo: 'corrente', a: iz + desvio } });
        const onde = `Iz ${iz}, desvio ${desvio}: ${p.corrente} / ${p.iz}`;
        expect(casas(p.corrente), onde).toBe(casas(p.iz));
        if (Math.abs(desvio) <= iz * 1e-9) expect([p.atende, p.diferenca], onde).toEqual([true, 0]);
        else expect([p.atende, Math.sign(p.diferenca)], onde).toEqual([desvio < 0, Math.sign(desvio)]);
      }
    }
  }
});

test.each<[string, Partial<Entrada>, string, RegExp]>([
  ['trifásico com 2 carregados', { sistema: 'tri', carga: { tipo: 'corrente', a: 23 } },
    'instalacao.condutoresCarregados', /trifásico/],
  ['classe 90 em cabo de PVC', { carga: { tipo: 'corrente', a: 30 }, instalacao: instalacao({ classe: 90 }) },
    'instalacao.classe', /PVC.*70 °C/],
])('escolha do lado inseguro é recusada: %s', (_, dados, campo, mensagem) => {
  expect(erros(comInstalacao(dados))).toEqual([{ campo, mensagem: expect.stringMatching(mensagem) }]);
  // A seção mínima só pela queda não muda, e nenhuma seção passa pela ampacidade recusada.
  expect(menorSecao(comInstalacao(dados), familia)).not.toBeNull();
  expect(secaoMinima(comInstalacao(dados), familia))
    .toMatchObject({ cabo: null, porAmpacidade: null, criterio: 'ampacidade' });
});

test('escolhas do lado seguro são aceitas', () => {
  const ok = (dados: Partial<Entrada>) => expect(calcular(comInstalacao(dados)).ok).toBe(true);
  ok({ cabo: cabo({ ...familia[1], isolacao: 'HEPR' }), instalacao: instalacao({ classe: 70 }) });
  ok({ cabo: cabo({ ...familia[1], isolacao: 'outra' }), instalacao: instalacao({ classe: 90 }) });
  ok({ instalacao: instalacao({ condutoresCarregados: 3 }) });
  ok({ instalacao: instalacao({ condutoresCarregados: 4 }) });
  ok({ sistema: 'tri', instalacao: instalacao({ condutoresCarregados: 4 }) });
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

  test('as duas seções existem e nenhuma atende aos dois: ambos, sem cabo', () => {
    const catalogo = [...familia, cabo({ id: 'f-25', secao: 25, r: 0.87 })].map((c) => ({ ...c, x: 0.15 }));
    const e = comInstalacao({
      cabo: catalogo[1], natureza: 'capacitiva', fp: 0.1, carga: { tipo: 'corrente', a: 50 }, comprimento: 400,
      limitePct: 1, instalacao: instalacao({ circuitos: 4 }),
    });
    expect(resumo(e, catalogo)).toEqual([null, 16, 25, 'ambos']);
  });

  test('a seção encontrada é maior que as duas: ambos', () => {
    const catalogo = [...familia, cabo({ id: 'f-25', secao: 25, r: 0.87 }), cabo({ id: 'f-35', secao: 35, r: 1.4 })]
      .map((c) => ({ ...c, x: 0.15 }));
    const e = comInstalacao({
      cabo: catalogo[1], natureza: 'capacitiva', fp: 0.1, carga: { tipo: 'corrente', a: 50 }, comprimento: 400,
      limitePct: 1, instalacao: instalacao({ circuitos: 4 }),
    });
    expect(resumo(e, catalogo)).toEqual([35, 16, 25, 'ambos']);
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
    // A seção encontrada (16) não é a de nenhum dos dois critérios isolados.
    expect(resumo(comInstalacao({ comprimento: 120 }), catalogo)).toEqual([16, 12, 10, 'ambos']);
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

describe('menos circuitos agrupados que condutores por fase', () => {
  const paralelos = (dados: Partial<Instalacao> = {}, condutoresPorFase = 2) => comInstalacao({
    sistema: 'tri', tensao: 380, carga: { tipo: 'corrente', a: 250 }, condutoresPorFase,
    cabo: cabo({ secao: 50, r: 0.4 }), instalacao: instalacao({ condutoresCarregados: 3, circuitos: 1, ...dados }),
  });

  test('sem conferir não há resultado; conferido, calcula com o número informado', () => {
    expect(erros(paralelos())).toEqual([
      { campo: 'instalacao.circuitos', mensagem: expect.stringMatching(/1 circuito para 2 condutores por fase.*Conferi/) },
    ]);
    expect(resultado(paralelos({ paralelosConferidos: true })).ampacidade).toMatchObject({ atende: true, iz: expect.closeTo(268, 9) });
    expect(resultado(paralelos({ circuitos: 2 })).ampacidade).toMatchObject({ atende: false, iz: expect.closeTo(214.4, 9) });
  });

  test('o método que não admite paralelos mantém só a sua recusa', () => {
    expect(erros(paralelos({ metodo: '18', disposicao: 'horizontal' })).map((x) => x.campo)).toEqual(['condutoresPorFase']);
  });
});

test('seção mínima: igual à busca direta no catálogo, em qualquer entrada', () => {
  let semente = 11;
  const sorteio = (n: number) => { semente = (semente * 48271) % 2147483647; return semente % n; };
  const secoes = [1.5, 2.5, 4, 6, 10, 12, 16, 25, 35];
  const sorteado = (i: number) => cabo({
    id: `c${i}`, origem: ['X', ' x ', 'Y', ''][sorteio(4)], isolacao: ['PVC', 'HEPR'][sorteio(2)],
    secao: secoes[sorteio(secoes.length)], r: 0.5 + sorteio(40) / 4, x: 0.08 + sorteio(3) / 100,
  });
  // A regra escrita sem índice nem memória.
  const familiaDe = (c: Cabo) => [c.origem, c.material, c.isolacao, c.arranjo].map((t) => t.trim().toLowerCase()).join('|');
  const direta = (e: Entrada, catalogo: Cabo[]) => {
    if (!e.cabo.origem.trim()) return undefined;
    const outro = (c: Cabo) => (c.id === e.cabo.id ? 0 : 1);
    const emOrdem = catalogo.filter((c) => familiaDe(c) === familiaDe(e.cabo))
      .sort((a, b) => a.secao - b.secao || outro(a) - outro(b) || b.r - a.r || b.x - a.x || (a.id < b.id ? -1 : 1));
    if (!emOrdem.length) return undefined;
    const primeiro = (teste: (c: Cabo) => boolean) => emOrdem.find(teste) ?? null;
    const r = (c: Cabo) => { const s = calcular({ ...e, cabo: c }); return s.ok ? s.resultado : null; };
    const porQueda = primeiro((c) => {
      const s = calcular({ ...e, cabo: c, instalacao: undefined });
      return s.ok && s.resultado.atendeQueda;
    });
    return e.instalacao
      ? { cabo: primeiro((c) => r(c)?.atende === true), porQueda, porAmpacidade: primeiro((c) => r(c)?.ampacidade?.atende === true) }
      : { cabo: porQueda, porQueda, porAmpacidade: null };
  };
  let comFamilia = 0;
  for (let rodada = 0; rodada < 8; rodada++) {
    const catalogo = Array.from({ length: 60 }, (_, i) => sorteado(i));
    for (let i = 0; i < 15; i++) {
      const e = comInstalacao({
        cabo: sorteio(3) ? catalogo[sorteio(60)] : sorteado(sorteio(60)), comprimento: 1 + sorteio(300),
        carga: { tipo: 'corrente', a: 1 + sorteio(90) }, natureza: sorteio(3) ? 'indutiva' : 'capacitiva', fp: sorteio(2) ? 0.92 : 0.2,
        instalacao: sorteio(4) ? instalacao({ circuitos: 1 + sorteio(9) }) : undefined,
      });
      const esperada = direta(e, catalogo);
      const { criterio, ...achada } = secaoMinima(e, catalogo) ?? { criterio: undefined };
      expect(criterio ? achada : undefined).toEqual(esperada);
      expect(menorSecaoDaFamilia(e, catalogo)).toEqual(esperada?.porQueda);
      if (esperada) comFamilia++;
    }
  }
  expect(comFamilia).toBeGreaterThan(60);
});

test('a tela e o rascunho, com a mesma entrada e o mesmo catálogo, dividem uma só busca', () => {
  const e = comInstalacao({ comprimento: 33 });
  const catalogo = [...familia];
  const achada = secaoMinima(e, catalogo);
  expect(secaoMinima(structuredClone(e), catalogo)).toBe(achada);
  expect(secaoMinima({ ...e, comprimento: 34 }, catalogo)).not.toBe(achada);
  expect(secaoMinima(e, [...familia])).not.toBe(achada);
});
