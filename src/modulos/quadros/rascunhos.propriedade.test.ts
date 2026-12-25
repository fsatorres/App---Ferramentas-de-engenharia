// Quem assina o resultado conta com isto: o que aparece como ATENDE não muda, seja qual for o fim do campo por terminar.
import { carga, circuito, corfio, projeto, quadro } from '../../testes/quadros';
import { calcularProjeto, type ResultadoProjeto } from './calculo';
import { cabosEmUso, type Projeto, type Trecho } from './projeto';
import { calcularComRascunhos, ESPECIFICO } from './rascunhos';
import type { Ajuste, Carga, TipoCarga } from './tiposDeCarga';

// Gerador com semente (mulberry32): os mesmos projetos em toda execução.
function sorteio(semente: number) {
  let s = semente;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TIPOS: TipoCarga[] = ['iluminacao', 'agua', 'ar-unitario', 'motor-mono', 'solda-arco', 'especifico', 'especifico'];

function sortearProjeto(semente: number): Projeto {
  const r = sorteio(semente);
  const um = <T,>(lista: T[]): T => lista[Math.floor(r() * lista.length)];
  const trecho = (): Partial<Trecho> => {
    const eletroduto = r() < 0.5 ? um(['E1', 'e 1', 'E2']) : '';
    return {
      comprimento: um([2, 10, 30, 70]), condutoresPorFase: um([1, 1, 1, 2]), eletroduto, circuitosInformados: eletroduto ? null : 3,
      secao: r() < 0.25 ? um([4, 10, 35]) : null, disjuntor: r() < 0.1 ? um([25, 63]) : null,
    };
  };
  const quadros = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, i) => quadro(`Q${i}`, {
    paiId: i && r() < 0.7 ? `Q${Math.floor(r() * i)}` : null, reservaPct: um([0, 0, 20]), alimentador: trecho(),
    ...(r() < 0.15 && { ajuste: { fator: 0.7, motivo: 'm', daTabela: null } }),
    ...(r() < 0.3 && { ajustes: { d2: { fator: 0.4, motivo: 'm', daTabela: null } } }),
  }));
  const circuitos = Array.from({ length: 2 + Math.floor(r() * 4) }, (_, i) => circuito(`c${i}`, um(quadros).id, um(['A', 'B', 'AB', 'ABC']), [
    carga({
      id: `k${i}`, tipo: um(TIPOS), quantidade: 3, potencia: um([100, 800, 2500]), fp: um([1, 0.8]), reserva: r() < 0.1, rendimento: 0.9,
    }),
  ], { trecho: trecho() }));
  const trechos = [...quadros.map((q) => q.alimentador), ...circuitos.map((c) => c.trecho)];
  return projeto({
    quadros, circuitos, cabos: cabosEmUso(trechos, corfio), desprezarLeves: r() < 0.4, origem: um(['entrega-bt', 'trafo-ou-gerador']),
    ajustes: r() < 0.2 ? { d1: { fator: 0.6, motivo: 'm', daTabela: null } } : {},
  });
}

// Um campo e formas de o terminar: cada uma altera a cópia do projeto que recebe.
type Campo = { alvo: string; campo: string; fins: ((p: Projeto) => void)[] };
const fatores = (gravar: (p: Projeto, a: Ajuste | undefined) => void) =>
  [undefined, 0, 0.5, 1].map((fator) => (p: Projeto) => gravar(p, fator === undefined ? undefined : { fator, motivo: 'm', daTabela: null }));

function camposDe(p: Projeto): Campo[] {
  const cargaDe = (x: Projeto, id: string) => x.circuitos.flatMap((c) => c.cargas).find((c) => c.id === id)!;
  const doTrecho = (alvo: string, trechoDe: (x: Projeto) => Trecho): Campo[] => [
    ...([
      ['comprimento', [3, 40, 150]], ['condutoresPorFase', [1, 2, 4]], ['tempCondutor', [40, 55, 70]],
      ...(trechoDe(p).eletroduto ? [] : [['circuitosInformados', [4, 6, 9]] as const]),
    ] as const).map(([campo, valores]) => ({ alvo, campo, fins: valores.map((v) => (x: Projeto) => void (trechoDe(x)[campo] = v)) })),
    { alvo, campo: 'temperatura', fins: [25, 40, 50].map((v) => (x) => void (trechoDe(x).instalacao.temperatura = v)) },
  ];
  const calculado = calcularProjeto(p);
  const parcelas = calculado.demanda!.parcelas.map((x) => x.id);
  return [
    ...p.quadros.flatMap(({ id }, i): Campo[] => [
      ...doTrecho(id, (x) => x.quadros[i].alimentador),
      { alvo: id, campo: 'reservaPct', fins: [0, 30, 150].map((v) => (x) => void (x.quadros[i].reservaPct = v)) },
      { alvo: id, campo: 'fator', fins: fatores((x, a) => { x.quadros[i].ajuste = a; }) },
      ...(p.quadros[i].ajuste ? [] : calculado.quadros[id].demanda!.parcelas.filter((x) => !x.id.startsWith(ESPECIFICO)).map((x): Campo => ({
        alvo: id, campo: `fator:${x.id}`, fins: fatores((fim, a) => { fim.quadros[i].ajustes = { ...fim.quadros[i].ajustes, [x.id]: a }; }),
      }))),
    ]),
    ...p.circuitos.flatMap(({ id, cargas: [x] }, i): Campo[] => [
      ...doTrecho(id, (x) => x.circuitos[i].trecho),
      ...([['quantidade', [3, 6, 12]], ['potencia', [50, 3000, 15000]], ['fp', [0.5, 0.9, 1]],
        ...(x.tipo === 'motor-mono' ? [['rendimento', [0.5, 0.95, 1]] as const] : [])] as const).map(([campo, valores]) => ({
        alvo: x.id, campo, fins: valores.map((v) => (fim: Projeto) => void ((cargaDe(fim, x.id) as Carga)[campo] = v)),
      })),
    ]),
    ...parcelas.map((id): Campo => ({
      alvo: 'projeto', campo: `fator:${id}`, fins: fatores((x, a) => {
        if (id.startsWith(ESPECIFICO)) cargaDe(x, id.slice(ESPECIFICO.length)).ajuste = a;
        else x.ajustes = { ...x.ajustes, [id]: a };
      }),
    })),
    { alvo: 'projeto', campo: 'quedaInicialPct', fins: [0, 1, 3].map((v) => (x) => void (x.quedaInicialPct = v)) },
    { alvo: 'projeto', campo: 'tensaoLinha', fins: [218, 220, 221].map((v) => (x) => void (x.tensaoLinha = v)) },
    { alvo: 'projeto', campo: 'disjuntores', fins: [[500], [16, 32, 63, 250], [10, 100]].map((v) => (x) => void (x.disjuntores = v)) },
  ];
}

const trechos = (r: ResultadoProjeto) => Object.entries({ ...r.quadros, ...r.circuitos });
const resumo = (r: ResultadoProjeto, id: string) => {
  const { ib, dimensionado: d } = r.quadros[id] ?? r.circuitos[id];
  return { ib, secao: d?.secao, in: d?.in, atende: d?.atende };
};

test('o que atende com um campo por terminar atende igual com qualquer fim dele', () => {
  const falhas: unknown[] = [];
  let conferidos = 0;
  for (let semente = 1; semente <= 9; semente++) {
    const p = sortearProjeto(semente);
    for (const { alvo, campo, fins } of camposDe(p)) {
      const r = calcularComRascunhos(p, { [alvo]: { [campo]: '1,' } });
      const atendem = trechos(r).filter(([, t]) => t.dimensionado?.atende).map(([id]) => id);
      if (!atendem.length) continue;
      for (const [i, terminar] of fins.entries()) {
        const terminado = structuredClone(p);
        terminar(terminado);
        const fim = calcularProjeto(terminado);
        for (const id of atendem) {
          conferidos++;
          const [antes, depois] = [resumo(r, id), resumo(fim, id)];
          if (JSON.stringify(antes) !== JSON.stringify(depois)) falhas.push({ semente, alvo, campo, fim: i, id, antes, depois });
        }
      }
    }
  }
  expect(falhas.slice(0, 5)).toEqual([]);
  expect(conferidos).toBeGreaterThan(300); // o teste não passa por ter tudo à espera
}, 20000); // folga para a máquina ocupada: sozinho, leva 2 a 3 s

// O mesmo com um dado obrigatório em falta no projeto gravado, sem campo por terminar.
function faltasDe(p: Projeto): { nome: string; tirar: (x: Projeto) => void; fins: ((x: Projeto) => void)[] }[] {
  const doTrecho = (id: string, trechoDe: (x: Projeto) => Trecho) => [
    { nome: `${id} comprimento`, tirar: (x: Projeto) => void (trechoDe(x).comprimento = null),
      fins: [3, 40, 150].map((v) => (x: Projeto) => void (trechoDe(x).comprimento = v)) },
    { nome: `${id} condutores`, tirar: (x: Projeto) => void (trechoDe(x).condutoresPorFase = NaN),
      fins: [1, 2, 4].map((v) => (x: Projeto) => void (trechoDe(x).condutoresPorFase = v)) },
    { nome: `${id} temperatura`, tirar: (x: Projeto) => void (trechoDe(x).instalacao.temperatura = NaN),
      fins: [25, 40, 50].map((v) => (x: Projeto) => void (trechoDe(x).instalacao.temperatura = v)) },
    { nome: `${id} cabo`, tirar: (x: Projeto) => void (trechoDe(x).origemCabo = ''),
      fins: [1, 4, 35].map((secao) => (x: Projeto) => void (trechoDe(x).secao = secao === 1 ? null : secao)) },
  ];
  return [
    ...p.quadros.flatMap(({ id }, i) => [
      ...doTrecho(id, (x) => x.quadros[i].alimentador),
      { nome: `${id} reserva`, tirar: (x: Projeto) => void (x.quadros[i].reservaPct = NaN),
        fins: [0, 30, 150].map((v) => (x: Projeto) => void (x.quadros[i].reservaPct = v)) },
    ]),
    ...p.circuitos.flatMap(({ id, cargas: [k] }, i) => [
      ...doTrecho(id, (x) => x.circuitos[i].trecho),
      { nome: `${id} potência`, tirar: (x: Projeto) => void (x.circuitos[i].cargas[0].potencia = 0),
        fins: [50, 3000, 15000].map((v) => (x: Projeto) => void (x.circuitos[i].cargas[0].potencia = v)) },
      { nome: `${id} carga`, tirar: (x: Projeto) => void (x.circuitos[i].cargas = []),
        fins: [50, 3000, 15000].map((v) => (x: Projeto) => void (x.circuitos[i].cargas = [{ ...k, potencia: v }])) },
      { nome: `${id} fases`, tirar: (x: Projeto) => void (x.circuitos[i].fases = []),
        fins: (['A', 'B', 'ABC'] as const).map((v) => (x: Projeto) => void Object.assign(x.circuitos[i], { fases: [...v], comNeutro: true })) },
      ...(k.tipo === 'motor-mono' ? [{ nome: `${id} rendimento`, tirar: (x: Projeto) => void (x.circuitos[i].cargas[0].rendimento = null),
        fins: [0.3, 0.9, 1].map((v) => (x: Projeto) => void (x.circuitos[i].cargas[0].rendimento = v)) }] : []),
    ]),
  ];
}

test('o que atende com um dado em falta atende igual com qualquer valor dele', () => {
  const falhas: unknown[] = [];
  let conferidos = 0;
  let esperam = 0;
  for (let semente = 1; semente <= 40; semente++) {
    const p = sortearProjeto(semente);
    for (const { nome, tirar, fins } of faltasDe(p)) {
      const incompleto = structuredClone(p);
      tirar(incompleto);
      const r = calcularProjeto(incompleto);
      esperam += trechos(r).filter(([, t]) => t.pendencias.some((m) => m.startsWith('Espera '))).length;
      const [id] = nome.split(' ');
      if (!(r.quadros[id] ?? r.circuitos[id]).pendencias.length) continue; // só com reservas: o dado não é obrigatório
      const atendem = trechos(r).filter(([, t]) => t.dimensionado?.atende && !t.pendencias.length).map(([outro]) => outro);
      if (!atendem.length) continue;
      for (const [i, preencher] of fins.entries()) {
        const completo = structuredClone(p);
        preencher(completo);
        const fim = calcularProjeto(completo);
        for (const outro of atendem) {
          conferidos++;
          const [antes, depois] = [resumo(r, outro), resumo(fim, outro)];
          if (JSON.stringify(antes) !== JSON.stringify(depois)) falhas.push({ semente, nome, fim: i, outro, antes, depois });
        }
      }
    }
  }
  expect(falhas.slice(0, 5)).toEqual([]);
  expect(conferidos).toBeGreaterThan(300);
  expect(esperam).toBeGreaterThan(100);
}, 30000);
