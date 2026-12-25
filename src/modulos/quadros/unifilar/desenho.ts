// Cada folha do unifilar em texto SVG, sem DOM: serve à tela, à impressão, ao arquivo e ao Word. Medidas em mm, numa A3 deitada.
import { COLUNAS, type Entrada, type Folha, type LinhaDaTabela, type Saida, type Total } from './folhas';
import {
  ALTURA_DO_DPS, barraDeTerra, caber, condutores, derivacao, disjuntor, dps, escapar, fundo, LARGURA_DO_DISJUNTOR, LARGURA_DO_MEDIDOR,
  larguraDoTexto, LETRA, linha, medidor, PRETO, quebrar, retangulo, setaADireita, texto, VERMELHO,
} from './simbolos';

const FOLHA = { largura: 420, altura: 297 };
const ESQUERDA = 8;
const DIREITA = 412;
const TOPO = 8;
const PASSO = 6.5; // entre saídas
const ENTRELINHA = 2.95;
const TRACEJADO = ' stroke-dasharray="4 2"';
const CARIMBO = { y: 267, altura: 22 };

// Colunas do diagrama, da entrada ao destino.
const X = {
  cabo: 35, quadro: 94, resumo: 97, geral: 101, derivacao: 126, barramento: 129, barra: 184, fases: 186, disjuntor: 196, polos: 203.5,
  condutores: 223, numero: 234, descricao: 245, observacao: 304, borda: 340, destino: 342,
};
const Y_DA_ENTRADA = TOPO + 38; // com espaço para o resumo em cima
const PRIMEIRA_SAIDA = TOPO + 13;

const alerta = { cor: VERMELHO, negrito: true };
const linhas = (x: number, y: number, partes: string[], entre: number, estilo = {}) =>
  partes.map((t, i) => texto(x, y + i * entre, t, estilo)).join('');

function desenharEntrada(f: Folha, e: Entrada): string {
  const y = Y_DA_ENTRADA;
  const inicio = e.medidor ? 20 : X.cabo;
  const largura = X.quadro - X.cabo - 2;
  const observacao = quebrar(e.observacao, largura, 4);
  return [
    texto(ESQUERDA, y - 14, caber(e.origem, X.quadro - ESQUERDA - 2, 3, true), { tamanho: 3, negrito: true }),
    texto(ESQUERDA, y - 10, e.tensoes),
    linha(ESQUERDA, y, inicio, y), setaADireita(inicio, y),
    e.medidor ? medidor(inicio, y) : '',
    linha(e.medidor ? inicio + LARGURA_DO_MEDIDOR : inicio, y, X.geral, y),
    condutores(X.cabo + 5, y, e.condutores),
    texto(X.cabo, y - 3.4, caber(e.cabo, largura)),
    linhas(X.cabo, y + 5, e.detalhes.map((t) => caber(t, largura)), 3.6),
    e.marca ? texto(X.cabo, y + 12.2, e.marca, alerta) : '',
    linhas(X.cabo, y + (e.marca ? 15.8 : 12.2), observacao, 3.2),
    // Dentro do quadro: disjuntor geral, barramento, DPS e terra.
    disjuntor(X.geral, y), texto(X.geral + LARGURA_DO_DISJUNTOR + 1, y - 1.1, e.disjuntor),
    linha(X.geral + LARGURA_DO_DISJUNTOR, y, X.barra, y),
    f.barramento ? texto(X.barramento, y - 1.1, caber(f.barramento, X.barra - X.barramento - 2)) : '',
    f.dps ? derivacao(X.derivacao, y) + linha(X.derivacao, y, X.derivacao, y + 6) + dps(X.derivacao, y + 6)
      + linha(X.derivacao, y + 6 + ALTURA_DO_DPS, X.derivacao, y + 19) + linhas(X.barramento + 1, y + 9, f.dps.map((t) => caber(t, 50)), 3.6) : '',
    barraDeTerra(X.derivacao - 9, y + 19), texto(X.derivacao + 11, y + 20.8, 'Barra de terra'),
  ].join('');
}

function desenharSaida(s: Saida, y: number): string {
  if (s.tipo === 'reserva') return linha(X.barra, y, X.barra + 32, y) + texto(X.fases, y - 1.1, caber(s.destino, X.borda - X.fases - 2));
  const y0 = y - 1.1;
  const observacao = quebrar(s.observacao, 34, 2);
  const altura = observacao.length * ENTRELINHA + 0.3;
  const fim = X.disjuntor + LARGURA_DO_DISJUNTOR;
  const daMarca = s.marca ? larguraDoTexto(s.marca, LETRA, true) + 2 : 0;
  return `<g data-alvo="${escapar(s.alvoId ?? '')}">${[
    linha(X.barra, y, X.disjuntor, y), disjuntor(X.disjuntor, y),
    texto(X.fases, y0, s.fases, { negrito: true }), texto(X.polos, y0, caber(s.disjuntor, X.condutores - X.polos - 1)),
    s.condutores ? condutores(X.condutores, y, s.condutores) : '',
    texto(X.numero, y0, caber(s.numero, X.descricao - X.numero - 1, LETRA, true), { negrito: true }),
    texto(X.descricao, y0, caber([s.cabo, s.eletroduto].filter(Boolean).join(' · '), X.observacao - X.descricao - 2)),
    ...(observacao.length ? [
      linha(fim, y, X.observacao, y), retangulo(X.observacao, y - altura / 2, 35, altura), linha(X.observacao + 35, y, DIREITA, y),
      linhas(X.observacao + 17.5, y - altura / 2 + 2.45, observacao, ENTRELINHA, { ancora: 'middle' }),
    ] : [linha(fim, y, DIREITA, y)]),
    s.marca ? texto(DIREITA, y0, s.marca, { ...alerta, ancora: 'end' }) : '',
    texto(X.destino, y0, caber(s.destino, DIREITA - X.destino - daMarca)),
  ].join('')}</g>`;
}

// O diagrama e a altura dele, a partir do topo da folha.
function diagrama(f: Folha): { svg: string; altura: number } {
  const ultimaDe = (primeira: number) => primeira + Math.max(0, f.saidas.length - 1) * PASSO;
  // Com poucas saídas, elas ficam em volta da linha de entrada.
  const primeira = Math.max(PRIMEIRA_SAIDA, Y_DA_ENTRADA - ultimaDe(0) / 2);
  const ultima = ultimaDe(primeira);
  const largura = X.barra - X.resumo - 3;

  const situacao = quebrar(`Situação do quadro: ${f.situacao.texto}`, largura, 2, LETRA, true);
  const yDaSituacao = TOPO + 5 + f.resumo.length * 3.6;
  let y = f.entrada ? Y_DA_ENTRADA + 32 : yDaSituacao + situacao.length * 3.6 + 4;
  const notas: string[] = [];
  for (const nota of f.notas) {
    const partes = quebrar(nota.texto, largura, 4);
    notas.push(linhas(X.resumo, y, partes, 3.2, nota.alerta ? { cor: VERMELHO } : {}));
    y += partes.length * 3.2 + 1;
  }
  const base = Math.max(ultima + (f.continua ? 7 : 3.5), y - 1);

  const pontas = f.entrada ? [primeira, ultima, Y_DA_ENTRADA] : [primeira, ultima];
  const inicioDaBarra = Math.min(...pontas) - (f.continuacaoDa ? 4 : f.saidas.length ? 0 : 5);
  const fimDaBarra = Math.max(...pontas) + (f.continua ? 5.5 : f.saidas.length ? 0 : 5);
  const daContinuacao = f.continuacaoDa ? larguraDoTexto(f.continuacaoDa, LETRA) + 3 : 0;
  return {
    altura: base - TOPO,
    svg: [
      retangulo(X.quadro, TOPO, X.borda - X.quadro, base - TOPO, TRACEJADO),
      texto(X.borda - 2, TOPO + 5.5, caber(f.quadro, X.borda - X.fases - 2 - daContinuacao, 4, true), { ancora: 'end', tamanho: 4, negrito: true }),
      linhas(X.resumo, TOPO + 5, f.resumo.map((t) => caber(t, largura)), 3.6),
      linhas(X.resumo, yDaSituacao, situacao, 3.6, f.situacao.alerta ? alerta : { negrito: true }),
      ...notas,
      f.entrada ? desenharEntrada(f, f.entrada) : '',
      linha(X.barra, inicioDaBarra, X.barra, fimDaBarra, 1),
      f.saidas.length ? '' : texto(X.fases + 2, Y_DA_ENTRADA - 1.1, 'Sem saídas'),
      f.continuacaoDa ? texto(X.fases, TOPO + 5, f.continuacaoDa) : '',
      f.continuaNa ? texto(X.fases, ultima + 5, f.continuaNa) : '',
      ...f.saidas.map((s, i) => desenharSaida(s, primeira + i * PASSO)),
    ].join(''),
  };
}

// ---- Tabela ----

const LARGURAS = [16, 0, 17, 10, 11, 17, 16, 18, 20, 18, 18, 22, 11, 15, 17, 22, 16, 16, 16];
LARGURAS[1] = DIREITA - ESQUERDA - LARGURAS.reduce((total, l) => total + l, 0);
const INICIOS = LARGURAS.map((_, i) => ESQUERDA + LARGURAS.slice(0, i).reduce((total, l) => total + l, 0));

const centro = (i: number) => INICIOS[i] + LARGURAS[i] / 2;
const divisorias = (y: number, altura: number, desde = 1) => INICIOS.slice(desde).map((x) => linha(x, y, x, y + altura, 0.2)).join('');

function desenharLinha({ alvoId, celulas, marca }: LinhaDaTabela, y: number): { svg: string; altura: number } {
  const daMarca = marca ? larguraDoTexto(marca, LETRA, true) + 2 : 0;
  const partes = celulas.map((t, i) => quebrar(t, LARGURAS[i] - 2 - (i === 1 ? daMarca : 0), 2));
  const altura = Math.max(...partes.map((x) => x.length)) > 1 ? 6 : 4.4;
  return {
    altura,
    svg: `<g data-linha="${escapar(alvoId)}">${retangulo(ESQUERDA, y, DIREITA - ESQUERDA, altura)}${divisorias(y, altura)}${partes.map((x, i) => {
      const primeira = y + altura / 2 + 0.87 - ((x.length - 1) * 2.86) / 2;
      return linhas(i === 1 ? INICIOS[1] + 1 : centro(i), primeira, x, 2.86, i === 1 ? {} : { ancora: 'middle' });
    }).join('')}${marca ? texto(INICIOS[2] - 1, y + altura / 2 + 0.87, marca, { ...alerta, ancora: 'end' }) : ''}</g>`,
  };
}

const desenharTotal = ({ rotulo, celulas }: Total, y: number) => retangulo(ESQUERDA, y, DIREITA - ESQUERDA, 4.4) + divisorias(y, 4.4, 2)
  + texto(ESQUERDA + 1, y + 3.07, caber(rotulo, INICIOS[2] - ESQUERDA - 2, LETRA, true), { negrito: true })
  + celulas.map((t, i) => (i > 1 ? texto(centro(i), y + 3.07, caber(t, LARGURAS[i] - 1), { ancora: 'middle' }) : '')).join('');

function desenharTabela(f: Folha, topo: number): string {
  let y = topo;
  const partes = [
    fundo(ESQUERDA, y, DIREITA - ESQUERDA, 4.6, '#eef1f4'), retangulo(ESQUERDA, y, DIREITA - ESQUERDA, 4.6), divisorias(y, 4.6),
    ...COLUNAS.map((coluna, i) => texto(centro(i), y + 3.15, coluna, { ancora: 'middle', negrito: true })),
  ];
  y += 4.6;
  if (!f.linhas.length) {
    partes.push(retangulo(ESQUERDA, y, DIREITA - ESQUERDA, 4.4), texto(ESQUERDA + 1, y + 3.07, 'Sem circuitos nesta folha.'));
    y += 4.4;
  }
  for (const l of f.linhas) {
    const { svg, altura } = desenharLinha(l, y);
    partes.push(svg);
    y += altura;
  }
  for (const t of f.totais) {
    partes.push(desenharTotal(t, y));
    y += 4.4;
  }
  return partes.join('');
}

// ---- Carimbo ----

function desenharCarimbo({ carimbo: c, quadro, numero, total }: Folha): string {
  const { y, altura } = CARIMBO;
  const colunas = [ESQUERDA, 150, 268, 364, DIREITA];
  // Uma linha da coluna; `baixo` é a distância ao topo do carimbo.
  const dado = (coluna: number, baixo: number, t: string, { tamanho = LETRA, negrito = false, cor = PRETO } = {}) =>
    texto(colunas[coluna] + 2, y + baixo, caber(t, colunas[coluna + 1] - colunas[coluna] - 4, tamanho, negrito), { tamanho, negrito, cor });
  return [
    retangulo(ESQUERDA, y, DIREITA - ESQUERDA, altura), ...colunas.slice(1, -1).map((x) => linha(x, y, x, y + altura)),
    linhas(colunas[0] + 2, y + 4.6, quebrar(`Obra: ${c.obra}`, colunas[1] - colunas[0] - 4, 2, 3, true), 3.8, { tamanho: 3, negrito: true }),
    dado(0, 14, `Cliente: ${c.cliente}`), dado(0, 19, `Local: ${c.local}`),
    dado(1, 6, 'DIAGRAMA UNIFILAR', { tamanho: 3.6, negrito: true }), dado(1, 11, quadro, { tamanho: 3.2, negrito: true }),
    dado(1, 15.4, `Situação do projeto: ${c.situacao.texto}`, { negrito: true, cor: c.situacao.alerta ? VERMELHO : PRETO }),
    dado(1, 19.4, 'Símbolos: IEC 60617'),
    dado(2, 5, `Responsável: ${c.responsavel}`), dado(2, 12, `Registro: ${c.registro}`), dado(2, 19, `ART: ${c.art}`),
    dado(3, 6, `Folha ${numero}/${total}`, { tamanho: 3.6, negrito: true }), dado(3, 12.5, `Data: ${c.data}`), dado(3, 19, `Revisão: ${c.revisao}`),
  ].join('');
}

// ---- Saída ----

const parte = (nome: string, miolo: string) => `<g data-parte="${nome}">${miolo}</g>`;
const svg = (x: number, y: number, largura: number, altura: number, miolo: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[x, y, largura, altura].map((v) => Math.round(v * 100) / 100).join(' ')}" `
  + `font-family="Arial, Helvetica, sans-serif">${fundo(x, y, largura, altura, '#fff')}${miolo}</svg>`;

export function desenharFolha(f: Folha): string {
  const { svg: miolo, altura } = diagrama(f);
  return svg(0, 0, FOLHA.largura, FOLHA.altura, parte('diagrama', miolo)
    + parte('tabela', desenharTabela(f, TOPO + altura + 3)) + parte('carimbo', desenharCarimbo(f)));
}

// Só o diagrama, sem tabela nem carimbo, para o Word.
export function desenharDiagrama(f: Folha): string {
  const { svg: miolo, altura } = diagrama(f);
  return svg(ESQUERDA - 2, TOPO - 2, DIREITA - ESQUERDA + 4, altura + 4, miolo);
}
