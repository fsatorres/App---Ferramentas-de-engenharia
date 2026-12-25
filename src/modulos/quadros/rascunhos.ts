// Texto por terminar nos campos numéricos. O projeto guarda o último valor válido; aqui o resultado nunca se apoia
// nele: o campo entra no cálculo como o que falta, e o alvo ganha uma pendência que diz o texto.
import { calcularProjeto, type ResultadoProjeto } from './calculo';
import type { Projeto, Trecho } from './projeto';
import type { Ajuste, Carga } from './tiposDeCarga';

export type Rascunhos = Record<string, Record<string, string>>; // alvoId → campo → texto
export const DO_PROJETO = 'projeto'; // alvo dos dados gerais e dos fatores das parcelas
export const ESPECIFICO = 'especifico-'; // o id da parcela de uma carga específica é este mais o da carga

const NOMES: Record<string, string> = {
  tensaoLinha: 'Tensão de linha', tensaoFase: 'Tensão de fase', quedaInicialPct: 'Queda inicial', disjuntores: 'Disjuntores',
  reservaPct: 'Reserva para crescimento', comprimento: 'Comprimento', condutoresPorFase: 'Condutores por fase',
  tempCondutor: 'Temperatura do condutor', circuitosInformados: 'Circuitos agrupados', temperatura: 'Temperatura da instalação',
  resistividadeSolo: 'Resistividade do solo', quantidade: 'Quantidade', potencia: 'Potência', fp: 'Fator de potência',
};

// Um fator alterado usa dois campos, `fator` e `motivo`; o da parcela leva o id dela depois de dois-pontos.
const doAjuste = (campo: string) => /^(?:fator|motivo)(?::(.+))?$/.exec(campo);
const AJUSTE_INVALIDO: Ajuste = { fator: NaN, motivo: 'por terminar', daTabela: null };

const trecho = (t: Trecho, campos: string[]): Trecho => campos.reduce<Trecho>((novo, campo) => {
  if (campo === 'comprimento' || campo === 'circuitosInformados') return { ...novo, [campo]: null };
  if (campo === 'condutoresPorFase' || campo === 'tempCondutor') return { ...novo, [campo]: NaN };
  if (campo === 'temperatura' || campo === 'resistividadeSolo') return { ...novo, instalacao: { ...novo.instalacao, [campo]: NaN } };
  return novo;
}, t);

// O projeto como o cálculo o deve ver.
function substituir(p: Projeto, r: Rascunhos): Projeto {
  const campos = (id: string) => (Object.hasOwn(r, id) ? Object.keys(r[id]) : []);
  const doProjeto = campos(DO_PROJETO);
  const parcelas = doProjeto.flatMap((campo) => doAjuste(campo)?.[1] ?? []);
  const carga = (c: Carga): Carga => {
    const novo = campos(c.id).reduce((x, campo) => ({ ...x, [campo]: NaN }), c);
    return parcelas.includes(ESPECIFICO + c.id) ? { ...novo, ajuste: AJUSTE_INVALIDO } : novo;
  };
  return {
    ...p,
    ...Object.fromEntries(doProjeto.filter((c) => ['tensaoLinha', 'tensaoFase', 'quedaInicialPct'].includes(c)).map((c) => [c, NaN])),
    ...(doProjeto.includes('disjuntores') && { disjuntores: [] }),
    ajustes: { ...p.ajustes, ...Object.fromEntries(parcelas.filter((id) => !id.startsWith(ESPECIFICO)).map((id) => [id, AJUSTE_INVALIDO])) },
    quadros: p.quadros.map((q) => ({
      ...q, alimentador: trecho(q.alimentador, campos(q.id)),
      ...(campos(q.id).includes('reservaPct') && { reservaPct: NaN }),
      ...(campos(q.id).some(doAjuste) && { ajuste: AJUSTE_INVALIDO }),
    })),
    circuitos: p.circuitos.map((c) => ({ ...c, trecho: trecho(c.trecho, campos(c.id)), cargas: c.cargas.map(carga) })),
    aDistribuir: p.aDistribuir.map(carga),
  };
}

// O que o cálculo diz do valor que o rascunho tirou. No alvo dele sai essa mensagem: fica só a do texto.
const DO_CALCULO: Record<string, RegExp> = {
  comprimento: /^Informe o comprimento/, circuitosInformados: /^Informe o eletroduto ou o número/,
  condutoresPorFase: /número inteiro de condutores por fase/, tempCondutor: /^Informe a temperatura do condutor/,
  temperatura: /^Informe a temperatura, /, resistividadeSolo: /^Informe a resistividade/, reservaPct: /^Informe a reserva/,
  tensaoLinha: /^Informe as tensões/, tensaoFase: /^Informe as tensões/, quedaInicialPct: /^Informe a queda inicial/,
  quantidade: /: informe uma quantidade inteira/, potencia: /: (informe uma potência|a potência total)/,
  fp: /: o fator de potência deve/, fator: /fator (alterado|do alimentador) deve/, motivo: /fator (alterado|do alimentador) deve/,
};

function mensagemDe(campo: string, texto: string): string {
  if (doAjuste(campo)) return 'Há um fator de demanda por terminar: informe o fator, de 0 a 1, e o motivo.';
  const dito = texto.trim() ? `“${texto}” não é um número claro` : 'em branco';
  return `${NOMES[campo] ?? campo}: ${dito}. O resultado espera a correção.`;
}

// `guardado`: o resultado do projeto como está gravado, para a tela ter onde o usuário terminar o que começou.
export type ResultadoNaTela = ResultadoProjeto & { guardado: ResultadoProjeto };

export function calcularComRascunhos(p: Projeto, rascunhos: Rascunhos): ResultadoNaTela {
  const guardado = calcularProjeto(p);
  let r = rascunhos;
  // O fator por terminar de uma parcela que deixou de existir não prende o projeto.
  if (Object.keys(r[DO_PROJETO] ?? {}).some(doAjuste)) {
    const { demanda } = guardado;
    if (demanda) {
      const existe = (campo: string) => {
        const id = doAjuste(campo)?.[1];
        return !id || demanda.parcelas.some((x) => x.id === id);
      };
      r = { ...r, [DO_PROJETO]: Object.fromEntries(Object.entries(r[DO_PROJETO]).filter(([campo]) => existe(campo))) };
    }
  }
  if (!Object.values(r).some((campos) => Object.keys(campos).length)) return { ...guardado, guardado };

  const saida = calcularProjeto(substituir(p, r));
  const circuitoDaCarga = new Map(p.circuitos.flatMap((c) => c.cargas.map((x) => [x.id, c.id] as const)));
  const cargas = new Map([...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir].map((c) => [c.id, c]));
  for (const [alvo, campos] of Object.entries(r)) {
    const alvoId = circuitoDaCarga.get(alvo) ?? (Object.hasOwn(saida.quadros, alvo) || Object.hasOwn(saida.circuitos, alvo) ? alvo : null);
    const doTrecho = alvoId === null ? null : saida.quadros[alvoId] ?? saida.circuitos[alvoId];
    const carga = cargas.get(alvo);
    for (const campo of Object.keys(campos)) {
      const padrao = DO_CALCULO[campo.split(':')[0]];
      // A de uma carga começa com o nome dela.
      const repetida = (mensagem: string) => Boolean(padrao?.test(mensagem))
        && (!carga || mensagem.startsWith(`${carga.descricao || 'Carga'}: `));
      saida.pendencias = saida.pendencias.filter((x) => x.alvoId !== alvoId || !repetida(x.mensagem));
      if (doTrecho) doTrecho.pendencias = doTrecho.pendencias.filter((m) => !repetida(m));
    }
    for (const mensagem of new Set(Object.entries(campos).map(([campo, texto]) => mensagemDe(campo, texto)))) {
      saida.pendencias.push({ alvoId, mensagem });
      // Lista nova: trechos não calculados partilham a mesma.
      if (doTrecho) doTrecho.pendencias = [...doTrecho.pendencias, mensagem];
    }
  }
  return { ...saida, atende: saida.atende && saida.pendencias.length === 0, guardado };
}
