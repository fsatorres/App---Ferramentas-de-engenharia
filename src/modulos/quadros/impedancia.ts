// Impedâncias de sequência, da fonte até cada ponto, para o curto-circuito: números complexos, cabos, transformadores e fonte.
import type { Cabo } from '../../nucleo/tipos';
import { classeDaIsolacao } from '../ampacidade/calculo';
import { ALFA } from '../queda-tensao/calculo';
import type { LigacaoDaCarga } from './projeto';
import { resistenciaEReatancia, type Placa } from './transformador';

const RAIZ3 = Math.sqrt(3);

// Em Ω: w·e^(jθ) + r + jx. `w` é a parte da fonte informada só em kA, de ângulo desconhecido entre 0° e 90°.
export type Z = { w: number; r: number; x: number };
export const NADA: Z = { w: 0, r: 0, x: 0 };
export const somar = (...zs: Z[]): Z => zs.reduce((a, b) => ({ w: a.w + b.w, r: a.r + b.r, x: a.x + b.x }), NADA);
export const vezes = (k: number, { w, r, x }: Z): Z => ({ w: k * w, r: k * r, x: k * x });

export type Extremo = 'maxima' | 'minima';
export const FATOR_DE_TENSAO: Record<Extremo, number> = { maxima: 1.05, minima: 0.95 };

// Na máxima, o menor módulo possível; na mínima, o maior. Com r e x positivos, o menor está em θ = 0° ou em 90°.
export const modulo = ({ w, r, x }: Z, extremo: Extremo) =>
  (extremo === 'maxima' ? Math.min(Math.hypot(w + r, x), Math.hypot(r, w + x)) : w + Math.hypot(r, x));

// O que se vê da fonte num ponto. `u`: a tensão entre fases ou, depois de um transformador monofásico, entre os dois
// condutores, com `laco` a impedância de ida e volta. `z0` null: não há caminho conhecido pelo neutro.
export type Rede = { u: number; z1: Z; z0: Z | null } | { u: number; laco: Z };

// ---- Cabos ----

export type Temperatura = 'fria' | 'servico' | 'curto'; // 20 °C, de serviço e final de curto-circuito
// As linhas do catálogo da seção de fase e da de neutro (null: sem neutro). `servico` em °C.
export type Condutores = { fase: Cabo[]; neutro: Cabo[] | null; porFase: number; servico: number };

// NBR 5410, Tabela 30: a temperatura final e o k. LSHF/A vale como PVC. null: isolação que não está nela.
export function limitesDeCurto({ isolacao, material, secao }: Cabo): { temperatura: number; k: number } | null {
  const classe = classeDaIsolacao(isolacao);
  if (classe === null) return null;
  const [temperatura, cobre, aluminio] = classe === 90 ? [250, 143, 94] : secao > 300 ? [140, 103, 68] : [160, 115, 76];
  return { temperatura, k: material === 'cobre' ? cobre : aluminio };
}

export const naTemperatura = ({ r, tempRef, material }: Cabo, graus: number) =>
  r * ((1 + ALFA[material] * (graus - 20)) / (1 + ALFA[material] * (tempRef - 20)));

// Por km de um conjunto. Com mais de um cabo na seção, o resultado do dimensionamento não diz qual: vale a menor R e a menor X
// na máxima, e as maiores na mínima.
function porKm(cabos: Cabo[], extremo: Extremo, qual: Temperatura, servico: number): Z {
  const pior = extremo === 'maxima' ? Math.min : Math.max;
  const graus = (c: Cabo) => (qual === 'fria' ? 20 : qual === 'servico' ? servico : Math.max(servico, limitesDeCurto(c)?.temperatura ?? NaN));
  return { w: 0, r: pior(...cabos.map((c) => naTemperatura(c, graus(c)))), x: pior(...cabos.map((c) => c.x)) };
}

// Mais um trecho de cabo, em m. Sem neutro, o caminho fase-neutro acaba aqui.
export function estender(rede: Rede, c: Condutores, comprimento: number, extremo: Extremo, qual: Temperatura): Rede {
  const de = (cabos: Cabo[]) => vezes(comprimento / 1000 / c.porFase, porKm(cabos, extremo, qual, c.servico));
  const fase = de(c.fase);
  const neutro = c.neutro && de(c.neutro);
  if ('laco' in rede) return { u: rede.u, laco: somar(rede.laco, fase, neutro ?? fase) };
  return { u: rede.u, z1: somar(rede.z1, fase), z0: neutro && rede.z0 && somar(rede.z0, fase, vezes(3, neutro)) };
}

// ---- Fonte e transformadores ----

function daPlaca(placa: Placa, u: number): Z {
  const { r, x } = resistenciaEReatancia(placa); // %
  const base = u ** 2 / (placa.potencia * 1000) / 100;
  return { w: 0, r: r * base, x: x * base };
}

// Triângulo-estrela, com a média tensão de `mva`; null: rede infinita.
export function daMediaTensao(placa: Placa, mva: number | null, u: number): Rede {
  const z = daPlaca(placa, u);
  const x = mva === null ? 0 : (1.1 * u ** 2) / (mva * 1e6) / Math.hypot(1, 0.1); // R = 0,1 X
  return { u, z1: somar(z, { w: 0, r: 0.1 * x, x }), z0: z };
}

export function daCorrente(ka: number, u: number, extremo: Extremo): Rede {
  const z: Z = { w: (FATOR_DE_TENSAO[extremo] * u) / RAIZ3 / (ka * 1000), r: 0, x: 0 };
  return { u, z1: z, z0: z };
}

// `u`: a do secundário. `fases`: as do primário, que no monofásico dizem se ele está entre fase e neutro ou entre fases.
// null: um monofásico sem retorno conhecido.
export function passarPeloTrafo(rede: Rede, ligacao: LigacaoDaCarga, placa: Placa, u: number, fases: number): Rede | null {
  if ('laco' in rede) return null;
  const z = daPlaca(placa, u);
  if (ligacao === 'monofasico') {
    if (fases === 1 && !rede.z0) return null;
    const laco = fases === 1 ? vezes(1 / 3, somar(vezes(2, rede.z1), rede.z0!)) : vezes(2, rede.z1);
    return { u, laco: somar(vezes((u / (fases === 1 ? rede.u / RAIZ3 : rede.u)) ** 2, laco), z) };
  }
  const referida = (x: Z) => somar(vezes((u / rede.u) ** 2, x), z);
  return { u, z1: referida(rede.z1), z0: ligacao === 'triangulo-estrela' ? z : rede.z0 && referida(rede.z0) };
}

// ---- Correntes ----

export type TipoDeCurto = 'trifásica' | 'fase-fase' | 'fase-neutro';
// Ik = c · tensao / |z|, com a tensão já multiplicada pelo que a falta pede.
// `de`: o que é `z`, na memória.
export type Falta = { tipo: TipoDeCurto; tensao: number; z: Z; de: 'Z1' | '2 · Z1' | '2 · Z1 + Z0' | 'ida e volta' };
export type Condutor = { fases: number; neutro: boolean };

// As faltas que os condutores permitem. null: há neutro, mas o caminho dele até a fonte não é conhecido.
export function faltasDe(rede: Rede, { fases, neutro }: Condutor): Falta[] | null {
  if ('laco' in rede) return [{ tipo: neutro ? 'fase-neutro' : 'fase-fase', tensao: rede.u, z: rede.laco, de: 'ida e volta' }];
  const { u, z1, z0 } = rede;
  if (neutro && !z0) return null;
  return [
    ...(fases === 3 ? [{ tipo: 'trifásica', tensao: u / RAIZ3, z: z1, de: 'Z1' } as const] : []),
    ...(fases >= 2 ? [{ tipo: 'fase-fase', tensao: u, z: vezes(2, z1), de: '2 · Z1' } as const] : []),
    ...(neutro ? [{ tipo: 'fase-neutro', tensao: RAIZ3 * u, z: somar(vezes(2, z1), z0!), de: '2 · Z1 + Z0' } as const] : []),
  ];
}

export const correnteDaFalta = ({ tensao, z }: Falta, extremo: Extremo) => (FATOR_DE_TENSAO[extremo] * tensao) / modulo(z, extremo);

// Na máxima, a maior das faltas; na mínima, a menor. No empate, a primeira.
export function piorFalta(faltas: Falta[], extremo: Extremo): { falta: Falta; ik: number } {
  const passa = (a: number, b: number) => (extremo === 'maxima' ? a > b * (1 + 1e-9) : a < b * (1 - 1e-9));
  return faltas.map((falta) => ({ falta, ik: correnteDaFalta(falta, extremo) })).reduce((a, b) => (passa(b.ik, a.ik) ? b : a));
}

// O comprimento, em m, até o qual a mínima não fica abaixo de `corrente`: `noInicio` e `comUmMetro` são a mesma falta com 0 m e
// com 1 m de linha. null: nem no início ela chega lá.
export function comprimentoPara(corrente: number, noInicio: Falta, comUmMetro: Falta): number | null {
  const { w, r, x } = noInicio.z;
  const livre = (FATOR_DE_TENSAO.minima * noInicio.tensao) / corrente - w; // |B + L·d| ≤ livre
  if (!(livre >= Math.hypot(r, x))) return null;
  const [dr, dx] = [comUmMetro.z.r - r, comUmMetro.z.x - x];
  const [a, b] = [dr ** 2 + dx ** 2, r * dr + x * dx];
  return (Math.sqrt(b ** 2 + a * (livre ** 2 - r ** 2 - x ** 2)) - b) / a;
}
