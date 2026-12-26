// O que cada circuito pede em cada nível da árvore de quadros, e o que o transformador acrescenta no caminho.
import { computado, formatar, paraCampo } from '../../nucleo/numeros';
import type { Erro, Passo } from '../../nucleo/tipos';
import { TOLERANCIA, type SomaDasCargas } from '../queda-tensao/calculo';
import { potenciaDaCarga } from './demanda';
import { tensoesDaEntrada, tensoesDoQuadro, type Circuito, type Fase, type Projeto, type Quadro, type Transformador } from './projeto';
import type { Carga } from './tiposDeCarga';
import {
  comPerdas, correnteNominal, correntesPorLinha, emQualquerGrupo, erroDasTensoes, errosDaPlaca, ESPELHO, naSequenciaInversa, parcelasNoPrimario, perdas,
  piorQueda, resistenciaEReatancia, type Elemento, type Parcela, type Placa, type PorFase, type Queda, type Tensoes,
} from './transformador';

const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
export const ativas = (cargas: Carga[]) => cargas.filter((c) => !c.reserva);

// ---- Correntes dos circuitos ----

// A corrente em cada uma das fases ligadas.
export function correnteDe(t: Tensoes, kva: number, numeroDeFases: number): number {
  const tensao = numeroDeFases === 1 ? t.fase : t.linha * (numeroDeFases === 3 ? Math.sqrt(3) : 1);
  return (kva * 1000) / tensao;
}

// Supõe cargas aceitas por calcularDemanda. Sem fatores, é o Ib do circuito. NaN: sem a tensão do quadro.
export function correnteDoCircuito(p: Projeto, c: Circuito, fatores?: Record<string, number>): number {
  const tensoes = tensoesDoQuadro(p, c.quadroId);
  return tensoes ? correnteDe(tensoes, soma(ativas(c.cargas).map((carga) => potenciaDaCarga(carga).kva * (fatores ? fatores[carga.id] : 1))), c.fases.length)
    : NaN;
}

// O circuito como os trechos acima o veem, na tensão do quadro dele. Com opções quando uma ligação só não basta:
// - duas fases com neutro: entre as fases ou metade em cada fase; nenhuma das duas dá sempre a maior queda;
// - cargas de FP diferentes: a soma dos kVA, que dá a corrente, ou a soma com os ângulos, que dá a queda.
export function parcelaDoCircuito(p: Projeto, c: Circuito, fatores?: Record<string, number>, vezes = 1): Parcela {
  const corrente = correnteDoCircuito(p, c, fatores) * vezes;
  if (!(corrente > 0)) return { corrente, fases: c.fases, atraso: 0 };
  const potencias = ativas(c.cargas).map((x) => ({ ...potenciaDaCarga(x), f: fatores ? fatores[x.id] : 1 }));
  const kva = soma(potencias.map((x) => x.kva * x.f));
  const kw = soma(potencias.map((x) => x.kw * x.f));
  const kvar = soma(potencias.map((x) => Math.sqrt(Math.max(0, x.kva ** 2 - x.kw ** 2)) * x.f));
  const vetorial = Math.hypot(kw, kvar);
  const formas = [{ corrente, atraso: Math.acos(Math.min(1, kw / kva)) }];
  if (vetorial < kva * (1 - TOLERANCIA)) formas.push({ corrente: corrente * (vetorial / kva), atraso: Math.atan2(kvar, kw) });
  const opcoes = formas.flatMap((x): Elemento[][] => {
    const entreFases = [{ ...x, fases: c.fases }];
    if (c.fases.length !== 2 || !c.comNeutro) return [entreFases];
    const { linha, fase } = tensoesDoQuadro(p, c.quadroId)!;
    return [entreFases, c.fases.map((f) => ({ ...x, corrente: x.corrente * (linha / 2 / fase), fases: [f] }))];
  });
  return opcoes.length === 1 && opcoes[0].length === 1 ? opcoes[0][0] : { opcoes };
}

// Os circuitos do quadro e de todos os que estão abaixo dele, vistos do barramento dele: os que ficam depois de um
// transformador entram já passados para o primário. `ordem` traz os pais antes. Supõe as tensões e as ligações conferidas.
export function parcelasDoQuadro(p: Projeto, ordem: Quadro[], quadroId: string, parcelaDe: (c: Circuito) => Parcela): Parcela[] {
  const mesmaTensao = new Set([quadroId]);
  const trafos: Quadro[] = [];
  for (const q of ordem) {
    if (q.paiId === null || !mesmaTensao.has(q.paiId)) continue;
    if (q.trafo) trafos.push(q);
    else mesmaTensao.add(q.id);
  }
  return [
    ...p.circuitos.filter((c) => mesmaTensao.has(c.quadroId)).map(parcelaDe),
    ...trafos.flatMap((q) => {
      const { ligacao } = q.trafo!;
      const noPrimario = parcelasNoPrimario(parcelasDoQuadro(p, ordem, q.id, parcelaDe), ligacao, tensoesDaEntrada(p, q.id)!, tensoesDoQuadro(p, q.id)!);
      return ligacao === 'triangulo-estrela' ? emQualquerGrupo(noPrimario) : noPrimario;
    }),
  ];
}

// ---- Perdas ----

export type Potencia = { kw: number; kvar: number };
export const SEM_PERDAS: Potencia = { kw: 0, kvar: 0 };
export const somarPerdas = (lista: Potencia[]): Potencia => ({ kw: soma(lista.map((x) => x.kw)), kvar: soma(lista.map((x) => x.kvar)) });

const kvaTrifasico = (corrente: number, t: Tensoes) => (Math.sqrt(3) * t.linha * corrente) / 1000;

// Uma carga trifásica equilibrada.
export const perdasComoCarga = ({ kw, kvar }: Potencia, t: Tensoes): Elemento[] => (kw > 0 || kvar > 0
  ? [{ corrente: correnteDe(t, Math.hypot(kw, kvar), 3), fases: ['A', 'B', 'C'], atraso: Math.atan2(kvar, kw) }] : []);

function kvaDas(parcelas: Parcela[], t: Tensoes): number {
  return soma(parcelas.map((x) => {
    if ('opcoes' in x) return x.opcoes.length ? kvaDas(x.opcoes[0], t) : 0;
    const n = x.fases.length;
    return (x.corrente * (n === 1 ? t.fase : t.linha * (n === 3 ? Math.sqrt(3) : 1))) / 1000;
  }));
}
export const fpComPerdas = (parcelas: Parcela[], fp: number, p: Potencia, t: Tensoes) =>
  (p.kw > 0 || p.kvar > 0 ? comPerdas(kvaDas(parcelas, t), fp, p).fp : fp);

// Os atrasos com que as cargas chegam a cada linha, em relação à tensão de fase dela.
function atrasosPorLinha(parcelas: Parcela[], saida: Record<Fase, number[]> = { A: [], B: [], C: [] }): Record<Fase, number[]> {
  for (const x of parcelas) {
    if ('opcoes' in x) x.opcoes.forEach((o) => atrasosPorLinha(o, saida));
    else if (x.corrente > 0) {
      // Entre duas fases, a primeira do par AB, BC ou CA recebe a corrente 30° adiantada, e a outra, atrasada.
      const primeira = x.fases.length === 2 && (['AB', 'BC', 'CA'].includes(x.fases.join('')) ? x.fases[0] : x.fases[1]);
      for (const f of x.fases) saida[f].push(x.atraso + (primeira ? (f === primeira ? -1 : 1) * (Math.PI / 6) : 0));
    }
  }
  return saida;
}

// As linhas do primário com as perdas do próprio transformador, uma a uma: `comPerdas` recebe a potência que as três
// teriam com a corrente desta, e o ângulo da carga mais próximo do das perdas. Dá o valor exato com carga equilibrada e
// nunca fica abaixo do real. Com a potência total e um fator só, ficaria, se as linhas têm FPs diferentes, e a linha
// sem carga não teria nem as perdas em vazio.
export function linhasComPerdas(parcelas: Parcela[], pior: boolean, p: Potencia, t: Tensoes): PorFase {
  const linhas = correntesPorLinha(parcelas, pior);
  const [das] = perdasComoCarga(p, t);
  if (!das) return linhas;
  const atrasos = atrasosPorLinha(parcelas);
  const comElas = (f: Fase) => {
    if (!(linhas[f] > 0)) return das.corrente;
    const perto = atrasos[f].reduce((a, b) => (Math.abs(b - das.atraso) < Math.abs(a - das.atraso) ? b : a));
    return linhas[f] * comPerdas(kvaTrifasico(linhas[f], t), Math.cos(perto), p).fator;
  };
  return { A: comElas('A'), B: comElas('B'), C: comElas('C') };
}

// ---- O que pode estar ligado ao mesmo tempo ----

// Um conjunto de cargas, sem as perdas dos transformadores.
export type Ligado = {
  nome: string; // "com a demanda"
  parcelas: Parcela[];
  daTabela: Parcela[]; // o mesmo, sem fatores alterados
  fp: number;
  chave: string; // de um circuito sozinho: os de mesma chave só diferem na corrente
};
export const maiorCorrente = (linhas: PorFase) => Math.max(...Object.values(linhas));

const noPrimarioDo = (q: Quadro, primario: Tensoes, secundario: Tensoes) => (x: Ligado): Ligado => {
  const passar = (parcelas: Parcela[]) => parcelasNoPrimario(parcelas, q.trafo!.ligacao, primario, secundario);
  const parcelas = passar(x.parcelas);
  return { ...x, parcelas, daTabela: x.daTabela === x.parcelas ? parcelas : passar(x.daTabela), chave: `${x.chave}>${q.id}` };
};

export function somaDasCargas(
  ligados: Ligado[], perdasAbaixo: Potencia, t: Tensoes, { semNeutro, trianguloAbaixo }: { semNeutro: boolean; trianguloAbaixo: boolean },
): SomaDasCargas {
  // A sequência das fases não se conhece, e com cargas entre fases a queda muda com ela: contam as duas.
  const casos = ligados.flatMap(({ nome, parcelas }) => {
    const todas = [...parcelas, ...perdasComoCarga(perdasAbaixo, t)];
    return [{ nome, inversa: false, queda: piorQueda(todas) }, { nome, inversa: true, queda: piorQueda(naSequenciaInversa(todas)) }];
  });
  return {
    pior: (z, neutro) => {
      const quedas = casos.map(({ nome, inversa, queda }) => ({ nome, inversa, ...queda(z, { trianguloAbaixo, neutro }) }));
      const { nome, inversa, ativa, reativa, fases, neutro: comNeutro } = quedas.reduce((a, b) => (b.v > a.v * (1 + TOLERANCIA) ? b : a));
      const faseNeutro = comNeutro && !semNeutro;
      const escala = faseNeutro ? 1 : Math.sqrt(3);
      return {
        nome, ativa: ativa * escala, reativa: reativa * escala, faseNeutro, sequencia: inversa ? 'A-C-B' : 'A-B-C',
        fases: fases.map((f) => (inversa ? ESPELHO[f] : f)).sort().join('-'),
      };
    },
    ...(semNeutro && { semNeutro: true as const }),
  };
}

// ---- Transformador ----

export function errosDoTrafo({ tipo, ligacao, tensaoLinha, tensaoFase, potencia, impedancia, perdasVazio, perdasTotais }: Transformador): Erro[] {
  const erros: Erro[] = [];
  if (tipo !== 'isolador' && tipo !== 'auto') erros.push({ campo: 'tipo', mensagem: 'Escolha o tipo do transformador: isolador ou autotransformador.' });
  if (ligacao !== 'triangulo-estrela' && ligacao !== 'estrela-estrela') {
    erros.push({ campo: 'ligacao', mensagem: 'Escolha a ligação do transformador: triângulo-estrela ou estrela-estrela.' });
  } else if (tipo === 'auto' && ligacao !== 'estrela-estrela') {
    erros.push({ campo: 'ligacao', mensagem: 'O autotransformador é ligado em estrela: corrija a ligação.' });
  }
  const dasTensoes = erroDasTensoes({ linha: tensaoLinha, fase: tensaoFase });
  if (dasTensoes) erros.push({ campo: 'tensaoLinha', mensagem: `Secundário do transformador: ${dasTensoes[0].toLowerCase()}${dasTensoes.slice(1)}` });
  return [...erros, ...errosDaPlaca({ potencia, impedancia, perdasVazio, perdasTotais })];
}

// A tela e o relatório separam por este começo a sobrecarga, que reprova, do dado que falta.
export const SOBRECARGA = 'Transformador sobrecarregado: ';

export type NoTrafo = {
  carregamento: number;
  nominal: { primario: number; secundario: number };
  perdas: Potencia;
  queda: Queda; // em %
  passos: Passo[];
  casos: Ligado[]; // no primário
  ib: number; // do primário, com as perdas
  ibDaTabela: number;
};

// `ib`: a do secundário, com a reserva e o piso. `casos`: tudo o que pode estar ligado abaixo, com a demanda primeiro.
export function passarPeloTrafo(
  q: Quadro, { primario, secundario }: { primario: Tensoes; secundario: Tensoes }, ib: number, casos: Ligado[], perdasAbaixo: Potencia, trianguloAbaixo: boolean,
): NoTrafo {
  const placa = q.trafo as Placa;
  const nominal = { primario: correnteNominal(placa.potencia, primario), secundario: correnteNominal(placa.potencia, secundario) };
  const { carregamento, kw, kvar } = perdas(placa, ib, secundario);
  const { r, x } = resistenciaEReatancia(placa);
  const z = { r: r / nominal.secundario, x: x / nominal.secundario };
  const abaixo = perdasComoCarga(perdasAbaixo, secundario);
  const quedas = casos.map(({ nome, parcelas }) => ({ nome, ...piorQueda([...parcelas, ...abaixo])(z, { trianguloAbaixo }) }));
  const queda = quedas.reduce((a, b) => (b.v > a.v * (1 + TOLERANCIA) ? b : a));

  const acima = casos.map(noPrimarioDo(q, primario, secundario));
  const debaixo = perdasComoCarga(perdasAbaixo, primario);
  const maior = (quais: (x: Ligado) => Parcela[]) =>
    Math.max(...acima.map((caso) => maiorCorrente(linhasComPerdas([...quais(caso), ...debaixo], true, { kw, kvar }, primario))));

  const [S, I, In] = [placa.potencia, ib, nominal.secundario].map(computado);
  const [P0, Pt, Zp, Rp, Xp] = [placa.perdasVazio, placa.perdasTotais, placa.impedancia, r, x].map(computado);
  const passos: Passo[] = [
    ...([['secundário', secundario, nominal.secundario], ['primário', primario, nominal.primario]] as const).map(([lado, t, valor]): Passo => ({
      titulo: `Corrente nominal do ${lado}`, formula: 'In = S · 1000 / (√3 · V)', substituicao: `In = ${S} · 1000 / (√3 · ${computado(t.linha)})`, valor, unidade: 'A',
    })),
    {
      titulo: 'Carregamento', formula: 'c = I / In · 100', substituicao: `c = ${I} / ${In} · 100`, valor: carregamento * 100, unidade: '%', limite: 100,
      referencia: 'I: a da fase mais carregada do secundário, com a reserva para crescimento',
    },
    { titulo: 'Resistência', formula: 'R% = (Pt - Pv) / (10 · S)', substituicao: `R% = (${Pt} - ${P0}) / (10 · ${S})`, valor: r, unidade: '%' },
    { titulo: 'Reatância', formula: 'X% = √(Z% · Z% - R% · R%)', substituicao: `X% = √(${Zp} · ${Zp} - ${Rp} · ${Rp})`, valor: x, unidade: '%' },
    {
      titulo: 'Perdas ativas', formula: 'P = (Pv + (Pt - Pv) · (I / In) · (I / In)) / 1000',
      substituicao: `P = (${P0} + (${Pt} - ${P0}) · (${I} / ${In}) · (${I} / ${In})) / 1000`, valor: kw, unidade: 'kW',
    },
    {
      titulo: 'Perdas reativas', formula: 'Q = X% / 100 · S · (I / In) · (I / In)',
      substituicao: `Q = ${Xp} / 100 · ${S} · (${I} / ${In}) · (${I} / ${In})`, valor: kvar, unidade: 'kvar',
    },
    {
      titulo: 'Queda interna', formula: 'ΔV% = (R% · Ia + X% · Ir) / In',
      substituicao: `ΔV% = (${Rp} · ${computado(queda.ativa)} + ${Xp} · ${computado(queda.reativa)}) / ${In}`, valor: queda.v, unidade: '%',
      referencia: `Soma carga a carga, com o ângulo de cada uma, na tensão mais prejudicada, ${queda.nome}; Ia e Ir: partes ativa e reativa, em relação à tensão de fase`,
    },
  ];
  return {
    carregamento, nominal, perdas: { kw, kvar }, queda, passos, casos: acima, ib: maior((x) => x.parcelas), ibDaTabela: maior((x) => x.daTabela),
  };
}

// Do equipamento, sempre os mesmos; `disjuntor`: o do trecho 2, se já se conhece.
export function avisosDoTrafo({ tipo }: Transformador, nominalDoSecundario: number, disjuntor: number | undefined): string[] {
  return [
    ...(disjuntor !== undefined && nominalDoSecundario > 0 && disjuntor > nominalDoSecundario * (1 + TOLERANCIA)
      ? [`O disjuntor de ${paraCampo(disjuntor)} A depois do transformador é maior que a corrente nominal do secundário, de `
        + `${formatar(nominalDoSecundario, 2)} A: ele não protege o transformador contra sobrecarga.`] : []),
    'Energização: a corrente ao ligar o transformador pode desligar o disjuntor do primário, que não foi verificado para isso. '
      + 'Pode ser preciso curva D ou outro ajuste.',
    tipo === 'auto' ? 'Autotransformador: não isola os dois lados, e o neutro é comum.'
      : 'Isolador: defina em projeto o aterramento do neutro do secundário.',
    'A corrente de magnetização não entra na conta: não está entre os dados da placa pedidos.',
  ];
}
