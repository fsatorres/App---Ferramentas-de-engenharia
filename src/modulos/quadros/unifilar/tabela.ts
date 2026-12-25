// A tabela da folha: colunas, altura de cada linha e desenho. Medidas em mm.
import type { Folha, LinhaDaTabela, Total } from './folhas';
import { alerta, caber, DIREITA, escapar, ESQUERDA, fundo, larguraDoTexto, LETRA, linha, linhas, quebrar, retangulo, texto } from './simbolos';

export const COLUNAS = [
  'Circ.', 'Descrição', 'Pot. (W)', 'FP', 'Fases', 'Tensão (V)', 'Ib (A)', 'Fase (mm²)', 'Neutro (mm²)', 'Terra (mm²)', 'Isol.',
  'Circ. no eletr.', 'Mét.', 'Disj. (A)', 'Comp. (m)', 'ΔV acum. (%)', 'A (A)', 'B (A)', 'C (A)',
] as const;

const LARGURAS = [16, 0, 17, 10, 11, 17, 16, 18, 20, 18, 18, 22, 11, 15, 17, 22, 16, 16, 16];
const LARGURA = DIREITA - ESQUERDA;
LARGURAS[1] = LARGURA - LARGURAS.reduce((total, l) => total + l, 0);
const INICIOS = LARGURAS.map((_, i) => ESQUERDA + LARGURAS.slice(0, i).reduce((total, l) => total + l, 0));
const SIMPLES = 4.4;
const CABECALHO = 4.6;
const DO_EXTRA = 3; // entre as linhas da faixa de baixo
const APOS_O_EXTRA = 1; // folga até a linha seguinte, para a perna das letras não encostar

const centro = (i: number) => INICIOS[i] + LARGURAS[i] / 2;
const divisorias = (y: number, altura: number, desde = 1) => INICIOS.slice(desde).map((x) => linha(x, y, x, y + altura, 0.2)).join('');

function medir({ celulas, marca, extra }: LinhaDaTabela) {
  const daMarca = marca ? larguraDoTexto(marca, LETRA, true) + 2 : 0;
  const partes = celulas.map((t, i) => quebrar(t, LARGURAS[i] - 2 - (i === 1 ? daMarca : 0), 2));
  // Um texto sem fim ainda tem de caber na folha: 20 linhas são mais de 3.000 letras.
  const faixa = quebrar(extra, DIREITA - INICIOS[1] - 2, 20);
  const daLinha = Math.max(...partes.map((x) => x.length)) > 1 ? 6 : SIMPLES;
  return { partes, faixa, daLinha, altura: daLinha + faixa.length * DO_EXTRA + (faixa.length ? APOS_O_EXTRA : 0) };
}
export const alturaDaLinha = (l: LinhaDaTabela) => medir(l).altura;

function desenharLinha(l: LinhaDaTabela, y: number): { svg: string; altura: number } {
  const { partes, faixa, daLinha, altura } = medir(l);
  return {
    altura,
    svg: `<g data-linha="${escapar(l.alvoId)}">${retangulo(ESQUERDA, y, LARGURA, altura)}${divisorias(y, daLinha)}${partes.map((x, i) => {
      const primeira = y + daLinha / 2 + 0.87 - ((x.length - 1) * 2.86) / 2;
      return linhas(i === 1 ? INICIOS[1] + 1 : centro(i), primeira, x, 2.86, i === 1 ? {} : { ancora: 'middle' });
    }).join('')}${linhas(INICIOS[1] + 1, y + daLinha + 2.4, faixa, DO_EXTRA)}`
      + `${l.marca ? texto(INICIOS[2] - 1, y + daLinha / 2 + 0.87, l.marca, { ...alerta, ancora: 'end' }) : ''}</g>`,
  };
}

// A nota vai numa segunda linha, sob o rótulo, dentro da mesma linha da tabela.
function desenharTotal({ rotulo, nota, celulas }: Total, y: number): { svg: string; altura: number } {
  const altura = SIMPLES + (nota ? DO_EXTRA + APOS_O_EXTRA : 0);
  const daNota = INICIOS[2] - ESQUERDA - 2;
  return {
    altura,
    svg: `<g data-total="">${[
      retangulo(ESQUERDA, y, LARGURA, altura), divisorias(y, altura, 2),
      texto(ESQUERDA + 1, y + 3.07, caber(rotulo, daNota, LETRA, true), { negrito: true }),
      nota ? texto(ESQUERDA + 1, y + SIMPLES + 2.4, caber(nota, daNota)) : '',
      ...celulas.map((t, i) => (i > 1 ? texto(centro(i), y + 3.07, caber(t, LARGURAS[i] - 1), { ancora: 'middle' }) : '')),
    ].join('')}</g>`,
  };
}

export function desenharTabela(f: Folha, topo: number): string {
  let y = topo;
  const partes = [
    fundo(ESQUERDA, y, LARGURA, CABECALHO, '#eef1f4'), retangulo(ESQUERDA, y, LARGURA, CABECALHO), divisorias(y, CABECALHO),
    ...COLUNAS.map((coluna, i) => texto(centro(i), y + 3.15, coluna, { ancora: 'middle', negrito: true })),
  ];
  y += CABECALHO;
  if (!f.linhas.length) {
    partes.push(retangulo(ESQUERDA, y, LARGURA, SIMPLES), texto(ESQUERDA + 1, y + 3.07, 'Sem circuitos nesta folha.'));
    y += SIMPLES;
  }
  for (const l of f.linhas) {
    const { svg, altura } = desenharLinha(l, y);
    partes.push(svg);
    y += altura;
  }
  for (const t of f.totais) {
    const { svg, altura } = desenharTotal(t, y);
    partes.push(svg);
    y += altura;
  }
  return partes.join('');
}
