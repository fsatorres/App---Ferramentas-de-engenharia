// Traços, textos e símbolos do unifilar em SVG, sem DOM. Medidas em mm; coordenadas absolutas, sem `transform`.
import { semIlegais } from '../../../nucleo/nomes';
import type { Condutores } from './folhas';

export const PRETO = '#111';
export const VERMELHO = '#b00020';
// A menor letra: com ela, a maiúscula da Arial tem 1,8 mm.
export const LETRA = 2.55;

export const ESQUERDA = 8; // margens da folha
export const DIREITA = 412;
// Espaço da observação e do cabo de uma saída, no desenho da folha. O que não couber vai inteiro para a tabela.
export const DA_OBSERVACAO = { largura: 34, linhas: 2 };
export const DO_CABO = 57;
const LETRAS_DO_NUMERO = 8;
export const SEM_NUMERO = 's/nº';

const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapar = (texto: string) => semIlegais(texto).replace(/[&<>"']/g, (c) => ENTIDADES[c]);
const mm = (v: number) => String(Math.round(v * 1000) / 1000);

// ---- Texto ----

// Largura das letras da Arial em relação ao tamanho, por grupos e por excesso. Vale o primeiro grupo; o que
// não está em nenhum conta como emoji.
const LARGURAS: [RegExp, number][] = [
  [/^[mwMW%@—…½¼¾Ææ]$/u, 1.03],
  [/^[\sijlI.,:;'|!/\\[\]íìîïÍÌÎÏ‘’]$/u, 0.3],
  [/^[tfr]$/u, 0.36],
  [/^[()\-"`ºª°¹²³{}*·“”]$/u, 0.46],
  [/^[a-zà-åç-öù-ÿ0-9_$#?+×÷±=<>~–§€]$/u, 0.59],
  [/^[A-ZÀ-ÅÇ-ÖØ-ÞøΔΩ&]$/u, 0.8],
];
const larguraDaLetra = (c: string) => LARGURAS.find(([quais]) => quais.test(c))?.[1] ?? 1.4;

export function larguraDoTexto(texto: string, tamanho: number, negrito = false): number {
  let largura = 0;
  for (const c of texto) largura += larguraDaLetra(c) + (negrito ? 0.05 : 0);
  return largura * tamanho;
}

// Quantas letras cabem, sem partir um par substituto.
function prefixo(letras: string[], largura: number, tamanho: number, negrito: boolean): number {
  let soma = 0;
  const passou = letras.findIndex((c) => (soma += larguraDoTexto(c, tamanho, negrito)) > largura);
  return passou < 0 ? letras.length : passou;
}

export function caber(texto: string, largura: number, tamanho = LETRA, negrito = false): string {
  if (larguraDoTexto(texto, tamanho, negrito) <= largura) return texto;
  const letras = [...texto];
  return `${letras.slice(0, prefixo(letras, largura - larguraDoTexto('…', tamanho, negrito), tamanho, negrito)).join('').trimEnd()}…`;
}

// Em linhas, nos espaços; a palavra maior que a linha é partida. O que passa da última sai com reticências.
export function quebrar(texto: string, largura: number, linhas: number, tamanho = LETRA, negrito = false): string[] {
  const partes: string[] = [];
  let resto = texto;
  while (resto && partes.length < linhas - 1) {
    const letras = [...resto];
    const cabem = prefixo(letras, largura, tamanho, negrito);
    if (cabem === letras.length) break;
    const inicio = letras.slice(0, cabem).join('');
    const espaco = letras[cabem] === ' ' ? inicio.length : inicio.lastIndexOf(' ');
    const corte = espaco > 0 ? espaco : inicio.length || letras[0].length;
    partes.push(resto.slice(0, corte));
    resto = resto.slice(espaco > 0 ? corte + 1 : corte);
  }
  return resto ? [...partes, caber(resto, largura, tamanho, negrito)] : partes;
}

// O número do circuito, com até 8 letras inteiro.
export function numeroCurto(numero: string): string {
  const letras = [...numero];
  return letras.length > LETRAS_DO_NUMERO ? `${letras.slice(0, LETRAS_DO_NUMERO - 1).join('')}…` : numero;
}
const DO_NUMERO = 11;
export const larguraDoNumero = (numero: string) => Math.max(DO_NUMERO, larguraDoTexto(numeroCurto(numero), LETRA, true) + 1);
// O que um número largo toma do cabo ao lado.
export const sobraDoNumero = (numero: string) => larguraDoNumero(numero) - DO_NUMERO;

export type Estilo = { ancora?: 'start' | 'middle' | 'end'; tamanho?: number; negrito?: boolean; cor?: string };
export const texto = (x: number, y: number, t: string, { ancora = 'start', tamanho = LETRA, negrito, cor = PRETO }: Estilo = {}) => (t
  ? `<text x="${mm(x)}" y="${mm(y)}" font-size="${tamanho}" fill="${cor}"${ancora === 'start' ? '' : ` text-anchor="${ancora}"`}`
    + `${negrito ? ' font-weight="bold"' : ''}>${escapar(t)}</text>` : '');

export const linhas = (x: number, y: number, partes: string[], entre: number, estilo: Estilo = {}) =>
  partes.map((t, i) => texto(x, y + i * entre, t, estilo)).join('');
export const alerta = { cor: VERMELHO, negrito: true };

// ---- Traços ----

export const linha = (x1: number, y1: number, x2: number, y2: number, espessura = 0.35, extra = '') =>
  `<line x1="${mm(x1)}" y1="${mm(y1)}" x2="${mm(x2)}" y2="${mm(y2)}" stroke="${PRETO}" stroke-width="${espessura}"${extra}/>`;
export const retangulo = (x: number, y: number, l: number, a: number, extra = '') =>
  `<rect x="${mm(x)}" y="${mm(y)}" width="${mm(l)}" height="${mm(a)}" fill="none" stroke="${PRETO}" stroke-width="0.35"${extra}/>`;
export const fundo = (x: number, y: number, l: number, a: number, cor: string) =>
  `<rect data-fundo="" x="${mm(x)}" y="${mm(y)}" width="${mm(l)}" height="${mm(a)}" fill="${cor}"/>`;
const ponto = (x: number, y: number, raio: number) => `<circle cx="${mm(x)}" cy="${mm(y)}" r="${raio}" fill="${PRETO}"/>`;
const triangulo = (...v: number[]) => `<path d="M${mm(v[0])} ${mm(v[1])}L${mm(v[2])} ${mm(v[3])}L${mm(v[4])} ${mm(v[5])}Z" fill="${PRETO}"/>`;
export const setaADireita = (x: number, y: number) => triangulo(x - 2.4, y - 0.9, x, y, x - 2.4, y + 0.9);
export const derivacao = (x: number, y: number) => ponto(x, y, 0.7);

// ---- Símbolos da IEC 60617 ----

const grupo = (simbolo: string, miolo: string) => `<g data-simbolo="${simbolo}">${miolo}</g>`;

// S00287, disjuntor: × no contato fixo e lâmina aberta. Ocupa de x a x + LARGURA_DO_DISJUNTOR sobre a linha.
export const LARGURA_DO_DISJUNTOR = 6;
export const disjuntor = (x: number, y: number) => grupo('disjuntor',
  linha(x - 1, y - 1, x + 1, y + 1) + linha(x - 1, y + 1, x + 1, y - 1) + linha(x + 1, y - 2.5, x + LARGURA_DO_DISJUNTOR, y));

// S00449, condutores: um traço por fase; neutro com ponto cheio e proteção com barra, na ponta de cima.
export function condutores(x: number, y: number, { fases, neutro }: Condutores): string {
  const traco = (i: number, tipo: string) => linha(i - 0.7, y + 1.6, i + 0.7, y - 1.6, 0.3, ` data-traco="${tipo}"`);
  const doNeutro = x + fases * 1.7;
  const daTerra = doNeutro + (neutro ? 2.3 : 0.6);
  return grupo('condutores', Array.from({ length: fases }, (_, i) => traco(x + i * 1.7, 'fase')).join('')
    + (neutro ? traco(doNeutro, 'neutro') + ponto(doNeutro + 0.7, y - 1.6, 0.5) : '')
    + traco(daTerra, 'terra') + linha(daTerra - 0.3, y - 1.6, daTerra + 1.7, y - 1.6, 0.3));
}

// S00934, medidor de energia: seta para a direita na faixa de cima e “Wh” embaixo.
export const LARGURA_DO_MEDIDOR = 10;
export const medidor = (x: number, y: number) => grupo('medidor',
  retangulo(x, y - 6, LARGURA_DO_MEDIDOR, 10) + linha(x, y - 3, x + LARGURA_DO_MEDIDOR, y - 3)
  + linha(x + 2, y - 4.5, x + 6, y - 4.5) + setaADireita(x + 8, y - 4.5) + texto(x + 5, y + 1.6, 'Wh', { ancora: 'middle', tamanho: 3 }));

// S00373, para-raios (DPS): retângulo com seta cheia no sentido da terra. Vai de y a y + ALTURA_DO_DPS.
export const ALTURA_DO_DPS = 8;
export const dps = (x: number, y: number) => grupo('dps',
  retangulo(x - 2, y, 4, ALTURA_DO_DPS) + linha(x, y, x, y + 3.5) + triangulo(x - 1, y + 3.2, x + 1, y + 3.2, x, y + 6));

// Barra de terra do quadro, com a ligação à terra.
export const barraDeTerra = (x: number, y: number) => grupo('terra',
  fundo(x, y, 18, 1.4, '#2e9e44') + retangulo(x, y, 18, 1.4) + linha(x + 4, y + 1.4, x + 4, y + 6)
  + [2.2, 1.4, 0.6].map((meia, i) => linha(x + 4 - meia, y + 6 + i, x + 4 + meia, y + 6 + i)).join(''));

// S00841 (forma 1), transformador de dois enrolamentos: dois círculos que se cruzam. Na vertical, centrado em y:
// ocupa de y - 6,5 a y + 6,5. Conferido em 25/12/2026.
const circulo = (x: number, y: number, raio: number) =>
  `<circle cx="${mm(x)}" cy="${mm(y)}" r="${raio}" fill="none" stroke="${PRETO}" stroke-width="0.35"/>`;
export const transformador = (x: number, y: number) => grupo('transformador', circulo(x, y - 2.5, 4) + circulo(x, y + 2.5, 4));

// S00846 (forma 1), autotransformador, nos mesmos limites: o terminal de cima para antes do círculo, a 0,85 do raio
// dele, e o arco sai dali para a direita até tocá-lo de lado, sem passar dele. O de baixo toca o círculo. Conferido em
// 25/12/2026.
export const autotransformador = (x: number, y: number) => {
  const [raio, centro] = [4, y + 1.5];
  const ponta = centro - raio * 1.85;
  return grupo('autotransformador', linha(x, y - 6.5, x, ponta) + circulo(x, centro, raio)
    + `<path d="M${mm(x)} ${mm(ponta)}Q${mm(x + raio)} ${mm(ponta)} ${mm(x + raio)} ${mm(centro)}" fill="none" stroke="${PRETO}" stroke-width="0.35"/>`
    + linha(x, centro + raio, x, y + 6.5));
};

// Os mesmos símbolos deitados, sobre a linha de uma saída: ocupam de x a x + LARGURA_DO_DEITADO.
export const LARGURA_DO_DEITADO = 11;
export const transformadorDeitado = (x: number, y: number) =>
  grupo('transformador', circulo(x + 3.5, y, 3.5) + circulo(x + 7.5, y, 3.5));
export const autotransformadorDeitado = (x: number, y: number) => {
  const [raio, centro] = [3.5, x + 6.5];
  const ponta = centro - raio * 1.85;
  return grupo('autotransformador', linha(x, y, ponta, y) + circulo(centro, y, raio)
    + `<path d="M${mm(ponta)} ${mm(y)}Q${mm(ponta)} ${mm(y - raio)} ${mm(centro)} ${mm(y - raio)}" fill="none" stroke="${PRETO}" stroke-width="0.35"/>`
    + linha(centro + raio, y, x + LARGURA_DO_DEITADO, y));
};
