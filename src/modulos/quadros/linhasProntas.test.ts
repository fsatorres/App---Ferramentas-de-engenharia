// As linhas prontas, valor a valor contra as tabelas transcritas dos catálogos, na forma em que estão no projeto da etapa.
import { LINHAS_PRONTAS } from './linhasProntas';

const linhas = (texto: string) => texto.trim().split('\n').map((l) => l.split('|').slice(1, -1).map((x) => x.trim()));
const numeros = (celulas: string[]) => celulas.map((x) => (x === '–' ? null : Number(x)));
const de = (nome: string) => LINHAS_PRONTAS.find((x) => x.nome === nome)!;

const DISPARO = linhas(`
| In | 16 | 25 | 32 | 40 | 50 | 63 | 80 | 100 | 125 | 160 |
| NSXm | 600 | 720 | 720 | 720 | 720 | 960 | 1200 | 1500 | 1500 | 1500 |
| NSX | 228 | 360 | 480 | 600 | 600 | 600 | 768 | 960 | 1500 | 1500 |`);
const IK = [3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 36, 50];
const ENERGIA = Object.fromEntries(linhas(`
| NSXm 16 | 43 | 69 | 92 | 110 | 110 | 120 | 120 | 130 | 140 | 140 | 150 | – |
| NSXm 25 | 61 | 96 | 130 | 140 | 150 | 160 | 180 | 210 | 220 | 230 | 250 | – |
| NSXm 32 | 71 | 110 | 140 | 160 | 170 | 180 | 210 | 240 | 260 | 280 | 300 | – |
| NSXm 40 a 63 | 83 | 120 | 150 | 170 | 190 | 200 | 230 | 270 | 300 | 320 | 360 | – |
| NSXm 80 a 160 | 110 | 140 | 160 | 190 | 210 | 230 | 270 | 360 | 410 | 430 | 450 | – |
| NSX 16 | 180 | 250 | 270 | 280 | 280 | 280 | 280 | 290 | 290 | 290 | 300 | 300 |
| NSX 25 | 180 | 250 | 300 | 340 | 350 | 350 | 360 | 380 | 390 | 400 | 410 | 410 |
| NSX 32 | 180 | 250 | 300 | 340 | 380 | 400 | 410 | 420 | 430 | 440 | 460 | 460 |
| NSX 40 a 100 | 180 | 250 | 300 | 340 | 380 | 410 | 460 | 550 | 600 | 620 | 640 | 650 |
| NSX 125 a 250 | – | – | 380 | 440 | 480 | 520 | 580 | 640 | 670 | 690 | 710 | 730 |
| NSX 400 | – | – | – | 750 | 1100 | 1300 | 1700 | 2100 | 2100 | 2100 | 2100 | 2100 |
| NSX 630 | – | – | – | – | – | – | 2000 | 2900 | 3000 | 3100 | 3100 | 3200 |`).map(([nome, ...x]) => [nome, numeros(x)]));

const linhaDaEnergia = (serie: 'NSXm' | 'NSX', corrente: number) => {
  const nomes = serie === 'NSXm' ? ['16', '25', '32', '40 a 63', '80 a 160'] : ['16', '25', '32', '40 a 100', '125 a 250', '400', '630'];
  return `${serie} ${nomes.find((n) => { const [a, b = a] = n.split(' a ').map(Number); return corrente >= a && corrente <= b; })}`;
};

test('são onze, e nenhuma se repete', () => {
  expect(LINHAS_PRONTAS).toHaveLength(11);
  expect(new Set(LINHAS_PRONTAS.map((x) => x.nome)).size).toBe(11);
  expect(LINHAS_PRONTAS.every((x) => x.fonte.startsWith('Schneider, catálogo '))).toBe(true);
});

test.each([
  ['Easy9 3 kA', 6, 63, ['B', 'C'], 5, 3], ['Easy9 6 kA', 6, 63, ['C'], 10, 6], ['Easy9 70 a 125 A', 70, 125, ['C'], 4.5, 4.5],
] as const)('%s', (nome, a, b, curvas, ate230, ate400) => {
  expect(de(nome)).toMatchObject({
    curvas, capacidades: [{ ate: 230, ka: ate230 }, { ate: 400, ka: ate400 }], correntes: [{ de: a, ate: b, disparo: null, energia: null }],
  });
});

const [INS, NSXM, NSX] = DISPARO.map(([, ...x]) => numeros(x) as number[]);
const pares = (valores: number[]) => INS.map((x, i) => [x, valores[i]]);
const DO_NSX = [...pares(NSX), [200, 2400], [250, 3000]];
const GRANDES = [[400, 4800], [630, 7560]];

test.each<[string, 'NSXm' | 'NSX', number[][], number[]]>([
  ['ComPacT NSXm E', 'NSXm', pares(NSXM), [25, 16, 10]], ['ComPacT NSXm B', 'NSXm', pares(NSXM), [50, 25, 20]], ['ComPacT NSXm F', 'NSXm', pares(NSXM), [85, 36, 35]],
  ['ComPacT NSX B, 16 a 250 A', 'NSX', DO_NSX, [40, 25, 20]], ['ComPacT NSX F, 16 a 250 A', 'NSX', DO_NSX, [85, 36, 35]], ['ComPacT NSX N, 16 a 250 A', 'NSX', DO_NSX, [90, 50, 50]],
  ['ComPacT NSX F, 400 e 630 A', 'NSX', GRANDES, [40, 36, 30]], ['ComPacT NSX N, 400 e 630 A', 'NSX', GRANDES, [85, 50, 42]],
])('%s', (nome, serie, disparos, icu) => {
  const linha = de(nome);
  expect(linha.curvas).toBeNull();
  expect(linha.capacidades).toEqual([240, 415, 440].map((ate, i) => ({ ate, ka: icu[i] })));
  expect(linha.correntes.map((x) => [x.de, x.disparo])).toEqual(disparos);
  for (const { de: a, ate, energia } of linha.correntes) {
    expect(ate).toBe(a);
    const esperados = ENERGIA[linhaDaEnergia(serie, a)].flatMap((x, i) => (x === null ? [] : [{ ik: IK[i], i2t: x * 1000 }]));
    expect(energia).toEqual({ desde: esperados[0].ik, pontos: esperados, tensao: serie === 'NSXm' ? 440 : 415, fonte: linha.fonte });
  }
});
