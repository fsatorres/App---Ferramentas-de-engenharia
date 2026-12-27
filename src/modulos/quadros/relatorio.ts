// Miolo do relatório do projeto de quadros. Nenhuma conta é feita aqui: tudo vem de `calcularComRascunhos`.
import type { EstudoQuadros } from '../../estudos/tipos';
import { trafosDe, trafosDosCircuitosDe, type TrafoDaCargaEmitido, type TrafoEmitido } from '../../estudos/trafoEmitido';
import { computado, formatar, formatarContraLimite, paraCampo, parComparado } from '../../nucleo/numeros';
import type { Passo } from '../../nucleo/tipos';
import type { Bloco, ConteudoEmSecoes, Memoria, Tabela } from '../../relatorio/modelo';
import { doGuia, NORMA } from '../ampacidade/calculo';
import { carregadosDe, demandaNoTrafo, fatorDaTabela, QUEDA_TERMINAL, QUEDA_TOTAL, type ResultadoCircuito, type ResultadoTrecho } from './calculo';
import { AVISO_DIMENSIONAMENTO, DA_PROTECAO, type Criterio } from './dimensionamento';
import { locaisDoCurto, memoriaDaLinha, normasDoCurto, premissasDoCurto, secaoDoCurto } from './relatorioCurto';
import {
  alimentadorComNeutro, alvoDoSecundario, alvoDoTrafo, ARRANJO_AUTOMATICO, chaveDeTexto, motivoDoRecomeco, nomeDoTrafo, ordemDosQuadros, tensaoDaCarga, tensoesDaEntrada,
  polosDepoisDoTrafo, tensoesDoQuadro, type Circuito, type Projeto, type Quadro, type TrafoDaCarga, type Transformador, type Trecho,
} from './projeto';
import type { ParcelaDemanda } from './demanda';
import { calcularComRascunhos, DO_PROJETO, doUnifilar, ESPECIFICO, unifilarPorTerminar, type ResultadoNaTela, doCurto, prendeOCurto } from './rascunhos';
import {
  acumulada, ATIVIDADES, avisosDo, cargasPorTerminar, casas, correnteDe, limiteDoTrecho, nomeDoAlvo, nomeDoQuadro, notaADistribuir,
  geralDoQuadro, ORIGENS, passosDaMemoria, passosDosMotores, porFase, potenciaDoCircuito, motivoForaDaDemanda, potenciaDoQuadro, premissasDoCalculo, quedaDoTrecho, relacaoDeCarga,
  situacaoDoProjeto, situacaoDoQuadro, situacaoDoTransformador, situacaoDoTrecho, situacaoNoAlimentador, tensaoDaEntrada, tensaoDoBarramento,
  tensoesAoLado, textoDoRendimento, ladoNaLista, situacaoDoCircuito, tensoesDoCircuito, trechoPorAcabar, limiteDoConjunto,
} from './resumo';
import { escopoDoCurto, ESTIMADA, verificacoesDe, type CurtoNaLinha } from './curto';
import { perdasDoSozinho, textoDasPerdas } from './sozinho';
import { ROTULOS_DE_CARGA } from './tiposDeCarga';

export { situacaoDoProjeto };

export const OBJETIVO_SUGERIDO =
  'Levantar a relação de carga e a demanda da instalação e dimensionar os alimentadores e os circuitos dos quadros em '
  + 'baixa tensão: seção dos condutores, proteção contra sobrecarga e queda de tensão.';

export const objetivoSugerido = ({ curto }: Projeto) => (curto?.ligado !== true ? OBJETIVO_SUGERIDO
  : `${OBJETIVO_SUGERIDO} Calcular as correntes de curto-circuito e verificar a capacidade de interrupção dos disjuntores analisados`
    + `${curto.verificarDisparo ? ' e o disparo no fim da linha' : ''}.`);

const NAO_VERIFICADO =
  'Também não foram verificados: partida de motores, dimensionamento do eletroduto, harmônicas e categoria de '
  + 'atendimento da concessionária.';

const CRITERIOS: Record<Criterio | 'fixada', string> = {
  'secao-minima': 'mínima para o uso do circuito', ampacidade: 'capacidade de condução',
  protecao: 'proteção: o disjuntor pede mais capacidade', queda: 'queda de tensão', fixada: 'fixada pelo projetista',
};

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const enumerar = (itens: string[]) => itens.join('; ');

// ---- O que se sabe do projeto ----

type Contexto = {
  e: EstudoQuadros;
  p: Projeto;
  r: ResultadoNaTela;
  quadros: Quadro[]; // cada um depois do pai
  circuitos: Circuito[]; // na ordem dos quadros
  porTerminar: (alvoId: string, campo: string) => boolean;
};

function contexto(e: EstudoQuadros, resultado?: ResultadoNaTela): Contexto {
  const p = e.projeto;
  const quadros = ordemDosQuadros(p) ?? p.quadros;
  const lugar = new Map(quadros.map((q, i) => [q.id, i]));
  return {
    e, p, r: resultado ?? calcularComRascunhos(p, e.rascunhos), quadros,
    circuitos: [...p.circuitos].sort((a, b) => (lugar.get(a.quadroId) ?? 0) - (lugar.get(b.quadroId) ?? 0)),
    porTerminar: (alvoId, campo) => e.rascunhos[alvoId]?.[campo] !== undefined,
  };
}

// ---- Alimentadores ----

const temTrafo = ({ p }: Contexto) => p.quadros.some((q) => q.transformador);
const comTrafos = ({ quadros }: Contexto) => quadros.filter((q) => q.transformador);
// Como a tela: “antes do transformador TR1 (380 V)”.
const antesDo = ({ p, e }: Contexto, q: Quadro) => `antes do ${nomeDoTrafo(q)} (${tensaoDaEntrada(p, q.id, e.rascunhos)})`;
const depoisDo = ({ p, e }: Contexto, q: Quadro) => `depois do ${nomeDoTrafo(q)} (${tensaoDoBarramento(p, q.id, e.rascunhos)})`;

// Os trechos que chegam a um quadro: com transformador, o do primário e o do secundário, cada um com a sua tensão.
type Lado = {
  quadro: Quadro; alvoId: string; nome: string; trecho: Trecho; r: ResultadoTrecho; lado: 'unico' | 'antes' | 'depois'; situacao: string;
};
function ladosDe(c: Contexto, q: Quadro): Lado[] {
  const { p, r } = c;
  const t = r.quadros[q.id];
  const de = (alvoId: string, nome: string, trecho: Trecho, doTrecho: ResultadoTrecho, lado: Lado['lado']): Lado =>
    ({ quadro: q, alvoId, nome, trecho, r: doTrecho, lado, situacao: situacaoNoAlimentador(p, t, doTrecho).texto });
  if (!q.transformador) return [de(q.id, nomeDoQuadro(q), q.alimentador, t, 'unico')];
  return [
    de(q.id, `${nomeDoQuadro(q)}, ${antesDo(c, q)}`, q.alimentador, t, 'antes'),
    de(alvoDoSecundario(q.id), `${nomeDoQuadro(q)}, ${depoisDo(c, q)}`, q.transformador.secundario, t.secundario!, 'depois'),
  ];
}
const lados = (c: Contexto) => c.quadros.flatMap((q) => ladosDe(c, q));

// ---- Circuitos com transformador antes da carga ----

const comTrafoNoCircuito = ({ circuitos }: Contexto) => circuitos.filter((x) => x.transformador);
const temAlgumTrafo = (c: Contexto) => temTrafo(c) || comTrafoNoCircuito(c).length > 0;

// Os dois trechos de um circuito, cada um com a sua tensão e a sua situação, que não vale pelo circuito inteiro.
type Parte = {
  lado: 'antes' | 'depois'; alvoId: string; nome: string; trecho: Trecho; r: ResultadoTrecho; polos: number; carregados: 2 | 3 | 4;
  fases: string; situacao: string;
};
function partesDe(c: Contexto, x: Circuito): [Parte, Parte] {
  const { p, r, e } = c;
  const t = x.transformador!;
  const doCircuito = r.circuitos[x.id];
  const tensoes = tensoesDoCircuito(p, x, e.rascunhos);
  const monofasico = t.ligacao === 'monofasico';
  const de = (lado: Parte['lado'], dados: Omit<Parte, 'lado' | 'nome' | 'situacao'>): Parte => ({
    ...dados, lado, nome: `${nomeDoAlvo(p, x.id)}, ${lado} do ${nomeDoTrafo(x)} (${tensoes[lado]})`,
    situacao: situacaoNoAlimentador(p, doCircuito, dados.r).texto,
  });
  return [
    de('antes', {
      alvoId: x.id, trecho: x.trecho, r: doCircuito, polos: x.fases.length, fases: [...x.fases].sort().join('') || '–',
      carregados: carregadosDe(x.fases.length, x.comNeutro, x.trecho.neutroCarregado),
    }),
    de('depois', {
      alvoId: alvoDoSecundario(x.id), trecho: t.secundario, r: doCircuito.secundario!,
      polos: polosDepoisDoTrafo(t), fases: monofasico ? (t.comNeutro ? 'F+N' : '2 cond.') : 'ABC',
      carregados: monofasico ? 2 : carregadosDe(3, t.comNeutro, t.secundario.neutroCarregado),
    }),
  ];
}

// Até a carga; “–” enquanto um trecho está por terminar.
function acumuladaNaCarga(c: Contexto, x: Circuito): string {
  const depois = c.r.circuitos[x.id].secundario!;
  return trechoPorAcabar(c.e.rascunhos, x.id) || !depois.dimensionado ? '–' : acumulada(c.p, depois);
}
const totalDoCircuito = (c: Contexto, x: Circuito) =>
  (trechoPorAcabar(c.e.rascunhos, x.id) ? undefined : c.r.circuitos[x.id].quedaTotalPct);
const emPorCento = (v: string) => (v === '–' ? v : `${v}%`);
const limiteDoTotal = (c: Contexto, x: Circuito) => limiteDoConjunto(c.p, c.r.circuitos[x.id], totalDoCircuito(c, x));

const calculadoNoCircuito = ({ r }: Contexto, x: Circuito) => r.circuitos[x.id].trafo!.carregamentoPct > 0;
function acumuladaNaSaida(c: Contexto, x: Circuito): string {
  const { quedaAcumuladaPct } = c.r.circuitos[x.id].trafo!;
  return quedaAcumuladaPct ? formatarContraLimite(quedaAcumuladaPct, QUEDA_TOTAL[c.p.origem]) : '–';
}

// “380/220” ou, no monofásico, a única tensão entre os dois condutores.
function parNoCircuito(c: Contexto, x: Circuito, lado: 'antes' | 'depois'): string {
  const { p, e } = c;
  const texto = tensoesDoCircuito(p, x, e.rascunhos)[lado];
  if (texto === '– V') return '–';
  if (x.transformador!.ligacao === 'monofasico') return texto.replace(' V', '');
  const t = lado === 'antes' ? tensoesDoQuadro(p, x.quadroId) : tensaoDaCarga(p, x);
  return t ? `${paraCampo(t.linha)}/${paraCampo(t.fase)}` : '–';
}

// ---- Conclusão ----

function demandaEmTexto({ r }: Contexto): string {
  const d = r.demanda;
  return d ? `Demanda da instalação: ${formatar(d.instaladaKw, 2)} kW instalados, ${formatar(d.demandaKw, 2)} kW de demanda, `
    + `${formatar(d.demandaKva, 2)} kVA.` : 'A demanda da instalação não foi calculada.';
}

// Recomeçando no secundário, o que a conclusão diz sobre a queda acumulada.
// O recomeço é só dos transformadores entre quadros.
const NAO_NO_CIRCUITO = 'No transformador dentro de um circuito, a contagem não recomeça.';
function recomecoDaQueda(c: Contexto): string {
  const motivo = motivoDoRecomeco(c.p);
  if (!motivo) return '';
  const dentro = comTrafoNoCircuito(c).length > 0;
  return `A queda acumulada abaixo de um transformador${dentro ? ' entre quadros' : ''} é contada a partir do secundário dele, por escolha do projeto; `
    + `a queda até o transformador é suposta compensada pelo tap. ${dentro ? `${NAO_NO_CIRCUITO} ` : ''}Motivo: ${motivo}`;
}

// Os disjuntores analisados, com o nome de quem não atende ou está pendente.
function resumoDoCurto(c: Contexto): string {
  const curto = c.r.curto!;
  const linhas = locaisDoCurto(c).flatMap(([alvo, local]) => (curto.linhas[alvo]
    ? [{ local, classes: verificacoesDe(curto.linhas[alvo]).map((v) => v.classe) }] : []));
  const naoAtendem = linhas.filter((x) => x.classes.includes('nao-atende'));
  const pendentes = linhas.filter((x) => !x.classes.includes('nao-atende') && x.classes.includes('pendente'));
  const atendem = linhas.length - naoAtendem.length - pendentes.length;
  const quantos = contar(linhas.length, 'disjuntor analisado', 'disjuntores analisados');
  const comoEstao = atendem === linhas.length ? (atendem === 1 ? 'atende' : 'todos atendem') : contar(atendem, 'atende', 'atendem');
  const quais = (rotulo: string, lista: typeof linhas) => lista.length > 0 && `${rotulo} no curto-circuito: ${enumerar(lista.map((x) => x.local))}.`;
  return [
    escopoDoCurto(c.p.curto!.verificarDisparo === true),
    // Na conclusão, para quem assina não deixar passar.
    curto.fonte?.estimada && ESTIMADA,
    linhas.length ? `${quantos}: ${comoEstao}.` : 'Nenhum disjuntor foi analisado.',
    quais('NÃO ATENDE', naoAtendem),
    quais('PENDENTE', pendentes),
  ].filter(Boolean).join(' ');
}

// Os avisos do projeto que o relatório leva: os do curto que só dizem o que não se verifica ficam na tela.
const avisosDoRelatorio = ({ p, r, e }: Contexto) => avisosDo(p, r, e.rascunhos).filter((x) => !r.curto?.foraDoRelatorio.includes(x.mensagem));

// Com o curto, o que ele não verifica não se lista: fica a hipótese do condutor de proteção, que é do dimensionamento.
const doDimensionamento = ({ r }: Contexto) => (r.curto ? DA_PROTECAO : AVISO_DIMENSIONAMENTO);

// As linhas que o app só aceita se a montagem cumprir o que ele não vê.
const ressalvas = ({ r }: Contexto) => Object.values(r.curto?.semProtecao ?? {}).map((x) => `Ressalva: ${x[0].toLowerCase()}${x.slice(1)}`);

function rascunho(c: Contexto): string {
  const { p, r } = c;
  const { texto, naoAtendem } = situacaoDoProjeto(p, r);
  const soReserva = c.circuitos.filter((x) => x.cargas.length && x.cargas.every((carga) => carga.reserva));
  const avisos = avisosDoRelatorio(c).length;
  return [
    `Situação do projeto: ${texto}.`,
    demandaEmTexto(c),
    // Com transformador, o alimentador só está dimensionado com os dois trechos.
    `Foram dimensionados ${contar(p.quadros.filter((q) => ladosDe(c, q).every((x) => x.r.dimensionado)).length, 'alimentador', 'alimentadores')} e `
      // Com transformador, o circuito só está dimensionado com os dois trechos.
      + `${contar(p.circuitos.map((x) => r.circuitos[x.id]).filter((x) => x.dimensionado && (!x.secundario || x.secundario.dimensionado)).length,
        'circuito', 'circuitos')}.`,
    texto === 'ATENDE' && `${ressalvas(c).length ? 'Com a ressalva abaixo, os' : 'Todos os'} trechos dimensionados atendem aos critérios verificados: seção mínima, capacidade de condução, `
      + 'coordenação entre corrente de projeto, disjuntor e capacidade do cabo, e queda de tensão'
      + `${temAlgumTrafo(c) ? ', além da capacidade de cada transformador' : ''}${r.curto ? `, e, nos disjuntores analisados, à capacidade de interrupção${p.curto!.verificarDisparo ? ' e ao disparo no fim da linha' : ''}` : ''}. Não cumprir a meta de queda `
      + 'dos alimentadores só gera aviso; o que se exige é o limite de cada circuito e o total.',
    naoAtendem.length > 0 && `Não atendem aos critérios: ${enumerar(naoAtendem.map((id) => nomeDoAlvo(p, id)))}.`,
    r.pendencias.length > 0 && `Há ${contar(r.pendencias.length, 'pendência, listada', 'pendências, listadas')} em Pendências e avisos.`
      + `${texto.includes('PENDÊNCIAS') ? ' O que depende de um dado que falta não está verificado.' : ''}`,
    texto === 'SEM RESULTADO' && 'Nada há a afirmar sobre a conformidade do projeto.',
    soReserva.length > 0 && `Só com cargas de reserva, sem dimensionamento: ${enumerar(soReserva.map((x) => nomeDoAlvo(p, x.id)))}.`,
    avisos > 0 && `Há ${contar(avisos, 'aviso', 'avisos')} a conferir, em Pendências e avisos.`,
    recomecoDaQueda(c),
    r.curto && resumoDoCurto(c),
    ...ressalvas(c),
    doDimensionamento(c),
    NAO_VERIFICADO,
  ].filter(Boolean).join('\n');
}

export const conclusaoSugerida = (e: EstudoQuadros): string => rascunho(contexto(e));

// A do usuário sai como foi escrita, entre a situação calculada e o que não se verificou.
function conclusaoDe(c: Contexto): string {
  const escrita = c.e.textos.conclusao.trim();
  if (!escrita) return rascunho(c);
  return [
    `Situação calculada: ${situacaoDoProjeto(c.p, c.r).texto}.`,
    escrita,
    ...[recomecoDaQueda(c), c.r.curto ? resumoDoCurto(c) : '', ...ressalvas(c), doDimensionamento(c), NAO_VERIFICADO].filter((t) => t && !escrita.includes(t)),
  ].join('\n');
}

// O que um texto sobre o projeto pode citar: se mudar, o texto precisa ser conferido.
export function resumoDosResultados(e: EstudoQuadros): string {
  const { p, r } = contexto(e);
  const trafos = trafosDe(p, e.rascunhos, r);
  const dosCircuitos = trafosDosCircuitosDe(p, e.rascunhos, r);
  const comTrecho2 = <T extends TrafoEmitido | TrafoDaCargaEmitido>(
    { secundario: { tipoDisjuntor: _, ...trecho2 }, ...trafo }: T, { trafo: t, secundario: s }: Pick<ResultadoCircuito, 'trafo' | 'secundario'>,
  ) => {
    const d = s!.dimensionado;
    return [trafo, trecho2, t!.pendencias, s!.ib, s!.quedaAcumuladaPct, d && [d.secao, d.in, d.iz], s!.pendencias];
  };
  return JSON.stringify([
    situacaoDoProjeto(p, r).texto, r.demanda?.demandaKva,
    [...p.quadros.map((x) => [x.nome, r.quadros[x.id]]), ...p.circuitos.map((x) => [x.nome, r.circuitos[x.id]])]
      .map(([nome, t]) => {
        const { ib, quedaAcumuladaPct, dimensionado: d, pendencias } = t as ResultadoTrecho;
        return [nome, ib, quedaAcumuladaPct, d && [d.secao, d.in, d.iz], pendencias];
      }),
    // Do transformador e do trecho depois dele, também os dados: o texto pode citar a placa.
    ...(trafos.length ? [p.recomecarNoTransformador?.motivo.trim(), trafos.map((x) => comTrecho2(x, r.quadros[x.quadroId]))] : []),
    ...(dosCircuitos.length ? [dosCircuitos.map((x) => comTrecho2(x, r.circuitos[x.circuitoId]))] : []),
    ...(r.curto ? [[r.curto.origem, r.curto.quadros, Object.entries(r.curto.linhas).map(([alvo, x]) =>
      [alvo, x.noInicio.maxima, x.minimaNoFim, x.linha?.nome, verificacoesDe(x).map((v) => v.texto)])]] : []),
  ]);
}

// ---- Células ----

function cabos(c: Contexto, alvoId: string, t: Trecho, r: ResultadoTrecho): string[] {
  const d = r.dimensionado;
  const secao = t.secao !== null
    ? `${Number.isFinite(t.condutoresPorFase) && !c.porTerminar(alvoId, 'condutoresPorFase') ? porFase(t, t.secao) : paraCampo(t.secao)} (fixada)`
    : d ? porFase(t, d.secao) : '–';
  return [
    c.porTerminar(alvoId, 'comprimento') || t.comprimento === null ? '–' : paraCampo(t.comprimento),
    t.origemCabo.trim() || '–', secao,
    !d ? '–' : d.neutro === null ? 'não há' : porFase(t, d.neutro),
    d ? porFase(t, d.terra) : '–',
  ];
}

function protecao(p: Projeto, t: Trecho, polos: number, r: ResultadoTrecho, situacao = situacaoDoTrecho(p, r).texto): string[] {
  const d = r.dimensionado;
  const corrente = t.disjuntor ?? d?.in;
  const eletroduto = t.eletroduto.trim();
  const circuitos = r.circuitosNoEletroduto ? `${r.circuitosNoEletroduto} circ.` : '';
  return [
    corrente === undefined ? '–' : `${paraCampo(corrente)}${r.curto?.disjuntor?.curva === null ? '' : `, ${t.curva}`}, ${polos}P${t.disjuntor === null ? '' : ' (fixado)'}`,
    d ? formatarContraLimite(d.iz, d.in) : '–',
    eletroduto ? `${eletroduto}${circuitos && ` (${circuitos})`}` : circuitos || '–',
    quedaDoTrecho(r), acumulada(p, r), situacao,
  ];
}

const tabela = (titulo: string, colunas: string[], linhas: string[][], proporcoes: number[]): Bloco =>
  ({ tabela: { titulo, colunas, linhas, proporcoes, compacta: true } satisfies Tabela });

const DE_CABO = ['Compr. (m)', 'Cabo', 'Seção (mm²)', 'Neutro (mm²)', 'Terra (mm²)'];
const DE_PROTECAO = ['Disjuntor (In, curva, polos)', 'Iz (A)', 'Eletroduto', 'Queda (%)', 'Queda acum. (%)', 'Situação'];

function aDistribuir({ p }: Contexto): Bloco[] {
  const nota = notaADistribuir(p);
  return nota ? [{ texto: nota }] : [];
}

// O disjuntor geral dos quadros ligados a outro; com transformador, o do trecho depois dele.
function entradaDoQuadro(c: Contexto, q: Quadro): Bloco[] {
  const { r } = c;
  if (q.transformador) {
    const d = r.quadros[q.id].secundario!.dimensionado;
    const dele = d ? `de ${paraCampo(d.in)} A` : 'não calculado';
    return [{ texto: `${nomeDoQuadro(q)}: disjuntor geral na entrada ${dele}, 3 polos, no trecho ${depoisDo(c, q)}.` }];
  }
  if (q.paiId === null) return [];
  const geral = geralDoQuadro(q, r.quadros[q.id]);
  const dele = geral && (geral.corrente === null ? '–' : `${paraCampo(geral.corrente)} A`);
  return [{ texto: `${nomeDoQuadro(q)}: ${geral ? `disjuntor geral na entrada de ${dele}, 3 polos` : 'sem disjuntor geral na entrada'}.` }];
}

// Cada quadro em duas tabelas, as duas com o nº e o nome.
function quadrosECircuitos(c: Contexto): Bloco[] {
  const { p, r } = c;
  const demandaKva = (q: Quadro) => casas(r.quadros[q.id].demanda?.demandaKva ?? NaN);
  const pai = (q: Quadro) => p.quadros.find((x) => x.id === q.paiId);
  return [
    { texto: 'Corrente em ampères, seções em mm². Cada quadro sai em duas tabelas: cargas e cabos; proteção e queda de tensão. '
      + '“–” é o que não foi calculado.' },
    tabela('Alimentadores: demanda e cabos',
      ['Quadro', 'Origem', 'Demanda (kVA)', 'Ib (A)', ...DE_CABO],
      lados(c).map((x) => {
        const doPai = pai(x.quadro);
        const origem = x.lado === 'depois' ? nomeDoTrafo(x.quadro) : doPai ? nomeDoQuadro(doPai) : 'Origem da instalação';
        // A demanda é a do barramento: fica no trecho que chega a ele.
        return [x.nome, origem, x.lado === 'antes' ? '' : demandaKva(x.quadro), correnteDe(x.r), ...cabos(c, x.alvoId, x.trecho, x.r)];
      }),
      [12, 12, 9, 8, 7, 26, 9, 8, 8]),
    tabela('Alimentadores: proteção e queda',
      ['Quadro', ...DE_PROTECAO],
      lados(c).map((x) => [x.nome, ...protecao(p, x.trecho, 3, x.r, x.situacao)]),
      [16, 16, 8, 16, 9, 10, 13]),
    ...aDistribuir(c),
    ...c.quadros.flatMap((q): Bloco[] => {
      const entrada = entradaDoQuadro(c, q);
      const circuitos = c.circuitos.filter((x) => x.quadroId === q.id);
      // Os quadros ligados direto neste são saídas dele: entram depois dos circuitos, com os números do alimentador.
      const abaixo = p.quadros.filter((x) => x.paiId === q.id);
      if (!circuitos.length && !abaixo.length) return [...entrada, { texto: `${nomeDoQuadro(q)}: sem circuitos.` }];
      const semValor = cargasPorTerminar(c.e.rascunhos);
      const nome = (x: Circuito) => [x.numero.trim() || '–', x.nome.trim() || '–'];
      // Com transformador antes da carga, uma linha por trecho, cada um com o lado e a tensão no nome.
      const nomeNoLado = (x: Circuito, { lado }: Parte) => [x.numero.trim() || '–',
        `${x.nome.trim() || '–'}, ${lado} do ${nomeDoTrafo(x)} (${tensoesDoCircuito(p, x, c.e.rascunhos)[lado]})`];
      return [
        ...entrada,
        tabela(`${nomeDoQuadro(q)}: cargas e cabos`,
          ['Nº', 'Circuito', 'Carga (W)', 'FP', 'Fases', 'Ib (A)', ...DE_CABO],
          [...circuitos.flatMap((x) => {
            const soReserva = x.cargas.length > 0 && x.cargas.every((carga) => carga.reserva);
            const potencia = potenciaDoCircuito(x, semValor);
            const daCarga = [soReserva ? 'só reserva' : potencia ? formatar(potencia.w, 0) : '–', potencia ? formatar(potencia.fp, 2) : '–'];
            if (!x.transformador) {
              return [[...nome(x), ...daCarga, [...x.fases].sort().join('') || '–', correnteDe(r.circuitos[x.id]),
                ...cabos(c, x.id, x.trecho, r.circuitos[x.id])]];
            }
            // A carga fica no trecho que chega a ela.
            return partesDe(c, x).map((y) => [...nomeNoLado(x, y), ...(y.lado === 'depois' ? daCarga : ['', '']), y.fases, correnteDe(y.r),
              ...cabos(c, y.alvoId, y.trecho, y.r)]);
          }), ...abaixo.map((x) => {
            const instalada = potenciaDoQuadro(p, x.id, semValor);
            return ['', `Quadro ${nomeDoQuadro(x)}${x.transformador ? `, ${antesDo(c, x)}` : ''}`, instalada ? formatar(instalada.kw * 1000, 0) : motivoForaDaDemanda(p, x.id)?.split(':')[0] ?? '–',
              instalada ? formatar(instalada.fp, 2) : '–', 'ABC', correnteDe(r.quadros[x.id]), ...cabos(c, x.id, x.alimentador, r.quadros[x.id])];
          })],
          [5, 20, 8, 5, 6, 8, 7, 20, 8, 7, 6]),
        tabela(`${nomeDoQuadro(q)}: proteção e queda`,
          ['Nº', 'Circuito', ...DE_PROTECAO],
          [...circuitos.flatMap((x) => (!x.transformador ? [[...nome(x), ...protecao(p, x.trecho, x.fases.length, r.circuitos[x.id])]]
            : partesDe(c, x).map((y) => {
              const celulas = protecao(p, y.trecho, y.polos, y.r, y.situacao);
              if (y.lado === 'depois') celulas[DE_PROTECAO.indexOf('Queda acum. (%)')] = acumuladaNaCarga(c, x);
              return [...nomeNoLado(x, y), ...celulas];
            }))),
            ...abaixo.map((x) => {
              // A situação é a do quadro inteiro, e não só a do alimentador.
              const { texto, onde } = situacaoDoQuadro(p, r, x.id);
              return ['', `Quadro ${nomeDoQuadro(x)}${x.transformador ? `, ${antesDo(c, x)}` : ''}`, ...protecao(p, x.alimentador, 3, r.quadros[x.id]).slice(0, -1),
                [texto, onde ? `(${onde})` : ondeNoAlimentador(c, x)].filter(Boolean).join(' ')];
            })],
          [5, 22, 15, 8, 14, 9, 10, 13]),
      ];
    }),
  ];
}

// ---- Dados, cargas e demanda ----

function dados(c: Contexto, comDesenho: boolean): Bloco[] {
  const { p, r } = c;
  const d = r.demanda;
  const geral = (campo: string, valor: string) => (c.porTerminar(DO_PROJETO, campo) ? '–' : valor);
  // Os do curto desligado, ou de quem ele não analisa, ficam de fora: o relatório não fala deles.
  const prende = prendeOCurto(c.p);
  const porTerminar = Object.entries(c.e.rascunhos).reduce((n, [alvo, campos]) => n + Object.keys(campos)
    .filter((x) => (comDesenho || !doUnifilar(x)) && (!doCurto(alvo, x) || prende(alvo, x))).length, 0);
  return [
    { tabela: { titulo: 'Resumo', colunas: ['Item', 'Resultado'], proporcoes: [1, 1], linhas: [
      ['Situação do projeto', situacaoDoProjeto(p, r).texto],
      ['Potência instalada (kW)', d ? formatar(d.instaladaKw, 2) : '–'],
      ['Demanda (kW)', d ? formatar(d.demandaKw, 2) : '–'],
      ['Demanda (kVA)', d ? formatar(d.demandaKva, 2) : '–'],
      ['Quadros', String(p.quadros.length)],
      ['Circuitos', String(p.circuitos.length)],
      ['Pendências', String(r.pendencias.length)],
      ...(porTerminar ? [['Campos por terminar', String(porTerminar)]] : []),
    ] } },
    { tabela: { titulo: 'Dados gerais', colunas: ['Item', 'Dado'], proporcoes: [1, 1], linhas: [
      [`Tensão de linha${temTrafo(c) ? ' na origem' : ''}`, geral('tensaoLinha', `${paraCampo(p.tensaoLinha)} V`)],
      [`Tensão de fase${temTrafo(c) ? ' na origem' : ''}`, geral('tensaoFase', `${paraCampo(p.tensaoFase)} V`)],
      ['Origem da instalação', ORIGENS[p.origem] ?? '–'],
      ['Queda de tensão já acumulada na origem', geral('quedaInicialPct', `${paraCampo(p.quedaInicialPct)}%`)],
      ['Atividade', ATIVIDADES[p.atividade] ?? '–'],
      ['Disjuntores disponíveis (A)', geral('disjuntores', p.disjuntores.map(paraCampo).join(', '))],
      ['Desconsiderar circuitos pouco carregados', p.desprezarLeves ? 'Sim' : 'Não'],
    ] } },
  ];
}

function cargas(c: Contexto): Bloco[] {
  const semValor = cargasPorTerminar(c.e.rascunhos);
  const semQuantidade = new Set([...semValor].filter((id) => c.porTerminar(id, 'quantidade')));
  const semRendimento = new Set([...semValor].filter((id) => c.porTerminar(id, 'rendimento')));
  const linhas = relacaoDeCarga(c.p, semValor, semQuantidade, semRendimento);
  const corpo = (quais: typeof linhas) => quais.map((x) => [
    ROTULOS_DE_CARGA[x.tipo] ?? '–', `${x.descricao || '–'}${x.cv ? ` (${x.cv} cv)` : ''} ${textoDoRendimento(x)}`.trim(),
    Number.isFinite(x.quantidade) ? String(x.quantidade) : '–', casas(x.kw),
  ]);
  const ativas = linhas.filter((x) => !x.reserva);
  const reservas = linhas.filter((x) => x.reserva);
  return [
    ativas.length
      ? { tabela: { titulo: 'Relação de carga', colunas: ['Tipo', 'Descrição', 'Quantidade', 'Instalada (kW)'], linhas: corpo(ativas), proporcoes: [3, 4, 2, 2] } }
      : { texto: 'Nenhuma carga lançada.' },
    ...(reservas.length ? [{ tabela: {
      titulo: 'Aparelhos de reserva, fora da demanda', colunas: ['Tipo', 'Descrição', 'Reservas', 'Instalada (kW)'],
      linhas: corpo(reservas), proporcoes: [3, 4, 2, 2],
    } }] : []),
    ...(c.p.aDistribuir.length ? [{ texto: `${contar(c.p.aDistribuir.length, 'carga', 'cargas')} ainda sem circuito: `
      + 'contam na demanda da instalação, mas não nos alimentadores.' }] : []),
  ];
}

// Os fatores alterados de cada quadro, e os das cargas específicas abaixo dele, ao lado do que a tabela dá para ele.
function fatoresPorAlimentador(c: Contexto): Bloco[] {
  const daTabela = ({ fator, fatorTabela, faixaTabela }: ParcelaDemanda) => {
    const media = parComparado(fator, fatorTabela, 1e-9).b;
    return faixaTabela ? `${formatar(faixaTabela[0], 2)} a ${formatar(faixaTabela[1], 2)} (média ${media})` : media;
  };
  const linhas = c.quadros.flatMap((q) => (c.r.quadros[q.id].demanda?.parcelas ?? [])
    .filter((x) => x.motivo !== undefined)
    .map((x) => [nomeDoQuadro(q), x.descricao || 'Carga específica', daTabela(x), paraCampo(x.fator), x.motivo!]));
  const correntes = c.quadros.flatMap((q) => {
    const { ib, ibDaTabela } = c.r.quadros[q.id];
    if (ibDaTabela === undefined) return [];
    const par = parComparado(ib, ibDaTabela, 1e-9);
    return [[`${nomeDoQuadro(q)}${q.transformador ? `, ${antesDo(c, q)}` : ''}`, par.a, par.b]];
  });
  return [
    ...(linhas.length ? [{ tabela: {
      titulo: 'Fatores alterados em cada alimentador', compacta: true, proporcoes: [12, 28, 16, 12, 32],
      colunas: ['Quadro', 'Parcela', 'Fator da tabela do quadro', 'Fator usado', 'Motivo'], linhas,
    } }] : []),
    ...(correntes.length ? [{ tabela: {
      titulo: 'Corrente de cada alimentador com e sem os fatores alterados', compacta: true, proporcoes: [2, 3, 3],
      colunas: ['Quadro', 'Ib com os fatores alterados (A)', 'Ib só com os fatores da tabela (A)'], linhas: correntes,
    } }] : []),
  ];
}

function demandas(c: Contexto): Bloco[] {
  const { p, r } = c;
  const d = r.demanda;
  // Um fator alterado sai como foi digitado, com o motivo.
  const parcelas: Bloco[] = !d ? [{ texto: 'Demanda não calculada: veja as pendências.' }]
    : !d.parcelas.length ? [{ texto: 'Sem cargas, não há parcelas de demanda.' }] : [
      { tabela: {
        titulo: 'Demanda da instalação', compacta: true, proporcoes: [20, 6, 10, 9, 9, 10, 18, 18],
        colunas: ['Parcela', 'Qtd', 'Instalada (kW)', 'Fator da tabela', 'Fator usado', 'Demanda (kW)', 'Motivo da alteração', 'Fonte'],
        linhas: d.parcelas.map((x) => [
          x.descricao || 'Carga específica', String(x.quantidade), formatar(x.instaladaKw, 2), formatar(x.fatorTabela, 2),
          x.motivo === undefined ? formatar(x.fator, 2) : paraCampo(x.fator), formatar(x.demandaKw, 2), x.motivo ?? '–', x.fonte,
        ]),
      } },
      ...(d.parcelas.some((x) => x.motivo !== undefined && !x.id.startsWith(ESPECIFICO)) ? [{ texto: 'Os fatores alterados '
        + 'desta tabela valem só para a demanda total da instalação. Cada alimentador usa os da tabela para as cargas abaixo '
        + 'dele, ou os alterados no próprio quadro.' }] : []),
      { texto: `Demanda total: ${formatar(d.demandaKw, 2)} kW / 0,92 = ${formatar(d.demandaKva, 2)} kVA.` },
    ];
  return [
    ...parcelas,
    { tabela: {
      titulo: 'Demanda de cada alimentador', compacta: true, proporcoes: [16, 11, 11, 11, 11, 10, 22],
      colunas: ['Quadro', 'Instalada (kW)', 'Demanda (kW)', 'Demanda (kVA)', 'Fator médio das tabelas', 'Fator usado', 'Motivo da alteração'],
      linhas: c.quadros.map((q) => {
        const x = r.quadros[q.id].demanda;
        if (!x || !(x.instaladaKw > 0)) return [nomeDoQuadro(q), '–', '–', '–', '–', '–', '–'];
        return [
          nomeDoQuadro(q), formatar(x.instaladaKw, 2), formatar(x.demandaKw, 2), formatar(x.demandaKva, 2),
          // Com o fator do quadro, o da tabela é o que as cargas teriam sem ele.
          formatar(fatorDaTabela(x), 2),
          q.ajuste ? paraCampo(q.ajuste.fator) : formatar(x.demandaKw / x.instaladaKw, 2),
          q.ajuste?.motivo ?? (x.parcelas.some((y) => y.motivo !== undefined) ? 'por parcela, abaixo' : '–'),
        ];
      }),
    } },
    ...fatoresPorAlimentador(c),
    ...(p.quadros.some((q) => q.reservaPct > 0) ? [{ texto: 'A reserva para crescimento de cada quadro entra na corrente do '
      + 'alimentador dele, não na demanda desta tabela.' }] : []),
    ...(temAlgumTrafo(c) ? [{ texto: 'As perdas dos transformadores não estão na demanda destas tabelas: veja a seção Transformadores.' }] : []),
  ];
}

// ---- Transformadores ----

const TIPOS: Record<Transformador['tipo'], string> = { isolador: 'Isolador', auto: 'Autotransformador' };
const LIGACOES: Record<TrafoDaCarga['ligacao'], string> = {
  'triangulo-estrela': 'Triângulo-estrela', 'estrela-estrela': 'Estrela-estrela', monofasico: 'Monofásico',
};
// Como no desenho: sem a conta, “NÃO CALCULADO”.
function situacaoDoTrafoEmTexto({ p, e, r }: Contexto, q: Quadro): string {
  const s = situacaoDoTransformador(p, r, q.id, e.rascunhos);
  return s.classe === 'sem' ? 'NÃO CALCULADO' : s.texto;
}
// Na linha do quadro de cima, que mostra o trecho 1: quando ele atende, onde está o que falha no alimentador.
function ondeNoAlimentador({ p, e, r }: Contexto, q: Quadro): string {
  const { trafo, secundario, ...primeiro } = r.quadros[q.id];
  if (!trafo || situacaoDoTrecho(p, primeiro).classe !== 'atende') return '';
  const falha = ({ classe }: { classe: string }) => classe === 'nao-atende' || classe === 'pendente';
  const onde = [
    falha(situacaoDoTransformador(p, r, q.id, e.rascunhos)) && 'no transformador',
    falha(situacaoDoTrecho(p, secundario!)) && 'depois do transformador',
  ].filter(Boolean).join(' e ');
  return onde && `(${onde})`;
}
const calculado = ({ r }: Contexto, q: Quadro) => r.quadros[q.id].trafo!.carregamentoPct > 0;
// Na saída dele. Recomeçando no secundário, não há o que somar dali para baixo.
function acumuladaNoTrafo(c: Contexto, q: Quadro): string {
  const { quedaAcumuladaPct } = c.r.quadros[q.id].trafo!;
  if (c.p.recomecarNoTransformador?.motivo.trim()) return calculado(c, q) ? 'recomeça' : '–';
  return quedaAcumuladaPct ? formatarContraLimite(quedaAcumuladaPct, QUEDA_TOTAL[c.p.origem]) : '–';
}
function contagemDaQueda(c: Contexto): string {
  const { p } = c;
  // Sem transformador entre quadros, não há o que recomeçar.
  const marcado = temTrafo(c) ? p.recomecarNoTransformador : undefined;
  const motivo = marcado?.motivo.trim();
  const dentro = comTrafoNoCircuito(c).length > 0;
  if (motivo) {
    return `Queda de tensão: a contagem recomeça no secundário de cada transformador${dentro ? ' entre quadros' : ''}. `
      + `${dentro ? `${NAO_NO_CIRCUITO} ` : ''}Motivo: ${motivo}`;
  }
  return `Queda de tensão: somada desde a origem, sem reiniciar no transformador${marcado
    ? ' (o recomeço no secundário foi marcado sem o motivo, e não vale)' : ''}.`;
}

function transformadores(c: Contexto): Bloco[] {
  const { p, r } = c;
  const dentro = comTrafoNoCircuito(c);
  const colunaDoDono = dentro.length ? 'Alimenta' : 'Quadro';
  // O que a placa diz, igual nos dois tipos.
  const daPlaca = (id: string, t: Transformador | TrafoDaCarga, primario: string, secundario: string) => {
    const valor = (campo: 'potencia' | 'impedancia' | 'perdasVazio' | 'perdasTotais') => {
      const v = t[campo];
      return v === null || c.porTerminar(alvoDoTrafo(id), campo) ? '–' : paraCampo(v);
    };
    return [t.nome.trim() || '–', TIPOS[t.tipo] ?? '–', LIGACOES[t.ligacao] ?? '–', valor('potencia'), primario, secundario,
      valor('impedancia'), valor('perdasVazio'), valor('perdasTotais')];
  };
  const placa = [...comTrafos(c).map((q) => {
    const par = (porTerminar: boolean, tensoes: { linha: number; fase: number } | null) =>
      (porTerminar || !tensoes ? '–' : `${paraCampo(tensoes.linha)}/${paraCampo(tensoes.fase)}`);
    return [nomeDoQuadro(q), ...daPlaca(q.id, q.transformador!,
      par(tensaoDaEntrada(p, q.id, c.e.rascunhos) === '– V', tensoesDaEntrada(p, q.id)),
      par(tensaoDoBarramento(p, q.id, c.e.rascunhos) === '– V', tensoesDoQuadro(p, q.id)))];
  }), ...dentro.map((x) => [nomeDoAlvo(p, x.id), ...daPlaca(x.id, x.transformador!, parNoCircuito(c, x, 'antes'), parNoCircuito(c, x, 'depois'))])];
  // As perdas em vazio existem mesmo sem carga.
  const perda = (sim: boolean, v: number) => (sim || v > 0 ? formatar(v, 2) : '–');
  const emTexto = (s: { classe: string; texto: string }) => (s.classe === 'sem' ? 'NÃO CALCULADO' : s.texto);
  const cargaKva = new Map(trafosDosCircuitosDe(p, c.e.rascunhos, r).map((x) => [x.circuitoId, x.cargaKva]));
  return [
    tabela('Transformadores: dados da placa',
      [colunaDoDono, 'Transformador', 'Tipo', 'Ligação', 'Potência (kVA)', 'Primário (V)', 'Secundário (V)', 'Z (%)', 'Perdas em vazio (W)', 'Perdas totais (W)'],
      placa, [14, 11, 14, 13, 9, 9, 9, 6, 8, 8]),
    tabela('Transformadores: resultados',
      [colunaDoDono, dentro.length ? 'Demanda ou carga (kVA)' : 'Demanda (kVA)', 'Carregamento (%)', 'In primário (A)', 'In secundário (A)', 'Perdas (kW)', 'Perdas (kvar)', 'Queda interna (%)',
        'Queda acum. na saída (%)', 'Situação'],
      [...comTrafos(c).map((q) => {
        const { trafo: t, demanda, perdasAbaixo } = r.quadros[q.id];
        const sim = calculado(c, q);
        return [
          nomeDoQuadro(q), sim && demanda ? formatar(demandaNoTrafo(q, demanda, perdasAbaixo), 2) : '–',
          sim ? formatarContraLimite(t!.carregamentoPct, 100) : '–', casas(t!.correnteNominalPrimario), casas(t!.correnteNominalSecundario),
          perda(sim, t!.perdas.kw), perda(sim, t!.perdas.kvar), sim ? formatar(t!.quedaPct, 2) : '–', acumuladaNoTrafo(c, q), situacaoDoTrafoEmTexto(c, q),
        ];
      }), ...dentro.map((x) => {
        const t = r.circuitos[x.id].trafo!;
        const sim = calculadoNoCircuito(c, x);
        return [
          nomeDoAlvo(p, x.id), sim ? casas(cargaKva.get(x.id)!) : '–', sim ? formatarContraLimite(t.carregamentoPct, 100) : '–',
          casas(t.correnteNominalPrimario), casas(t.correnteNominalSecundario), perda(sim, t.perdas.kw), perda(sim, t.perdas.kvar),
          sim ? formatar(t.quedaPct, 2) : '–', acumuladaNaSaida(c, x), emTexto(situacaoDoTransformador(p, r, x.id, c.e.rascunhos)),
        ];
      })], [14, 9, 11, 9, 9, 8, 8, 9, 10, 13]),
    ...(temTrafo(c) ? [
      { texto: 'Demanda: a do quadro, com a reserva para crescimento e as perdas dos transformadores abaixo dele, como se compara com a '
        + 'potência da placa.' },
      { texto: 'Carregamento: a corrente da fase mais carregada do secundário, ou a do maior circuito, sobre a nominal. Por isso pode '
        + 'passar da demanda dividida pela potência.' },
    ] : []),
    ...(dentro.length ? [{ texto: 'Num transformador dentro de um circuito, o que se compara com a potência da placa é a carga: a soma dos '
      + 'kVA das cargas ativas do circuito, sem fator de demanda, e o carregamento é essa soma sobre a potência.' }] : []),
    { texto: contagemDaQueda(c) },
    ...(r.perdas ? [{ texto: `Perdas de todos os transformadores, com a carga que os quadros ligados à origem supõem: `
      + `${formatar(r.perdas.kw, 2)} kW e ${formatar(r.perdas.kvar, 2)} kvar. Pode passar da soma das perdas de cada um. Entram nas `
      + `correntes dos ${dentro.length ? 'circuitos e dos ' : ''}alimentadores acima.` }] : []),
  ];
}

// ---- Diagrama unifilar ----

export type Imagem = { nome: string; bytes: Uint8Array };

function diagramaUnifilar(c: Contexto, imagens: Imagem[]): Bloco[] {
  const porTerminar = unifilarPorTerminar(c.p, c.e.rascunhos);
  return [
    ...imagens.map((imagem) => ({ imagem })),
    ...(porTerminar.length ? [{ subtitulo: 'Campos do desenho por terminar, que saem como “–”' }, { topicos: porTerminar }] : []),
  ];
}

// ---- Árvore, fases e quedas ----

function arvore(c: Contexto): Bloco[] {
  const { p, r } = c;
  const nivel = new Map<string, number>();
  for (const q of c.quadros) nivel.set(q.id, q.paiId === null ? 0 : (nivel.get(q.paiId) ?? 0) + 1);
  const aoLado = temTrafo(c) ? tensoesAoLado(p, c.e.rascunhos) : () => '';
  return [{ tabela: {
    titulo: 'Árvore de quadros', compacta: true, proporcoes: [22, 14, 10, 11, 9, 11, 10, 13],
    colunas: ['Quadro', 'Local', 'Reserva (%)', 'Demanda (kVA)', 'Ib (A)', 'Disjuntor (A)', 'Queda acum. (%)', 'Situação'],
    linhas: c.quadros.map((q) => {
      // O barramento do quadro: com transformador, os números são os do trecho depois dele.
      const t = r.quadros[q.id].secundario ?? r.quadros[q.id];
      const { demanda } = r.quadros[q.id];
      const n = nivel.get(q.id)!;
      return [
        `${n ? `${'\u00a0\u00a0\u00a0'.repeat(n - 1)}└ ` : ''}${nomeDoQuadro(q)}${aoLado(q.id)}`, q.local.trim() || '–',
        c.porTerminar(q.id, 'reservaPct') ? '–' : paraCampo(q.reservaPct), casas(demanda?.demandaKva ?? NaN), casas(t.ib),
        t.dimensionado ? paraCampo(t.dimensionado.in) : '–', acumulada(p, t),
        situacaoDoQuadro(p, r, q.id).texto,
      ];
    }),
  } }, { texto: 'A situação de um quadro junta o alimentador, os circuitos dele e o que está abaixo dele.' }, ...aDistribuir(c)];
}

// As perdas que entraram nas correntes, para a soma se refazer pela página.
function perdasNasCorrentes(c: Contexto): Bloco[] {
  const ditas = c.quadros.flatMap((q) => {
    const { perdasAbaixo, trafo } = c.r.quadros[q.id];
    return [
      ...(perdasAbaixo ? [`${nomeDoQuadro(q)}, ${emPerdas(perdasAbaixo)}, dos transformadores abaixo`] : []),
      ...(trafo && calculado(c, q) ? [`${nomeDoQuadro(q)}, antes do ${nomeDoTrafo(q)}, ${emPerdas(trafo.perdas)}, dele`] : []),
    ];
  });
  return ditas.length ? [{ texto: `Perdas somadas às correntes: ${ditas.join('; ')}.` }] : [];
}

function fases(c: Contexto): Bloco[] {
  const linha = (nome: string, f: Record<'A' | 'B' | 'C', number> | undefined, desequilibrio?: number) => {
    const calculada = f !== undefined && f.A + f.B + f.C > 0;
    // Sem `desequilibrio`, a coluna não se aplica: fica vazia.
    return [nome, ...(['A', 'B', 'C'] as const).map((x) => (calculada ? formatar(f[x], 2) : '–')),
      desequilibrio === undefined ? '' : calculada ? formatar(desequilibrio, 1) : '–'];
  };
  return [{ tabela: {
    titulo: 'Correntes por fase nos alimentadores', colunas: ['Quadro', 'Fase A (A)', 'Fase B (A)', 'Fase C (A)', 'Desequilíbrio (%)'],
    proporcoes: [3, 2, 2, 2, 2],
    linhas: c.quadros.flatMap((q) => {
      const { correntePorFase, desequilibrioPct, correntePorFaseNoPrimario } = c.r.quadros[q.id];
      if (!q.transformador) return [linha(nomeDoQuadro(q), correntePorFase, desequilibrioPct)];
      return [
        linha(`${nomeDoQuadro(q)}, ${antesDo(c, q)}`, correntePorFaseNoPrimario),
        linha(`${nomeDoQuadro(q)}, ${depoisDo(c, q)}`, correntePorFase, desequilibrioPct),
      ];
    }),
  } }, { texto: `Com a demanda e a reserva para crescimento${temTrafo(c) ? '; antes de um transformador, com as perdas dele' : ''}`
    + `${comTrafoNoCircuito(c).length ? '; com as perdas dos transformadores dentro dos circuitos, nas fases de cada um' : ''}.` },
  ...perdasNasCorrentes(c), ...aDistribuir(c)];
}

function quedas(c: Contexto): Bloco[] {
  const { p, r } = c;
  const dentro = comTrafoNoCircuito(c).length > 0;
  const linha = (nome: string, monofasico: boolean, t: ResultadoTrecho) => {
    const calculo = t.dimensionado?.calculo;
    const limite = limiteDoTrecho(t);
    return [
      nome,
      !calculo ? '–' : monofasico || calculo.faseNeutro ? 'fase-neutro' : 'entre fases',
      calculo ? formatar(Math.abs(calculo.quedaV), 2) : '–', calculo ? formatar(calculo.tensaoCarga, 2) : '–',
      quedaDoTrecho(t), limite === undefined ? '–' : formatar(limite, 2), acumulada(p, t),
    ];
  };
  // O limite é da soma: os trechos saem sem a parte que o cálculo deu a cada um.
  const doCircuito = (x: Circuito): string[][] => {
    if (!x.transformador) return [linha(nomeDoAlvo(p, x.id), x.fases.length === 1, r.circuitos[x.id])];
    const [antes, depois] = partesDe(c, x).map((y) => {
      const celulas = linha(y.nome, y.polos === 1, y.r);
      const d = y.r.dimensionado;
      if (d && y.lado === 'depois' && y.fases === '2 cond.') celulas[1] = 'entre condutores';
      celulas[4] = d ? formatar(Math.abs(y.r.quedaPct), 2) : '–';
      celulas[5] = '–';
      if (y.lado === 'depois') celulas[6] = acumuladaNaCarga(c, x);
      return celulas;
    });
    const interna = calculadoNoCircuito(c, x) ? formatar(r.circuitos[x.id].trafo!.quedaPct, 2) : '–';
    const limite = limiteDoTotal(c, x);
    // Menor que o do circuito, de onde vem.
    const deOnde = limite.texto === `limite ${QUEDA_TERMINAL}%` ? '' : ` (${limite.texto})`;
    return [
      antes,
      [`Queda interna do ${nomeDoTrafo(x)} de ${nomeDoAlvo(p, x.id)}`, '', '', '', interna, '', acumuladaNaSaida(c, x)],
      depois,
      [`Total do circuito ${nomeDoAlvo(p, x.id)}${deOnde}`, '', '', '', limite.total, limite.numero, acumuladaNaCarga(c, x)],
    ];
  };
  return [
    { texto: `Limite de cada circuito terminal: ${QUEDA_TERMINAL}%, ou o que sobrar do total. Total desde a origem`
      + `${motivoDoRecomeco(p) ? ` ou, abaixo de um transformador${dentro ? ' entre quadros' : ''}, desde o secundário dele` : ''}: `
      + `${QUEDA_TOTAL[p.origem]}%. Nos alimentadores, a coluna traz a meta, que só gera aviso.` },
    ...(temTrafo(c) ? [{ texto: contagemDaQueda(c) }] : []),
    ...(dentro ? [{ texto: `Num circuito com transformador antes da carga, o limite de ${QUEDA_TERMINAL}%, ou o que sobrar do total, é `
      + 'o da soma do trecho antes dele, da queda interna e do trecho depois dele, cada um sobre a própria tensão nominal. A acumulada vai até a carga; a '
      + 'contagem não recomeça no secundário dele.' }] : []),
    { tabela: {
      titulo: 'Queda de tensão por trecho e acumulada', compacta: true, proporcoes: [30, 13, 9, 11, 10, 10, 11],
      colunas: ['Trecho', 'Referência', 'ΔV (V)', dentro ? 'Tensão no fim do trecho (V)' : 'Tensão na carga (V)', 'Queda (%)', 'Limite ou meta (%)', 'Acumulada (%)'],
      linhas: [
        ...c.quadros.flatMap((q) => {
          const [primeiro, depois] = ladosDe(c, q).map((x) => linha(`Alimentador de ${x.nome}`, false, x.r));
          if (!depois) return [primeiro];
          const interna = calculado(c, q) ? formatar(r.quadros[q.id].trafo!.quedaPct, 2) : '–';
          return [primeiro, [`Queda interna do ${nomeDoTrafo(q)} de ${nomeDoQuadro(q)}`, '', '', '', interna, '', acumuladaNoTrafo(c, q)], depois];
        }),
        ...c.circuitos.flatMap(doCircuito),
      ],
    } },
  ];
}

function pendenciasEAvisos(c: Contexto): Bloco[] {
  const { p, r } = c;
  const lista = (titulo: string, coluna: string, itens: { alvoId: string | null; mensagem: string }[], nenhum: string): Bloco[] => [
    itens.length ? { tabela: {
      titulo, colunas: ['Onde', coluna], proporcoes: [1, 3],
      linhas: itens.map(({ alvoId, mensagem }) => [`${nomeDoAlvo(p, alvoId)}${ladoNaLista(p, r, alvoId, mensagem)}`, mensagem]),
    } } : { texto: nenhum },
  ];
  return [
    ...lista('Pendências', 'Pendência', r.pendencias, 'Nenhuma pendência.'),
    ...lista('Avisos', 'Aviso', avisosDoRelatorio(c), 'Nenhum aviso.'),
  ];
}

// ---- Memória ----

// Da demanda por fase ao Ib: a maior das três, ou o que o cálculo disse que passa delas. Sem transformador no quadro
// nem abaixo, só pode ser o piso: a corrente do maior circuito ou quadro ligado diretamente.
// Com transformador, cada lado tem as suas correntes: antes dele, as do primário.
const emPerdas = ({ kw, kvar }: { kw: number; kvar: number }) => `${formatar(kw, 2)} kW e ${formatar(kvar, 2)} kvar`;
function passoDoIb(c: Contexto, { quadro: q, lado, r: t }: Lado): Passo {
  const { p, r } = c;
  const doQuadro = r.quadros[q.id];
  const { correntePorFase, correntePorFaseNoPrimario, perdasAbaixo, trafo } = doQuadro;
  const causa = lado === 'antes' ? doQuadro.causaDoIbNoPrimario : doQuadro.causaDoIb;
  const { A, B, C } = lado === 'antes' ? correntePorFaseNoPrimario! : correntePorFase;
  const maior = Math.max(A, B, C);
  const diretos = lado === 'antes' ? [] : [
    ...p.circuitos.filter((x) => x.quadroId === q.id).map((x) => ({ id: x.id, nome: nomeDoAlvo(p, x.id), ib: r.circuitos[x.id].ib })),
    ...p.quadros.filter((x) => x.paiId === q.id).map((x) => ({ id: x.id, nome: `o alimentador de ${nomeDoQuadro(x)}`, ib: r.quadros[x.id].ib })),
  ];
  const piso = !(t.ib > maior) ? undefined
    : !causa ? diretos.find((x) => x.ib === t.ib)
      : causa.tipo !== 'demanda' && causa.tipo !== 'grupo' && !causa.sozinho ? diretos.find((x) => x.id === causa.id) : undefined;
  const passa = !piso && t.ib > maior * (1 + 1e-9);
  const sozinho = passa && causa && causa.tipo !== 'demanda' && causa.tipo !== 'grupo' ? causa : undefined;
  const grupo = passa && causa?.tipo === 'grupo';
  const comPerdas = [perdasAbaixo, lado === 'antes' ? trafo!.perdas : undefined].some((x) => x && (x.kw > 0 || x.kvar > 0));
  const mais = (final: 'o' | 'a') => (comPerdas ? `, somad${final} às perdas escritas acima` : '');
  // Com transformadores dentro de circuitos, o que entra num caso ligado sozinho não são as perdas escritas acima.
  const doSozinho = (alvo: { tipo: 'circuito' | 'quadro'; id: string }) => {
    const quais = perdasDoSozinho(p, q.id, alvo, lado === 'antes');
    return quais ? textoDasPerdas(quais, alvo.tipo, 'word') : mais(alvo.tipo === 'circuito' ? 'o' : 'a');
  };
  const [termo, motivo] = piso
    ? ['Ipiso', `Vale o piso: a corrente de ${piso.nome}, o maior circuito ou quadro ligado diretamente a este.`]
    : sozinho ? ['Isozinho', `Vale ${sozinho.tipo === 'circuito' ? `${nomeDoAlvo(p, sozinho.id)} ligado sozinho, a plena carga`
      : `a demanda de ${nomeDoAlvo(p, sozinho.id)} ligada sozinha`}${doSozinho(sozinho)} (Isozinho).`]
      : grupo ? ['Ipior', 'Ipior: a pior combinação das cargas depois do transformador, cujo grupo de ligação não é pedido.']
        : [null, lado === 'antes' ? 'Vale a maior das três.' : 'O maior circuito ou quadro ligado diretamente não passa dessas correntes.'];
  const reserva = `com a reserva para crescimento de ${paraCampo(q.reservaPct)}%`;
  const abaixo = perdasAbaixo ? `as perdas dos transformadores abaixo (${emPerdas(perdasAbaixo)})` : '';
  const fases = lado === 'antes'
    ? `IA, IB e IC: correntes por linha do primário, ${antesDo(c, q)}, ${reserva} e as perdas do ${nomeDoTrafo(q)} (${emPerdas(trafo!.perdas)})`
      + `${abaixo && ` e ${abaixo}`}. `
    : `IA, IB e IC: correntes por fase da demanda do quadro, ${reserva}${abaixo && ` e ${abaixo}`}. `;
  return {
    titulo: 'Corrente de projeto do alimentador',
    formula: `Ib = máx(IA; IB; IC${termo ? `; ${termo}` : ''})`,
    substituicao: `Ib = máx(${[A, B, C, ...(termo ? [t.ib] : [])].map(computado).join('; ')})`,
    valor: t.ib, unidade: 'A',
    referencia: fases + motivo,
  };
}

// O transformador: a potência comparada com a placa, as correntes, as perdas e as quedas.
function memoriaDoTrafo(c: Contexto, q: Quadro): Memoria[number] {
  const { r, p, e } = c;
  const { trafo: t, secundario, demanda, perdasAbaixo, ib } = r.quadros[q.id];
  const sim = calculado(c, q);
  const interna = sim ? `${formatar(t!.quedaPct, 2)}%` : '–';
  const acum = acumuladaNoTrafo(c, q);
  const pendencias = t!.pendencias.length ? ` (${t!.pendencias.join(' ').replace(/\.$/, '')})` : '';
  const potencia = q.transformador!.potencia === null || c.porTerminar(alvoDoTrafo(q.id), 'potencia') ? '–' : paraCampo(q.transformador!.potencia);
  const emAmperes = (v: number) => (casas(v) === '–' ? '–' : `${casas(v)} A`);
  return {
    titulo: `${nomeDoTrafo(q).replace(/^t/, 'T')} de ${nomeDoQuadro(q)}`,
    passos: sim ? t!.passos : [],
    verificacao: [
      `Potência de ${potencia} kVA para a demanda de ${sim && demanda ? `${formatar(demandaNoTrafo(q, demanda, perdasAbaixo), 2)} kVA` : '–'}, `
        + 'com a reserva para crescimento e as perdas abaixo.',
      `Corrente do primário (${tensaoDaEntrada(p, q.id, e.rascunhos)}): ${emAmperes(ib)}; do secundário (${tensaoDoBarramento(p, q.id, e.rascunhos)}): `
        + `${emAmperes(secundario!.ib)}.`,
      `Perdas de ${sim || t!.perdas.kw > 0 ? `${formatar(t!.perdas.kw, 2)} kW e ${formatar(t!.perdas.kvar, 2)} kvar` : '–'}; `
        + `queda interna de ${interna}; acumulada na saída: ${acum === 'recomeça' ? 'a contagem recomeça' : acum === '–' ? '–' : `${acum}%`}.`,
      `Situação: ${situacaoDoTrafoEmTexto(c, q)}${pendencias}.`,
    ].join('\n'),
  };
}

// O transformador de um circuito: a carga contra a placa, as correntes, as perdas, a queda do conjunto e a situação.
function memoriaDoTrafoNoCircuito(c: Contexto, x: Circuito): Memoria[number] {
  const { p, r, e } = c;
  const { trafo: t, secundario, ib } = r.circuitos[x.id];
  const sim = calculadoNoCircuito(c, x);
  const tensoes = tensoesDoCircuito(p, x, e.rascunhos);
  const kva = casas(trafosDosCircuitosDe(p, e.rascunhos, r).find((y) => y.circuitoId === x.id)!.cargaKva);
  const potencia = x.transformador!.potencia === null || c.porTerminar(alvoDoTrafo(x.id), 'potencia') ? '–' : paraCampo(x.transformador!.potencia);
  const emAmperes = (v: number) => (casas(v) === '–' ? '–' : `${casas(v)} A`);
  const interna = sim ? formatar(t!.quedaPct, 2) : '–';
  const antes = r.circuitos[x.id].dimensionado ? formatar(Math.abs(r.circuitos[x.id].quedaPct), 2) : '–';
  const depois = secundario!.dimensionado ? formatar(Math.abs(secundario!.quedaPct), 2) : '–';
  const s = situacaoDoTransformador(p, r, x.id, e.rascunhos);
  const pendencias = t!.pendencias.length ? ` (${t!.pendencias.join(' ').replace(/\.$/, '')})` : '';
  return {
    titulo: `${nomeDoTrafo(x).replace(/^t/, 'T')} de ${nomeDoAlvo(p, x.id)}`,
    passos: sim ? t!.passos : [],
    verificacao: [
      `Potência de ${potencia} kVA para a carga de ${sim && kva !== '–' ? `${kva} kVA` : '–'}: a soma dos kVA das cargas ativas, sem `
        + `fator de demanda. Carregamento de ${sim ? `${formatarContraLimite(t!.carregamentoPct, 100)}%` : '–'}.`,
      `Corrente nominal do primário (${tensoes.antes}): ${emAmperes(t!.correnteNominalPrimario)}; do secundário (${tensoes.depois}): `
        + `${emAmperes(t!.correnteNominalSecundario)}.`,
      `Corrente de projeto antes dele, com as perdas: ${emAmperes(ib)}; depois dele: ${emAmperes(secundario!.ib)}.`,
      `Perdas de ${sim || t!.perdas.kw > 0 ? `${formatar(t!.perdas.kw, 2)} kW e ${formatar(t!.perdas.kvar, 2)} kvar` : '–'}; `
        + `queda interna de ${emPorCento(interna)}; acumulada na saída: ${emPorCento(acumuladaNaSaida(c, x))}.`,
      `Queda do circuito: ${emPorCento(antes)} antes, ${emPorCento(interna)} nele e ${emPorCento(depois)} depois, total de `
        + `${emPorCento(limiteDoTotal(c, x).total)}, para o ${limiteDoTotal(c, x).texto.replace('limite ', 'limite de ')}; acumulada até a carga: `
        + `${emPorCento(acumuladaNaCarga(c, x))}.`,
      `Situação do transformador: ${s.classe === 'sem' ? 'NÃO CALCULADO' : s.texto}${pendencias}. Situação do circuito: `
        + `${situacaoDoCircuito(p, r.circuitos[x.id]).texto}.`,
    ].join('\n'),
  };
}

// O disjuntor geral não é um trecho: só o curto o verifica.
function memoriaDoGeral(q: Quadro, curto: CurtoNaLinha | undefined): Memoria[number] | null {
  const { passos, textos } = memoriaDaLinha(curto);
  return passos.length ? { titulo: `Quadro ${nomeDoQuadro(q)}, disjuntor geral`, passos, verificacao: textos.join('\n') } : null;
}

// Um circuito de cada tipo (uso, número de fases e método), o de maior Ib; a completa traz todos. Os com transformador
// saem sempre, como os transformadores entre quadros, mesmo sem dimensionamento.
function circuitosDaMemoria(c: Contexto, completa: boolean): Circuito[] {
  const dimensionados = c.circuitos.filter((x) => !x.transformador && c.r.circuitos[x.id].dimensionado);
  if (completa) return c.circuitos.filter((x) => x.transformador || c.r.circuitos[x.id].dimensionado);
  const maiores = new Map<string, Circuito>();
  for (const x of dimensionados) {
    const tipo = `${x.uso} ${x.fases.length} ${x.trecho.instalacao.metodo}`;
    const outro = maiores.get(tipo);
    if (!outro || c.r.circuitos[x.id].ib > c.r.circuitos[outro.id].ib) maiores.set(tipo, x);
  }
  const escolhidos = new Set(maiores.values());
  return c.circuitos.filter((x) => x.transformador || escolhidos.has(x));
}

function memoria(c: Contexto, completa: boolean): Bloco[] {
  const { p, r } = c;
  const item = (titulo: string, t: ResultadoTrecho, dono: { quadro: Lado } | { circuito: Circuito; parte?: Parte['lado'] }) => {
    const d = t.dimensionado!;
    const criterio = 'quadro' in dono && d.criterio === 'queda' ? 'queda acumulada abaixo do total' : CRITERIOS[d.criterio];
    const parte = 'circuito' in dono ? dono.parte : undefined;
    const situacao = 'quadro' in dono ? dono.quadro.situacao
      : parte ? situacaoNoAlimentador(p, r.circuitos[dono.circuito.id], t).texto : situacaoDoTrecho(p, t).texto;
    const acumulado = 'circuito' in dono && parte === 'depois' ? acumuladaNaCarga(c, dono.circuito) : t.quedaAcumuladaPct ? acumulada(p, t) : '–';
    const curto = memoriaDaLinha(t.curto);
    // O que o curto reprova ou deixa pendente já sai com ele, logo acima.
    const resto = t.pendencias.filter((m) => !verificacoesDe(t.curto).some((v) => v.texto === m));
    return {
      titulo,
      passos: [...('quadro' in dono ? [passoDoIb(c, dono.quadro), ...passosDaMemoria(d, true)]
        // Os motores são a carga: no circuito com transformador, abrem o trecho depois dele.
        : [...(parte === 'antes' ? [] : passosDosMotores(dono.circuito)), ...passosDaMemoria(d, parte !== undefined, parte)]), ...curto.passos],
      verificacao: [
        `Seção de ${paraCampo(d.secao)} mm². Critério: ${criterio}.`,
        `Corrente de projeto de ${correnteDe(t)} A, disjuntor de ${paraCampo(d.in)} A e capacidade do cabo de `
          + `${formatarContraLimite(d.iz, d.in)} A.`,
        `Queda do trecho de ${quedaDoTrecho(t)}%; acumulada ${acumulado === '–' ? 'não calculada' : `de ${acumulado}%`}.`,
        ...(parte === 'antes' ? ['A corrente antes do transformador leva as perdas dele.'] : []),
        ...curto.textos,
        `Situação: ${situacao}${resto.length ? ` (${resto.join(' ').replace(/\.$/, '')})` : ''}.`,
      ].join('\n'),
    };
  };
  const itens = [
    // Antes do transformador, ele e depois dele, nessa ordem; o transformador sai mesmo sem a conta, com o que falta.
    ...c.quadros.flatMap((q) => {
      const [primeiro, depois] = ladosDe(c, q).map((x) => (x.r.dimensionado ? item(`Alimentador de ${x.nome}`, x.r, { quadro: x }) : null));
      const doTrafo = q.transformador ? [primeiro, memoriaDoTrafo(c, q), depois] : [primeiro];
      return [...doTrafo, memoriaDoGeral(q, r.quadros[q.id].curtoDoGeral)].filter((x) => x !== null && x !== undefined);
    }),
    ...circuitosDaMemoria(c, completa).flatMap((x) => {
      if (!x.transformador) return [item(nomeDoAlvo(p, x.id), r.circuitos[x.id], { circuito: x })];
      const [antes, depois] = partesDe(c, x).map((y) => (y.r.dimensionado ? item(y.nome, y.r, { circuito: x, parte: y.lado }) : null));
      return [antes, memoriaDoTrafoNoCircuito(c, x), depois].filter((y) => y !== null);
    }),
  ];
  return [
    { texto: completa ? 'Memória completa: todos os alimentadores e circuitos dimensionados.'
      : 'Os alimentadores e um circuito de cada tipo (uso, número de fases e método de instalação), o de maior corrente. '
        + `Os demais seguem o mesmo procedimento.${comTrafoNoCircuito(c).length ? ' Os com transformador antes da carga saem todos.' : ''}` },
    ...aDistribuir(c),
    itens.length ? { memoria: itens } : { texto: 'Nenhum trecho dimensionado.' },
  ];
}

// ---- Normas, premissas e anexos ----

function dimensionados(c: Contexto) {
  return [
    // Depois de um triângulo-estrela o neutro é outro: o trecho do primário leva só as fases.
    ...lados(c).map((x) => ({
      id: x.alvoId, trecho: x.trecho, r: x.r,
      carregados: x.lado !== 'depois' && !alimentadorComNeutro(x.quadro) ? 3 as const : carregadosDe(3, true, x.trecho.neutroCarregado),
    })),
    ...c.circuitos.flatMap((x) => (x.transformador
      ? partesDe(c, x).map(({ alvoId, trecho, carregados, r }) => ({ id: alvoId, trecho, carregados, r }))
      : [{ id: x.id, trecho: x.trecho, carregados: carregadosDe(x.fases.length, x.comNeutro, x.trecho.neutroCarregado), r: c.r.circuitos[x.id] }])),
  ].filter((x) => x.r.dimensionado);
}

// Os cabos usados, como estão na cópia que o projeto guarda.
function cabosUsados(c: Contexto) {
  const doTrecho = (origem: string, arranjo: string | null, carregados: number, secoes: (number | null)[]) => {
    const dele = arranjo ?? (carregados === 2 ? ARRANJO_AUTOMATICO.dois : ARRANJO_AUTOMATICO.tres);
    return c.p.cabos.filter((x) => chaveDeTexto(x.origem) === chaveDeTexto(origem)
      && chaveDeTexto(x.arranjo) === chaveDeTexto(dele) && secoes.includes(x.secao));
  };
  // Com o curto, também o neutro, que entra na falta fase-neutro, e o cabo até a origem.
  const comCurto = c.r.curto !== undefined;
  const fonte = comCurto && c.p.curto!.fonte.modo === 'transformador' ? c.p.curto!.fonte.cabo : null;
  return [
    ...(fonte ? doTrecho(fonte.origemCabo, fonte.arranjo, 3, [fonte.secao, fonte.neutro]) : []),
    ...dimensionados(c).flatMap(({ trecho, carregados, r }) =>
      doTrecho(trecho.origemCabo, trecho.arranjo, carregados, [r.dimensionado!.secao, ...(comCurto ? [r.dimensionado!.neutro] : [])])),
  ].filter((x, i, todos) => todos.indexOf(x) === i);
}

function anexos(c: Contexto): Tabela[] {
  const usados = cabosUsados(c).sort((a, b) => a.origem.localeCompare(b.origem, 'pt-BR') || a.secao - b.secao
    || a.arranjo.localeCompare(b.arranjo, 'pt-BR'));
  if (!usados.length) return [];
  return [{
    titulo: 'Cabos usados', compacta: true, proporcoes: [19, 17, 8, 9, 9, 9, 10, 19],
    colunas: ['Cabo', 'Arranjo', 'Seção (mm²)', 'R (Ω/km)', 'Tref de R (°C)', 'X (Ω/km)', 'Isolação', 'Fonte'],
    linhas: usados.map((x) => [x.origem || x.nome, x.arranjo || '–', paraCampo(x.secao), paraCampo(x.r), paraCampo(x.tempRef),
      paraCampo(x.x), x.isolacao || '–', x.fonte.trim() || '[preencher]']),
  }];
}

// As tabelas e os itens que a capacidade de algum trecho usou, e o que veio do guia.
function fatores(c: Contexto) {
  return dimensionados(c).flatMap(({ id, r }) => (r.dimensionado!.calculo.ampacidade?.fatores ?? []).map((f) => ({ id, ...f })));
}

function normas(c: Contexto): string[] {
  const usados = fatores(c);
  const daNorma = [...new Set(usados.filter((f) => !doGuia(f.tabela)).map((f) => f.tabela))];
  return [
    `${NORMA}: Tabelas 33 e 36 a 39 (capacidade de condução), 47 (seção mínima), 48 (neutro) e 58 (condutor de proteção)`
      + `${daNorma.length ? `; fatores usados: ${daNorma.join(', ')}` : ''}`,
    'NDU 001, versão 7.0 (novembro de 2024): fatores de demanda',
    ...[...new Set(usados.filter((f) => doGuia(f.tabela)).map((f) => f.tabela))].map((t) =>
      `${t}, que cita a IEC 60364-5-52:2009: usado em ${enumerar(usados.filter((f) => f.tabela === t).map((f) => nomeDoAlvo(c.p, f.id)))}`),
    ...(c.r.curto ? normasDoCurto(c.p) : []),
  ];
}

const PREMISSAS_DO_TRAFO = [
  'Transformador: a demanda do quadro, com a reserva para crescimento e as perdas abaixo, não passa da potência da placa, nem a '
    + 'fase mais carregada passa da corrente nominal do secundário.',
  'A corrente do primário é calculada circuito a circuito. No triângulo-estrela, ela não fica abaixo da calculada com os ângulos; '
    + 'o grupo de ligação não é pedido.',
  'A queda interna sai da resistência (das perdas) e da reatância (da impedância) da placa, com o ângulo de cada carga. Cada trecho '
    + 'tem a queda em % sobre a própria tensão nominal.',
];
const FORA_DO_TRAFO = (comCurto: boolean) => (comCurto ? 'Não se verificam a energização do transformador nem o aterramento do neutro do secundário.'
  : 'Não se verificam a energização do transformador, o aterramento do neutro do secundário nem o curto-circuito.');

const PREMISSAS_DO_TRAFO_NO_CIRCUITO = [
  'Transformador dentro de um circuito: a soma dos kVA das cargas ativas, sem fator de demanda, não passa da potência da placa. O '
    + 'trifásico supõe a carga equilibrada entre as três fases; o monofásico, uma só tensão na carga. As perdas dele entram na '
    + 'corrente do trecho antes dele e nos alimentadores.',
  'O disjuntor do quadro protege o trecho antes do transformador do circuito, e o do secundário, o trecho depois dele: Ib ≤ In ≤ Iz '
    + 'nos dois.',
  `No circuito com transformador, o limite de ${QUEDA_TERMINAL}% (NBR 5410, 6.2.7.2), ou o que sobrar do total, vale para a soma do trecho antes dele, da queda `
    + 'interna e do trecho depois dele, e a contagem desde a origem não recomeça no secundário.',
];

function premissas(c: Contexto): string[] {
  const { p, r } = c;
  const desprezados = [
    ...lados(c).filter((x) => x.r.desprezado).map((x) => x.alvoId),
    ...p.circuitos.flatMap(({ id }) => [
      ...(r.circuitos[id].desprezado ? [id] : []), ...(r.circuitos[id].secundario?.desprezado ? [alvoDoSecundario(id)] : []),
    ]),
  ].map((id) => nomeDoAlvo(p, id));
  return [
    'Demanda pelas tabelas da NDU 001, versão 7.0 (nov/2024); em kVA, a demanda em kW dividida por 0,92. Aparelho de '
      + 'reserva não entra.',
    'Cada circuito usa a potência cheia, sem fator de demanda. Cada alimentador usa a demanda das cargas abaixo dele, '
      + 'na fase mais carregada, com a reserva para crescimento, e nunca menos que o maior circuito ou quadro ligado a ele.',
    ...premissasDoCalculo(p),
    'Somente alimentação trifásica em estrela, com a tensão de linha igual a √3 vezes a de fase.',
    'Num eletroduto com seções espalhadas por mais de três tamanhos consecutivos, a capacidade de todos usa o fator 1/√n '
      + '(NBR 5410, 6.2.5.5.5).',
    'Cabos de 70 °C e de 90 °C no mesmo eletroduto são calculados a 70 °C.',
    'Condutor de proteção pela Tabela 58, na seção comercial igual ou maior que a calculada.',
    `O disjuntor tem um polo por fase do trecho; ${!r.curto ? 'a curva é registrada, não verificada'
      : p.curto!.verificarDisparo ? 'a curva só entra no disparo do curto-circuito' : 'a curva é a escolhida no projeto'}.`,
    'Queda de tensão pela fórmula aproximada com R e X do cabo, a resistência corrigida para a temperatura do condutor.',
    ...(p.desprezarLeves ? ['Circuitos com corrente de até 30% da própria capacidade não contam no agrupamento dos demais '
      + `(NBR 5410, 6.2.5.5.2). Desconsiderados: ${desprezados.length ? enumerar(desprezados) : 'nenhum'}.`] : []),
    ...(temTrafo(c) ? [...PREMISSAS_DO_TRAFO, FORA_DO_TRAFO(r.curto !== undefined)] : []),
    // Sem transformador entre quadros, vão também as duas que servem aos de circuito.
    ...(comTrafoNoCircuito(c).length ? [...PREMISSAS_DO_TRAFO_NO_CIRCUITO, ...(temTrafo(c) ? [] : [...PREMISSAS_DO_TRAFO.slice(2), FORA_DO_TRAFO(r.curto !== undefined)])] : []),
    ...(r.curto ? premissasDoCurto(c, cabosUsados(c)) : []),
  ];
}

// `diagrama`: as folhas do unifilar já em imagem; `resultado`: o mesmo com que elas foram desenhadas.
export function montarConteudo(
  e: EstudoQuadros,
  { memoriaCompleta = false, diagrama, resultado }: { memoriaCompleta?: boolean; diagrama?: Imagem[]; resultado?: ResultadoNaTela } = {},
): ConteudoEmSecoes {
  const c = contexto(e, resultado);
  return {
    titulo: 'Quadros e demanda em baixa tensão',
    objetivo: e.textos.objetivo.trim() || objetivoSugerido(e.projeto),
    normas: normas(c),
    premissas: premissas(c),
    secoes: [
      { titulo: 'Dados da instalação', blocos: dados(c, diagrama !== undefined) },
      { titulo: 'Relação de carga', blocos: cargas(c) },
      { titulo: 'Demanda', blocos: demandas(c) },
      ...(temAlgumTrafo(c) ? [{ titulo: 'Transformadores', deitada: true, blocos: transformadores(c) }] : []),
      { titulo: 'Árvore de quadros', blocos: arvore(c) },
      ...(diagrama ? [{ titulo: 'Diagrama unifilar', deitada: true, blocos: diagramaUnifilar(c, diagrama) }] : []),
      { titulo: 'Quadros e circuitos', deitada: true, blocos: quadrosECircuitos(c) },
      { titulo: 'Correntes por fase', blocos: fases(c) },
      { titulo: 'Quedas acumuladas', blocos: quedas(c) },
      ...(c.r.curto ? [{ titulo: 'Curto-circuito', blocos: secaoDoCurto(c) }] : []),
      { titulo: 'Pendências e avisos', blocos: pendenciasEAvisos(c) },
      { titulo: 'Memória de cálculo', blocos: memoria(c, memoriaCompleta) },
    ],
    conclusao: conclusaoDe(c),
    anexos: anexos(c),
  };
}
