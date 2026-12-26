// Linhas de disjuntores para acrescentar ao projeto, dos catálogos da Schneider. A tela carrega este arquivo sob demanda.
import type { FaixaDeCorrente, LinhaDeDisjuntor, PontoDeEnergia } from './projeto';

type Pronta = Omit<LinhaDeDisjuntor, 'id'>;

const EASY9 = 'Schneider, catálogo Easy9, p. 8 a 10'; // não traz o I²t
const easy9 = (nome: string, de: number, ate: number, curvas: Pronta['curvas'], ate230: number, ate400: number): Pronta => ({
  nome, fonte: EASY9, curvas, capacidades: [{ ate: 230, ka: ate230 }, { ate: 400, ka: ate400 }], correntes: [{ de, ate, disparo: null, energia: null }],
});

// ComPacT, disparador TM-D. Icu, p. A-2, A-6 e A-8; disparo, p. B-5 e B-7; I²t, p. H-42 e H-44.
const COMPACT = 'Schneider, catálogo ComPacT NSX e NSXm 2026, p. A-2, A-6, A-8, B-5, B-7, H-42 e H-44';

const IK = [3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 36, 50]; // kA
// Em 10³ A²s, lido das curvas e arredondado para cima com 3% de folga; null: a curva não vale ali.
const _ = null;
const ENERGIA = {
  nsxm16: [43, 69, 92, 110, 110, 120, 120, 130, 140, 140, 150, _],
  nsxm25: [61, 96, 130, 140, 150, 160, 180, 210, 220, 230, 250, _],
  nsxm32: [71, 110, 140, 160, 170, 180, 210, 240, 260, 280, 300, _],
  nsxm40a63: [83, 120, 150, 170, 190, 200, 230, 270, 300, 320, 360, _],
  nsxm80a160: [110, 140, 160, 190, 210, 230, 270, 360, 410, 430, 450, _],
  nsx16: [180, 250, 270, 280, 280, 280, 280, 290, 290, 290, 300, 300],
  nsx25: [180, 250, 300, 340, 350, 350, 360, 380, 390, 400, 410, 410],
  nsx32: [180, 250, 300, 340, 380, 400, 410, 420, 430, 440, 460, 460],
  nsx40a100: [180, 250, 300, 340, 380, 410, 460, 550, 600, 620, 640, 650],
  nsx125a250: [_, _, 380, 440, 480, 520, 580, 640, 670, 690, 710, 730],
  nsx400: [_, _, _, 750, 1100, 1300, 1700, 2100, 2100, 2100, 2100, 2100],
  nsx630: [_, _, _, _, _, _, 2000, 2900, 3000, 3100, 3100, 3200],
} satisfies Record<string, (number | null)[]>;

function energia(qual: keyof typeof ENERGIA, tensao: number): FaixaDeCorrente['energia'] {
  const pontos = ENERGIA[qual].flatMap((mil, i): PontoDeEnergia[] => (mil === null ? [] : [{ ik: IK[i], i2t: mil * 1000 }]));
  return { desde: pontos[0].ik, pontos, tensao, fonte: COMPACT };
}
// Cada In do catálogo é uma faixa: os do meio não existem. Disparo em A, já com os 20% de tolerância.
const faixa = (corrente: number, disparo: number, qual: keyof typeof ENERGIA, tensao: number): FaixaDeCorrente =>
  ({ de: corrente, ate: corrente, disparo, energia: energia(qual, tensao) });

const NSXM = ([
  [16, 600, 'nsxm16'], [25, 720, 'nsxm25'], [32, 720, 'nsxm32'], [40, 720, 'nsxm40a63'], [50, 720, 'nsxm40a63'], [63, 960, 'nsxm40a63'],
  [80, 1200, 'nsxm80a160'], [100, 1500, 'nsxm80a160'], [125, 1500, 'nsxm80a160'], [160, 1500, 'nsxm80a160'],
] as const).map(([corrente, disparo, qual]) => faixa(corrente, disparo, qual, 440));
// De 200 A em diante o disparo se ajusta de 5 a 10 × In: vale o máximo, com a tolerância, 12 × In.
const NSX = ([
  [16, 228, 'nsx16'], [25, 360, 'nsx25'], [32, 480, 'nsx32'], [40, 600, 'nsx40a100'], [50, 600, 'nsx40a100'], [63, 600, 'nsx40a100'],
  [80, 768, 'nsx40a100'], [100, 960, 'nsx40a100'], [125, 1500, 'nsx125a250'], [160, 1500, 'nsx125a250'], [200, 2400, 'nsx125a250'], [250, 3000, 'nsx125a250'],
] as const).map(([corrente, disparo, qual]) => faixa(corrente, disparo, qual, 415));
const NSX_GRANDE = ([[400, 4800, 'nsx400'], [630, 7560, 'nsx630']] as const).map(([corrente, disparo, qual]) => faixa(corrente, disparo, qual, 415));

const compact = (nome: string, correntes: FaixaDeCorrente[], ate240: number, ate415: number, ate440: number): Pronta => ({
  nome: `ComPacT ${nome}`, fonte: COMPACT, curvas: null, correntes,
  capacidades: [{ ate: 240, ka: ate240 }, { ate: 415, ka: ate415 }, { ate: 440, ka: ate440 }],
});

export const LINHAS_PRONTAS: Pronta[] = [
  easy9('Easy9 3 kA', 6, 63, ['B', 'C'], 5, 3),
  easy9('Easy9 6 kA', 6, 63, ['C'], 10, 6),
  easy9('Easy9 70 a 125 A', 70, 125, ['C'], 4.5, 4.5),
  compact('NSXm E', NSXM, 25, 16, 10),
  compact('NSXm B', NSXM, 50, 25, 20),
  compact('NSXm F', NSXM, 85, 36, 35),
  compact('NSX B, 16 a 250 A', NSX, 40, 25, 20),
  compact('NSX F, 16 a 250 A', NSX, 85, 36, 35),
  compact('NSX N, 16 a 250 A', NSX, 90, 50, 50),
  compact('NSX F, 400 e 630 A', NSX_GRANDE, 40, 36, 30),
  compact('NSX N, 400 e 630 A', NSX_GRANDE, 85, 50, 42),
];
