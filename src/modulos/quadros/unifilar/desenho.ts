// Cada folha do unifilar em texto SVG, sem DOM: serve à tela, à impressão, ao arquivo e ao Word. Medidas em mm, numa A3 deitada.
import type { Entrada, Folha, Nota, Saida, TextoDaSaida, TrafoNaSaida } from './folhas';
import {
  alerta, ALTURA_DO_DPS, autotransformador, barraDeTerra, caber, condutores, DA_OBSERVACAO, derivacao, DIREITA, disjuntor, DO_CABO, dps, escapar, ESQUERDA, fundo,
  LARGURA_DO_DISJUNTOR, LARGURA_DO_MEDIDOR, larguraDoNumero, larguraDoTexto, LETRA, linha, linhas, medidor, numeroCurto, PRETO, quebrar,
  retangulo, SEM_NUMERO, setaADireita, sobraDoNumero, texto, transformador, VERMELHO,
  autotransformadorDeitado, LARGURA_DO_DEITADO, transformadorDeitado,
} from './simbolos';
import { desenharTabela } from './tabela';

export const FOLHA = { largura: 420, altura: 297 };
const TOPO = 8;
const PRIMEIRA_SAIDA = TOPO + 13;
const ENTRELINHA = 2.95;
// No Word, o transformador pede mais largura à esquerda; a imagem não cresce, para a letra não diminuir.
const DO_TRAFO_NO_WORD = { quadro: 80, geral: 82, derivacao: 108 };
const TRACEJADO = ' stroke-dasharray="4 2"';
const BASE_DAS_SAIDAS = 130;
const CARIMBO = { y: 267, altura: 22 };

// As colunas do diagrama, da entrada ao destino, e o que muda entre a folha e o Word.
type Leiaute = {
  medidor: number; cabo: number; quadro: number; geral: number; derivacao: number; barra: number; numero: number; observacao: number;
  borda: number; direita: number;
  entrada: number; // altura da linha de entrada, com espaço para o resumo em cima
  passo: number; // entre saídas
  linhasDoResumo: number; // por item
  compacto: boolean; // observação embaixo da linha da saída, e a situação do projeto, que no Word não tem carimbo
};
const NA_FOLHA: Leiaute = {
  medidor: 20, cabo: 35, quadro: 94, geral: 101, derivacao: 126, barra: 184, numero: 234, observacao: 304, borda: 340, direita: DIREITA,
  entrada: TOPO + 38, passo: 6.5, linhasDoResumo: 1, compacto: false,
};
// Cabe em 257 × 160 mm, a área de texto de uma A4 deitada, com a maiúscula de 1,5 mm e 18 saídas.
const NO_WORD: Leiaute = {
  medidor: 14, cabo: 26, quadro: 72, geral: 78.5, derivacao: 104, barra: 142, numero: 191.5, observacao: 191.5, borda: 260, direita: 316,
  entrada: TOPO + 53, passo: 7.2, linhasDoResumo: 2, compacto: true,
};

function desenharEntrada(f: Folha, e: Entrada, x: Leiaute): string {
  const y = x.entrada;
  const fora = e.disjuntorEm !== null;
  const doMedidor = e.medidor ? x.medidor : x.cabo;
  // O disjuntor do alimentador: no primeiro quadro, é o geral; nos demais, fica no quadro de cima, fora do tracejado.
  const doDisjuntor = fora ? ESQUERDA + 5 : x.geral;
  const depois = doDisjuntor + LARGURA_DO_DISJUNTOR;
  const largura = x.quadro - x.cabo - 2;
  return [
    texto(ESQUERDA, y - 14, caber(e.origem, x.quadro - ESQUERDA - 2, 3, true), { tamanho: 3, negrito: true }),
    texto(ESQUERDA, y - 10, e.tensoes),
    ...(fora ? [
      linha(ESQUERDA, y, doDisjuntor, y),
      e.geral === null ? linha(depois, y, x.barra, y) : linha(depois, y, x.geral, y) + comGeral(e.geral, y, x),
      texto(ESQUERDA, y - 3.4, e.disjuntor), texto(ESQUERDA, y + 3.6, caber(e.disjuntorEm!, x.cabo - ESQUERDA - 1)),
    ] : [
      linha(ESQUERDA, y, doMedidor, y), setaADireita(doMedidor, y), e.medidor ? medidor(doMedidor, y) : '',
      linha(e.medidor ? doMedidor + LARGURA_DO_MEDIDOR : doMedidor, y, doDisjuntor, y), linha(depois, y, x.barra, y),
      texto(depois + 1, y - 1.1, e.disjuntor),
    ]),
    disjuntor(doDisjuntor, y),
    // A capacidade fica sob o disjuntor do alimentador; no do quadro de cima, sobre ele, onde há largura.
    e.interrupcao ? (fora ? texto(ESQUERDA, y - 6.7, e.interrupcao) : texto(doDisjuntor, y + 3.6, e.interrupcao)) : '',
    e.geralInterrupcao ? doGeral(e.geralInterrupcao, y, x) : '',
    condutores(x.cabo + 5, y, e.condutores),
    texto(x.cabo, y - 3.4, caber(e.cabo, largura)),
    linhas(x.cabo, y + 5, e.detalhes.map((t) => caber(t, largura)), 3.6),
    e.marca ? texto(x.cabo, y + 12.2, e.marca, alerta) : '',
    linhas(x.cabo, yDaObservacao(e, x), observacaoDa(e, x), 3.2),
    noBarramento(f, y, x),
  ].join('');
}
// O que fica no barramento, junto da linha de entrada: a corrente dele, o DPS e a barra de terra.
const noBarramento = (f: Folha, y: number, x: Leiaute) => [
  f.barramento ? texto(x.derivacao + 2.5, y - 1.1, caber(f.barramento, x.barra - x.derivacao - 4)) : '',
  f.ik ? texto(x.derivacao + 2.5, y + 3.6, caber(f.ik, x.barra - x.derivacao - 4)) : '',
  f.dps ? derivacao(x.derivacao, y) + linha(x.derivacao, y, x.derivacao, y + 6) + dps(x.derivacao, y + 6)
    + linha(x.derivacao, y + 6 + ALTURA_DO_DPS, x.derivacao, y + 19)
    + linhas(x.derivacao + 4, y + 9, f.dps.map((t) => caber(t, x.barra - x.derivacao - 5)), 3.6) : '',
  barraDeTerra(x.derivacao - 9, y + 19), texto(x.derivacao + 11, y + 20.8, 'Barra de terra'),
].join('');

// ---- Entrada com transformador ----
// O trecho 1 vem na linha de cima, o transformador desce por uma coluna à esquerda e o trecho 2 segue na linha de
// entrada do barramento, até o disjuntor geral.

const ENTRE_TEXTOS = 3.4;
// Um texto corrido, sem cortar: em quantas linhas precisar. Devolve onde acaba.
function bloco(x: number, y: number, partes: { texto: string; marca?: boolean }[], largura: number): { svg: string; fim: number } {
  let svg = '';
  let fim = y;
  for (const { texto: t, marca } of partes) {
    const emLinhas = quebrar(t, largura, 3, LETRA, marca);
    svg += linhas(x, fim, emLinhas, ENTRE_TEXTOS, marca ? alerta : {});
    fim += emLinhas.length * ENTRE_TEXTOS;
  }
  return { svg, fim };
}
const comMarca = (textos: string[], marca: string | null) => [...textos.map((t) => ({ texto: t })), ...(marca ? [{ texto: marca, marca: true }] : [])];

// `aposAsNotas`: as notas do quadro vão no vão acima da linha de entrada.
function entradaComTrafo(f: Folha, e: Entrada, x: Leiaute, aposAsNotas: number): { svg: string; y: number; fim: number } {
  const trafo = e.trafo!;
  const y1 = TOPO + 20;
  const coluna = ESQUERDA + (e.medidor ? 31 : 24);
  const xDoTrecho = coluna + 3;
  const doTrecho = x.quadro - xDoTrecho - 2;
  const xDoTrafo = coluna + 7.5;

  const um = bloco(xDoTrecho, y1 + 3.6, comMarca([e.cabo, ...e.detalhes], e.marca), doTrecho);
  const dados = bloco(xDoTrafo, um.fim + 3, comMarca(trafo.linhas, trafo.marca), x.quadro - xDoTrafo - 2);
  const meio = Math.max((um.fim + dados.fim) / 2, y1 + 14);
  const y = Math.max(x.entrada, dados.fim + 5, meio + 14, aposAsNotas + 4);
  const dois = bloco(xDoTrecho, y + 5, comMarca([trafo.depois.tensoes, trafo.depois.cabo, ...trafo.depois.detalhes], trafo.depois.marca), doTrecho);
  // É a observação do alimentador: o trecho antes do transformador.
  const observacao = quebrar(e.observacao && `Obs. antes do transformador: ${e.observacao}`, x.quadro - ESQUERDA - 2, 20);
  const yDaObs = dois.fim + 1;

  const fora = e.disjuntorEm !== null;
  const doDisjuntor = ESQUERDA + (e.medidor ? 13 : 4);
  const depoisDele = doDisjuntor + LARGURA_DO_DISJUNTOR;
  const auto = trafo.tipo === 'auto';
  const meiaAltura = 6.5; // os dois símbolos têm a mesma altura
  return {
    y,
    fim: Math.max(yDaObs + observacao.length * 3.2, y + 28),
    svg: [
      texto(ESQUERDA, y1 - 12, caber(e.origem, x.quadro - ESQUERDA - 2, 3, true), { tamanho: 3, negrito: true }),
      texto(ESQUERDA, y1 - 8, e.tensoes),
      e.medidor
        ? linha(ESQUERDA, y1, ESQUERDA + 2.5, y1) + setaADireita(ESQUERDA + 2.5, y1) + medidor(ESQUERDA + 2.5, y1)
          + linha(ESQUERDA + 2.5 + LARGURA_DO_MEDIDOR, y1, doDisjuntor, y1)
        : linha(ESQUERDA, y1, doDisjuntor, y1),
      disjuntor(doDisjuntor, y1), linha(depoisDele, y1, coluna, y1), condutores(depoisDele + 2, y1, e.condutores),
      // No primeiro quadro, o medidor ocupa o alto da linha.
      fora ? texto(ESQUERDA, y1 - 3.4, e.disjuntor) + texto(ESQUERDA, y1 + 4.4, caber(e.disjuntorEm!, coluna - ESQUERDA - 1.5))
        : texto(doDisjuntor, y1 + 8, e.disjuntor),
      e.interrupcao ? texto(ESQUERDA, y1 + (fora ? 7.6 : 11.4), e.interrupcao) : '',
      um.svg,
      linha(coluna, y1, coluna, meio - meiaAltura), auto ? autotransformador(coluna, meio) : transformador(coluna, meio),
      linha(coluna, meio + meiaAltura, coluna, y), dados.svg,
      condutores(coluna + 4.5, y, trafo.depois.condutores), linha(coluna, y, x.geral, y), comGeral(trafo.depois.disjuntor, y, x),
      trafo.depois.interrupcao ? texto(x.geral, y + 7.2, trafo.depois.interrupcao) : '',
      dois.svg, linhas(ESQUERDA, yDaObs, observacao, 3.2),
      noBarramento(f, y, x),
    ].join(''),
  };
}
// O disjuntor geral, dentro do tracejado, entre a entrada e o barramento.
function comGeral(dele: string, y: number, x: Leiaute): string {
  const fim = x.geral + LARGURA_DO_DISJUNTOR;
  return disjuntor(x.geral, y) + linha(fim, y, x.barra, y) + texto(fim + 1, y - 1.1, caber(dele, x.derivacao - fim - 2))
    + texto(x.geral, y + 3.6, 'Geral');
}
// Sob o “Geral”.
const doGeral = ({ texto: dito, marca }: NonNullable<Entrada['geralInterrupcao']>, y: number, x: Leiaute) =>
  texto(x.geral, y + 7.2, dito) + (marca ? texto(x.geral, y + 10.6, marca, alerta) : '');
// Não vai para a tabela: sai inteira aqui, com até 20 linhas.
const observacaoDa = (e: Entrada, x: Leiaute) => quebrar(e.observacao, x.quadro - x.cabo - 2, 20);
const yDaObservacao = (e: Entrada, x: Leiaute) => x.entrada + (e.marca ? 15.8 : 12.2);

function desenharSaida(s: Saida, y: number, x: Leiaute, doNumero: number, comTrafo: boolean): string {
  const y0 = y - 1.1;
  const fases = x.barra + 2;
  if (s.tipo === 'reserva') return linha(x.barra, y, x.barra + 32, y) + texto(fases, y0, s.destino);
  if (temTrafo(s)) return `<g data-alvo="${escapar(s.alvoId ?? '')}">${comTrafoNaSaida(s, y, x, doNumero).svg}</g>`;
  const doDisjuntor = x.barra + 12;
  const fim = doDisjuntor + LARGURA_DO_DISJUNTOR;
  const daMarca = s.marca ? larguraDoTexto(s.marca, LETRA, true) + 2 : 0;
  const destino = x.borda + 2;
  const cabo = x.numero + doNumero;
  // Então a marca vai em duas linhas, e o nome na segunda, ao lado do fim dela.
  const partida = semLugar(x, daMarca, comTrafo) && s.marca!.endsWith(NO_QUADRO);
  const marcas = partida ? [s.marca!.slice(0, -NO_QUADRO.length), NO_QUADRO.trim()] : s.marca ? [s.marca] : [];
  const nomes = partida ? ['', caber(s.destino, x.direita - destino - larguraDoTexto(NO_QUADRO.trim(), LETRA, true) - 2)]
    : doDestino(s, x, x.direita - destino, daMarca);
  return `<g data-alvo="${escapar(s.alvoId ?? '')}">${[
    linha(x.barra, y, doDisjuntor, y), disjuntor(doDisjuntor, y),
    texto(fases, y0, s.fases, { negrito: true }), texto(fim + 1.5, y0, caber(s.disjuntor, 18.5)), interrupcaoDa(s, y, x),
    s.condutores ? condutores(x.numero - 11, y, s.condutores) : '',
    texto(x.numero, y0, numeroCurto(s.numero), { negrito: true }),
    texto(cabo, y0, caber([s.cabo, s.eletroduto].filter(Boolean).join(' · '), x.numero + 11 + DO_CABO - cabo)),
    x.compacto ? linha(fim, y, x.direita, y) + texto(x.observacao, y + 2.9, caber(comDono(s), x.borda - x.observacao - 2)) : comObservacao(s, y, fim, x),
    marcas.map((m, i) => texto(x.direita, i ? y + 2.9 : y0, m, { ...alerta, ancora: 'end' })).join(''),
    // Na folha as saídas são mais juntas: a segunda linha do destino sobe um pouco, para não tocar a de baixo.
    linhas(destino, y0, nomes, (x.compacto ? y + 2.9 : y + 2.45) - y0),
  ].join('')}</g>`;
}

// Sob a linha da saída, a partir do disjuntor.
const interrupcaoDa = (s: Saida, y: number, x: Leiaute) => (s.interrupcao ? texto(x.barra + 13.5, y + 2.5, s.interrupcao) : '');

const NO_QUADRO = ' NO QUADRO';
// A marca que não deixa lugar nenhum ao nome, ao lado dela: só no Word, onde o destino é estreito. Sem transformador,
// o desenho não muda.
const semLugar = (x: Leiaute, daMarca: number, comTrafo: boolean) =>
  comTrafo && x.compacto && larguraDoTexto('…', LETRA) > x.direita - x.borda - 2 - daMarca;

// O destino, ao lado da marca. No Word, o nome cortado sai inteiro na linha livre de baixo ou, se nem
// nela couber, continua nela.
function doDestino(s: Saida, x: Leiaute, largura: number, daMarca: number): string[] {
  const emCima = caber(s.destino, largura - daMarca);
  // Na folha, o “via” vai sob o nome; no Word, sob a linha, com a observação.
  if (!x.compacto) return s.via ? [emCima, caber(s.via, largura)] : [emCima];
  if (emCima === s.destino) return [emCima];
  if (larguraDoTexto(s.destino, LETRA) <= largura) return [emCima, s.destino];
  const [comeco] = quebrar(s.destino, largura - daMarca, 2);
  return [comeco, caber(s.destino.slice(comeco.length).trim(), largura)];
}

// Embaixo da linha, perto da saída seguinte, a observação diz de quem é: o número ou, sem ele, o destino.
function comDono(s: Saida): string {
  // O “via” já diz de quem é, e sem o nome antes dele sobra lugar para a potência e as tensões.
  if (s.via) return [s.via, s.observacao].filter(Boolean).join(' · ');
  return s.observacao ? `${caber(s.numero && s.numero !== SEM_NUMERO ? s.numero : s.destino, 30)}: ${s.observacao}` : '';
}

// A observação num retângulo sobre a linha, que para e continua nele.
function comObservacao(s: Saida, y: number, fim: number, x: Leiaute): string {
  const partes = quebrar(s.observacao, DA_OBSERVACAO.largura, DA_OBSERVACAO.linhas);
  if (!partes.length) return linha(fim, y, x.direita, y);
  const altura = partes.length * ENTRELINHA + 0.3;
  const largura = DA_OBSERVACAO.largura + 1;
  return linha(fim, y, x.observacao, y) + retangulo(x.observacao, y - altura / 2, largura, altura) + linha(x.observacao + largura, y, x.direita, y)
    + linhas(x.observacao + largura / 2, y - altura / 2 + 2.45, partes, ENTRELINHA, { ancora: 'middle' });
}

// O que fica dentro do quadro, à esquerda do barramento, e a linha de entrada, que com transformador depende do que
// há antes dela.
function medir(f: Folha, x: Leiaute) {
  const doResumo = x.quadro + 3;
  const largura = x.barra - doResumo - 3;
  const resumo = [...f.resumo, ...(!f.entrada && f.ik ? [f.ik] : [])].flatMap((t) => quebrar(t, largura, x.linhasDoResumo));
  const situacao = quebrar(`Situação do quadro: ${f.situacao.texto}`, largura, 2, LETRA, true);
  const { situacao: doProjeto } = f.carimbo;
  const avisos = [...(x.compacto && doProjeto.alerta ? [{ ...doProjeto, texto: `Situação do projeto: ${doProjeto.texto}` }] : []), ...f.notas]
    .map((nota: Nota) => ({ partes: quebrar(nota.texto, largura, nota.linhas ?? 4), emAlerta: nota.alerta }));
  const yDaSituacao = TOPO + 5 + resumo.length * 3.6;
  const depoisDaSituacao = yDaSituacao + situacao.length * 3.6 + 4;
  const daAltura = avisos.reduce((total, a) => total + a.partes.length * 3.2 + 1, 0);
  const comTrafo = f.entrada?.trafo ? entradaComTrafo(f, f.entrada, x, depoisDaSituacao + daAltura) : null;
  return { doResumo, resumo, situacao, avisos, yDaSituacao, depoisDaSituacao, comTrafo, y: comTrafo?.y ?? x.entrada };
}

// ---- Saída com transformador antes da carga ----
// Na mesma linha: o trecho antes dele, o símbolo e o trecho depois dele. Os textos vão embaixo, em colunas, quebrados e
// sem cortar; a linha da saída fica tão alta quanto eles.

const ENTRE_DA_SAIDA = 2.95;
const PRIMEIRO_TEXTO = 4.6; // abaixo do símbolo
function textosDaSaida(x: number, y: number, partes: TextoDaSaida[], largura: number): { svg: string; linhas: number } {
  let svg = '';
  let n = 0;
  for (const { texto: t, alerta: vermelho } of partes) {
    const emLinhas = quebrar(t, largura, 20, LETRA, vermelho);
    svg += linhas(x, y + n * ENTRE_DA_SAIDA, emLinhas, ENTRE_DA_SAIDA, vermelho ? alerta : {});
    n += emLinhas.length;
  }
  return { svg, linhas: n };
}

function comTrafoNaSaida(s: Saida & { trafo: TrafoNaSaida }, y: number, x: Leiaute, doNumero: number) {
  const { trafo } = s;
  const fim = x.barra + 12 + LARGURA_DO_DISJUNTOR;
  const antes = x.numero + doNumero;
  // A coluna antes do símbolo fica com pouco mais da metade do que sobra até a borda do quadro.
  const daPrimeira = (x.borda - 1 - antes - LARGURA_DO_DEITADO - 3) * 0.55;
  const noSimbolo = antes + daPrimeira + 1.5;
  const depois = noSimbolo + LARGURA_DO_DEITADO + 1.5;
  const um = textosDaSaida(antes, y + PRIMEIRO_TEXTO, trafo.antes, daPrimeira);
  const dois = textosDaSaida(depois, y + PRIMEIRO_TEXTO, trafo.depois, x.borda - 1 - depois);
  const dasColunas = Math.max(um.linhas, dois.linhas);
  const yDosDados = y + PRIMEIRO_TEXTO + dasColunas * ENTRE_DA_SAIDA + 0.6;
  const dados = textosDaSaida(antes, yDosDados, trafo.dados, x.borda - 1 - antes);

  // O nome inteiro no destino; a primeira linha divide o alto com a marca do circuito.
  const destino = x.borda + 2;
  const largura = x.direita - destino;
  const daMarca = s.marca ? larguraDoTexto(s.marca, LETRA, true) + 2 : 0;
  // Sem lugar ao lado da marca, o nome começa embaixo da linha.
  const emCima = largura - daMarca > 8 ? quebrar(s.destino, largura - daMarca, 2)[0] : '';
  const embaixo = [...quebrar(s.destino.slice(emCima.length).trim(), largura, 20), ...quebrar(trafo.carga, largura, 4)];
  const yDoDestino = y + 2.9;

  const baixo = Math.max(yDosDados + (dados.linhas - 1) * ENTRE_DA_SAIDA, yDoDestino + (embaixo.length - 1) * ENTRE_DA_SAIDA);
  const simbolo = trafo.tipo === 'auto' ? autotransformadorDeitado : transformadorDeitado;
  return {
    // Uma linha em branco antes da saída seguinte.
    altura: baixo - y + 1.2 + ENTRE_DA_SAIDA + x.passo / 2,
    svg: [
      linha(x.barra, y, x.barra + 12, y), disjuntor(x.barra + 12, y),
      texto(x.barra + 2, y - 1.1, s.fases, { negrito: true }), texto(fim + 1.5, y - 1.1, caber(s.disjuntor, 18.5)), interrupcaoDa(s, y, x),
      s.condutores ? condutores(x.numero - 11, y, s.condutores) : '',
      texto(x.numero, y - 1.1, numeroCurto(s.numero), { negrito: true }),
      linha(fim, y, noSimbolo, y), simbolo(noSimbolo, y),
      linha(noSimbolo + LARGURA_DO_DEITADO, y, depois + 1, y), disjuntor(depois + 1, y),
      condutores(depois + 8.5, y, trafo.condutores), linha(depois + 1 + LARGURA_DO_DISJUNTOR, y, x.direita, y),
      um.svg, dois.svg, dados.svg,
      s.marca ? texto(x.direita, y - 1.1, s.marca, { ...alerta, ancora: 'end' }) : '',
      texto(destino, y - 1.1, emCima), linhas(destino, yDoDestino, embaixo, ENTRE_DA_SAIDA),
    ].join(''),
  };
}
const temTrafo = (s: Saida): s is Saida & { trafo: TrafoNaSaida } => s.trafo !== undefined;
const alturaDaSaida = (s: Saida, x: Leiaute, doNumero: number) =>
  (temTrafo(s) ? Math.max(x.passo, comTrafoNaSaida(s, 0, x, doNumero).altura) : x.passo);
// Quantas linhas do diagrama da folha a saída toma, com o número mais largo que a folha possa ter.
export const linhasOcupadas = (s: Saida) =>
  (s.trafo ? alturaDaSaida(s, NA_FOLHA, larguraDoNumero('') + sobraDoNumero('W'.repeat(8))) / NA_FOLHA.passo : 1);

// Onde fica cada saída a partir da primeira, e quanto elas todas ocupam além da linha da primeira.
function posicoes(f: Folha, x: Leiaute): { topos: number[]; alturas: number[]; vao: number } {
  const alturas = f.saidas.map((s) => alturaDaSaida(s, x, numerosDe(f)));
  const topos = alturas.map((_, i) => alturas.slice(0, i).reduce((total, a) => total + a, 0));
  return { topos, alturas, vao: Math.max(0, alturas.reduce((total, a) => total + a, 0) - x.passo) };
}
// Os cabos ficam alinhados, depois do número mais largo da folha.
const numerosDe = (f: Folha) => Math.max(...f.saidas.map((s) => larguraDoNumero(s.numero)), 0);

// Com poucas saídas, elas ficam em volta da linha de entrada. Com transformador ela desce, e as saídas não passam da
// altura que deixa a tabela caber embaixo.
function primeiraSaida(f: Folha, x: Leiaute, y: number): number {
  const { vao } = posicoes(f, x);
  return Math.max(PRIMEIRA_SAIDA, Math.min(y - vao / 2, f.entrada?.trafo ? BASE_DAS_SAIDAS - vao : Infinity));
}

// Onde está cada saída de circuito ou quadro na folha de `desenharFolha`, em mm: a tela põe um botão sobre ela.
export function areasDasSaidas(f: Folha): { saida: Saida; alvoId: string; x: number; y: number; largura: number; altura: number }[] {
  const { barra, direita, passo } = NA_FOLHA;
  const primeira = primeiraSaida(f, NA_FOLHA, medir(f, NA_FOLHA).y);
  const { topos, alturas } = posicoes(f, NA_FOLHA);
  return f.saidas.flatMap((saida, i) => (saida.alvoId === null ? [] : [{
    saida, alvoId: saida.alvoId, x: barra, y: primeira + topos[i] - passo / 2, largura: direita - barra, altura: alturas[i],
  }]));
}

// O diagrama e a altura dele, a partir do topo da folha.
function diagrama(f: Folha, leiaute: Leiaute): { svg: string; altura: number } {
  const x = leiaute.compacto && f.entrada?.trafo ? { ...leiaute, ...DO_TRAFO_NO_WORD } : leiaute;
  const { doResumo, resumo, situacao, avisos, yDaSituacao, depoisDaSituacao, comTrafo, y: daEntrada } = medir(f, x);
  const primeira = primeiraSaida(f, x, daEntrada);
  const { topos, vao } = posicoes(f, x);
  const ultima = primeira + vao;
  const fases = x.barra + 2;

  let y = f.entrada && !comTrafo ? x.entrada + 32 : depoisDaSituacao;
  const notas = avisos.map(({ partes, emAlerta }) => {
    const svg = linhas(doResumo, y, partes, 3.2, emAlerta ? { cor: VERMELHO } : {});
    y += partes.length * 3.2 + 1;
    return svg;
  });
  const daObservacao = f.entrada && !comTrafo ? yDaObservacao(f.entrada, x) + observacaoDa(f.entrada, x).length * 3.2 : 0;
  const base = Math.max(ultima + (f.continua ? 7 : 3.5), y - 1, comTrafo ? comTrafo.fim : daObservacao);

  const pontas = f.entrada ? [primeira, ultima, daEntrada] : [primeira, ultima];
  const inicioDaBarra = Math.min(...pontas) - (f.continuacaoDa ? 4 : f.saidas.length ? 0 : 5);
  const fimDaBarra = Math.max(...pontas) + (f.continua ? 5.5 : f.saidas.length ? 0 : 5);
  const daContinuacao = f.continuacaoDa ? larguraDoTexto(f.continuacaoDa, LETRA) + 3 : 0;
  const doNumero = numerosDe(f);
  return {
    altura: base - TOPO,
    svg: [
      retangulo(x.quadro, TOPO, x.borda - x.quadro, base - TOPO, TRACEJADO),
      texto(x.borda - 2, TOPO + 5.5, caber(f.quadro, x.borda - fases - 2 - daContinuacao, 4, true), { ancora: 'end', tamanho: 4, negrito: true }),
      linhas(doResumo, TOPO + 5, resumo, 3.6),
      linhas(doResumo, yDaSituacao, situacao, 3.6, f.situacao.alerta ? alerta : { negrito: true }),
      ...notas,
      comTrafo ? comTrafo.svg : f.entrada ? desenharEntrada(f, f.entrada, x) : '',
      linha(x.barra, inicioDaBarra, x.barra, fimDaBarra, 1),
      f.saidas.length ? '' : texto(fases + 2, daEntrada - 1.1, 'Sem saídas'),
      f.continuacaoDa ? texto(fases, TOPO + 5, f.continuacaoDa) : '',
      // Com o curto, desce um pouco: há a capacidade sob a última saída.
      f.continuaNa ? texto(fases, ultima + (f.ik ? 5.8 : 5), f.continuaNa) : '',
      ...f.saidas.map((s, i) => desenharSaida(s, primeira + topos[i], x, doNumero, f.comTrafo === true)),
    ].join(''),
  };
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
  const { svg: miolo, altura } = diagrama(f, NA_FOLHA);
  return svg(0, 0, FOLHA.largura, FOLHA.altura, parte('diagrama', miolo)
    + parte('tabela', desenharTabela(f, TOPO + altura + 3)) + parte('carimbo', desenharCarimbo(f)));
}

// Só o diagrama, mais estreito e sem tabela nem carimbo, para o Word.
export function desenharDiagrama(f: Folha): string {
  const { svg: miolo, altura } = diagrama(f, NO_WORD);
  return svg(ESQUERDA - 2, TOPO - 2, NO_WORD.direita - ESQUERDA + 4, altura + 4, parte('diagrama', miolo));
}
