// Miolo do relatório do projeto de quadros. Nenhuma conta é feita aqui: tudo vem de `calcularComRascunhos`.
import type { EstudoQuadros } from '../../estudos/tipos';
import { trafosDe, trafosDosCircuitosDe, type TrafoDaCargaEmitido, type TrafoEmitido } from '../../estudos/trafoEmitido';
import { computado, formatar, formatarContraLimite, paraCampo, parComparado } from '../../nucleo/numeros';
import type { Passo } from '../../nucleo/tipos';
import type { Bloco, ConteudoEmSecoes, Memoria, Tabela } from '../../relatorio/modelo';
import { doGuia, NORMA } from '../ampacidade/calculo';
import { carregadosDe, demandaNoTrafo, fatorDaTabela, QUEDA_TERMINAL, QUEDA_TOTAL, type ResultadoCircuito, type ResultadoTrecho } from './calculo';
import { AVISO_DIMENSIONAMENTO, type Criterio } from './dimensionamento';
import {
  alimentadorComNeutro, alvoDoSecundario, alvoDoTrafo, ARRANJO_AUTOMATICO, chaveDeTexto, motivoDoRecomeco, nomeDoTrafo, ordemDosQuadros, tensoesDaEntrada,
  tensoesDoQuadro, type Circuito, type Projeto, type Quadro, type Transformador, type Trecho,
} from './projeto';
import type { ParcelaDemanda } from './demanda';
import { calcularComRascunhos, DO_PROJETO, doUnifilar, ESPECIFICO, unifilarPorTerminar, type ResultadoNaTela } from './rascunhos';
import {
  acumulada, ATIVIDADES, avisosDo, cargasPorTerminar, casas, correnteDe, limiteDoTrecho, nomeDoAlvo, nomeDoQuadro, notaADistribuir,
  geralDoQuadro, ORIGENS, passosDaMemoria, passosDosMotores, porFase, potenciaDoCircuito, motivoForaDaDemanda, potenciaDoQuadro, premissasDoCalculo, quedaDoTrecho, relacaoDeCarga,
  situacaoDoProjeto, situacaoDoQuadro, situacaoDoTransformador, situacaoDoTrecho, situacaoNoAlimentador, tensaoDaEntrada, tensaoDoBarramento,
  tensoesAoLado, textoDoRendimento, ladoNaLista,
} from './resumo';
import { ROTULOS_DE_CARGA } from './tiposDeCarga';

export { situacaoDoProjeto };

export const OBJETIVO_SUGERIDO =
  'Levantar a relação de carga e a demanda da instalação e dimensionar os alimentadores e os circuitos dos quadros em '
  + 'baixa tensão: seção dos condutores, proteção contra sobrecarga e queda de tensão.';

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

// ---- Conclusão ----

function demandaEmTexto({ r }: Contexto): string {
  const d = r.demanda;
  return d ? `Demanda da instalação: ${formatar(d.instaladaKw, 2)} kW instalados, ${formatar(d.demandaKw, 2)} kW de demanda, `
    + `${formatar(d.demandaKva, 2)} kVA.` : 'A demanda da instalação não foi calculada.';
}

// Recomeçando no secundário, o que a conclusão diz sobre a queda acumulada.
function recomecoDaQueda({ p }: Contexto): string {
  const motivo = motivoDoRecomeco(p);
  return motivo ? 'A queda acumulada abaixo de um transformador é contada a partir do secundário dele, por escolha do projeto; '
    + `a queda até o transformador é suposta compensada pelo tap. Motivo: ${motivo}` : '';
}

function rascunho(c: Contexto): string {
  const { p, r } = c;
  const { texto, naoAtendem } = situacaoDoProjeto(p, r);
  const dimensionados = (ids: { id: string }[], de: Record<string, ResultadoTrecho>) =>
    ids.filter(({ id }) => de[id].dimensionado).length;
  const soReserva = c.circuitos.filter((x) => x.cargas.length && x.cargas.every((carga) => carga.reserva));
  const avisos = avisosDo(p, r, c.e.rascunhos).length;
  return [
    `Situação do projeto: ${texto}.`,
    demandaEmTexto(c),
    // Com transformador, o alimentador só está dimensionado com os dois trechos.
    `Foram dimensionados ${contar(p.quadros.filter((q) => ladosDe(c, q).every((x) => x.r.dimensionado)).length, 'alimentador', 'alimentadores')} e `
      + `${contar(dimensionados(p.circuitos, r.circuitos), 'circuito', 'circuitos')}.`,
    texto === 'ATENDE' && 'Todos os trechos dimensionados atendem aos critérios verificados: seção mínima, capacidade de condução, '
      + 'coordenação entre corrente de projeto, disjuntor e capacidade do cabo, e queda de tensão'
      + `${temTrafo(c) ? ', além da capacidade de cada transformador' : ''}. Não cumprir a meta de queda `
      + 'dos alimentadores só gera aviso; o que se exige é o limite de cada circuito e o total.',
    naoAtendem.length > 0 && `Não atendem aos critérios: ${enumerar(naoAtendem.map((id) => nomeDoAlvo(p, id)))}.`,
    r.pendencias.length > 0 && `Há ${contar(r.pendencias.length, 'pendência', 'pendências')}, listadas em Pendências e avisos.`
      + `${texto.includes('PENDÊNCIAS') ? ' O que depende de um dado que falta não está verificado.' : ''}`,
    texto === 'SEM RESULTADO' && 'Nada há a afirmar sobre a conformidade do projeto.',
    soReserva.length > 0 && `Só com cargas de reserva, sem dimensionamento: ${enumerar(soReserva.map((x) => nomeDoAlvo(p, x.id)))}.`,
    avisos > 0 && `Há ${contar(avisos, 'aviso', 'avisos')} a conferir, em Pendências e avisos.`,
    recomecoDaQueda(c),
    AVISO_DIMENSIONAMENTO,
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
    ...[recomecoDaQueda(c), AVISO_DIMENSIONAMENTO, NAO_VERIFICADO].filter((t) => t && !escrita.includes(t)),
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
    corrente === undefined ? '–' : `${paraCampo(corrente)}, ${t.curva}, ${polos}P${t.disjuntor === null ? '' : ' (fixado)'}`,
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
      return [
        ...entrada,
        tabela(`${nomeDoQuadro(q)}: cargas e cabos`,
          ['Nº', 'Circuito', 'Carga (W)', 'FP', 'Fases', 'Ib (A)', ...DE_CABO],
          [...circuitos.map((x) => {
            const soReserva = x.cargas.length > 0 && x.cargas.every((carga) => carga.reserva);
            const potencia = potenciaDoCircuito(x, semValor);
            return [...nome(x), soReserva ? 'só reserva' : potencia ? formatar(potencia.w, 0) : '–',
              potencia ? formatar(potencia.fp, 2) : '–', [...x.fases].sort().join('') || '–', correnteDe(r.circuitos[x.id]),
              ...cabos(c, x.id, x.trecho, r.circuitos[x.id])];
          }), ...abaixo.map((x) => {
            const instalada = potenciaDoQuadro(p, x.id, semValor);
            return ['', `Quadro ${nomeDoQuadro(x)}${x.transformador ? `, ${antesDo(c, x)}` : ''}`, instalada ? formatar(instalada.kw * 1000, 0) : motivoForaDaDemanda(p, x.id)?.split(':')[0] ?? '–',
              instalada ? formatar(instalada.fp, 2) : '–', 'ABC', correnteDe(r.quadros[x.id]), ...cabos(c, x.id, x.alimentador, r.quadros[x.id])];
          })],
          [5, 20, 8, 5, 6, 8, 7, 20, 8, 7, 6]),
        tabela(`${nomeDoQuadro(q)}: proteção e queda`,
          ['Nº', 'Circuito', ...DE_PROTECAO],
          [...circuitos.map((x) => [...nome(x), ...protecao(p, x.trecho, x.fases.length, r.circuitos[x.id])]),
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
  const porTerminar = Object.values(c.e.rascunhos).reduce((n, campos) => n + Object.keys(campos).filter((x) => comDesenho || !doUnifilar(x)).length, 0);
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
    ...(temTrafo(c) ? [{ texto: 'As perdas dos transformadores não estão na demanda destas tabelas: veja a seção Transformadores.' }] : []),
  ];
}

// ---- Transformadores ----

const TIPOS: Record<Transformador['tipo'], string> = { isolador: 'Isolador', auto: 'Autotransformador' };
const LIGACOES: Record<Transformador['ligacao'], string> = { 'triangulo-estrela': 'Triângulo-estrela', 'estrela-estrela': 'Estrela-estrela' };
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
function contagemDaQueda({ p }: Contexto): string {
  const motivo = p.recomecarNoTransformador?.motivo.trim();
  if (motivo) return `Queda de tensão: a contagem recomeça no secundário de cada transformador. Motivo: ${motivo}`;
  return `Queda de tensão: somada desde a origem, sem reiniciar no transformador${p.recomecarNoTransformador
    ? ' (o recomeço no secundário foi marcado sem o motivo, e não vale)' : ''}.`;
}

function transformadores(c: Contexto): Bloco[] {
  const { p, r } = c;
  const placa = comTrafos(c).map((q) => {
    const t = q.transformador!;
    const valor = (campo: 'potencia' | 'impedancia' | 'perdasVazio' | 'perdasTotais') => {
      const v = t[campo];
      return v === null || c.porTerminar(alvoDoTrafo(q.id), campo) ? '–' : paraCampo(v);
    };
    const par = (porTerminar: boolean, tensoes: { linha: number; fase: number } | null) =>
      (porTerminar || !tensoes ? '–' : `${paraCampo(tensoes.linha)}/${paraCampo(tensoes.fase)}`);
    return [
      nomeDoQuadro(q), t.nome.trim() || '–', TIPOS[t.tipo] ?? '–', LIGACOES[t.ligacao] ?? '–', valor('potencia'),
      par(tensaoDaEntrada(p, q.id, c.e.rascunhos) === '– V', tensoesDaEntrada(p, q.id)),
      par(tensaoDoBarramento(p, q.id, c.e.rascunhos) === '– V', tensoesDoQuadro(p, q.id)),
      valor('impedancia'), valor('perdasVazio'), valor('perdasTotais'),
    ];
  });
  return [
    tabela('Transformadores: dados da placa',
      ['Quadro', 'Transformador', 'Tipo', 'Ligação', 'Potência (kVA)', 'Primário (V)', 'Secundário (V)', 'Z (%)', 'Perdas em vazio (W)', 'Perdas totais (W)'],
      placa, [14, 11, 14, 13, 9, 9, 9, 6, 8, 8]),
    tabela('Transformadores: resultados',
      ['Quadro', 'Demanda (kVA)', 'Carregamento (%)', 'In primário (A)', 'In secundário (A)', 'Perdas (kW)', 'Perdas (kvar)', 'Queda interna (%)',
        'Queda acum. na saída (%)', 'Situação'],
      comTrafos(c).map((q) => {
        const { trafo: t, demanda, perdasAbaixo } = r.quadros[q.id];
        const sim = calculado(c, q);
        // As perdas em vazio existem mesmo sem carga.
        const perda = (v: number) => (sim || v > 0 ? formatar(v, 2) : '–');
        return [
          nomeDoQuadro(q), sim && demanda ? formatar(demandaNoTrafo(q, demanda, perdasAbaixo), 2) : '–',
          sim ? formatarContraLimite(t!.carregamentoPct, 100) : '–', casas(t!.correnteNominalPrimario), casas(t!.correnteNominalSecundario),
          perda(t!.perdas.kw), perda(t!.perdas.kvar), sim ? formatar(t!.quedaPct, 2) : '–', acumuladaNoTrafo(c, q), situacaoDoTrafoEmTexto(c, q),
        ];
      }), [14, 9, 11, 9, 9, 8, 8, 9, 10, 13]),
    { texto: 'Demanda: a do quadro, com a reserva para crescimento e as perdas dos transformadores abaixo dele, como se compara com a '
      + 'potência da placa.' },
    { texto: 'Carregamento: a corrente da fase mais carregada do secundário, ou a do maior circuito, sobre a nominal. Por isso pode '
      + 'passar da demanda dividida pela potência.' },
    { texto: contagemDaQueda(c) },
    ...(r.perdas ? [{ texto: `Perdas de todos os transformadores, com a carga que os quadros ligados à origem supõem: `
      + `${formatar(r.perdas.kw, 2)} kW e ${formatar(r.perdas.kvar, 2)} kvar. Pode passar da soma das perdas de cada um. Entram nas `
      + 'correntes dos alimentadores acima.' }] : []),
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
  } }, { texto: `Com a demanda e a reserva para crescimento${temTrafo(c) ? '; antes de um transformador, com as perdas dele' : ''}.` },
  ...perdasNasCorrentes(c), ...aDistribuir(c)];
}

function quedas(c: Contexto): Bloco[] {
  const { p, r } = c;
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
  return [
    { texto: `Limite de cada circuito terminal: ${QUEDA_TERMINAL}%, ou o que sobrar do total. Total desde a origem`
      + `${motivoDoRecomeco(p) ? ' ou, abaixo de um transformador, desde o secundário dele' : ''}: `
      + `${QUEDA_TOTAL[p.origem]}%. Nos alimentadores, a coluna traz a meta, que só gera aviso.` },
    ...(temTrafo(c) ? [{ texto: contagemDaQueda(c) }] : []),
    { tabela: {
      titulo: 'Queda de tensão por trecho e acumulada', compacta: true, proporcoes: [30, 13, 9, 11, 10, 10, 11],
      colunas: ['Trecho', 'Referência', 'ΔV (V)', 'Tensão na carga (V)', 'Queda (%)', 'Limite ou meta (%)', 'Acumulada (%)'],
      linhas: [
        ...c.quadros.flatMap((q) => {
          const [primeiro, depois] = ladosDe(c, q).map((x) => linha(`Alimentador de ${x.nome}`, false, x.r));
          if (!depois) return [primeiro];
          const interna = calculado(c, q) ? formatar(r.quadros[q.id].trafo!.quedaPct, 2) : '–';
          return [primeiro, [`Queda interna do ${nomeDoTrafo(q)} de ${nomeDoQuadro(q)}`, '', '', '', interna, '', acumuladaNoTrafo(c, q)], depois];
        }),
        ...c.circuitos.map((x) => linha(nomeDoAlvo(p, x.id), x.fases.length === 1, r.circuitos[x.id])),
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
    ...lista('Avisos', 'Aviso', avisosDo(p, r, c.e.rascunhos), 'Nenhum aviso.'),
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
  const [termo, motivo] = piso
    ? ['Ipiso', `Vale o piso: a corrente de ${piso.nome}, o maior circuito ou quadro ligado diretamente a este.`]
    : sozinho ? ['Isozinho', `Vale ${sozinho.tipo === 'circuito' ? `${nomeDoAlvo(p, sozinho.id)} ligado sozinho, a plena carga${mais('o')}`
      : `a demanda de ${nomeDoAlvo(p, sozinho.id)} ligada sozinha${mais('a')}`} (Isozinho).`]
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

// Um circuito de cada tipo (uso, número de fases e método), o de maior Ib; a completa traz todos.
function circuitosDaMemoria(c: Contexto, completa: boolean): Circuito[] {
  const dimensionados = c.circuitos.filter((x) => c.r.circuitos[x.id].dimensionado);
  if (completa) return dimensionados;
  const maiores = new Map<string, Circuito>();
  for (const x of dimensionados) {
    const tipo = `${x.uso} ${x.fases.length} ${x.trecho.instalacao.metodo}`;
    const outro = maiores.get(tipo);
    if (!outro || c.r.circuitos[x.id].ib > c.r.circuitos[outro.id].ib) maiores.set(tipo, x);
  }
  const escolhidos = new Set(maiores.values());
  return dimensionados.filter((x) => escolhidos.has(x));
}

function memoria(c: Contexto, completa: boolean): Bloco[] {
  const { p, r } = c;
  const item = (titulo: string, t: ResultadoTrecho, dono: { quadro: Lado } | { circuito: Circuito }) => {
    const d = t.dimensionado!;
    const criterio = 'quadro' in dono && d.criterio === 'queda' ? 'queda acumulada abaixo do total' : CRITERIOS[d.criterio];
    const situacao = 'quadro' in dono ? dono.quadro.situacao : situacaoDoTrecho(p, t).texto;
    return {
      titulo,
      passos: 'quadro' in dono ? [passoDoIb(c, dono.quadro), ...passosDaMemoria(d, true)]
        : [...passosDosMotores(dono.circuito), ...passosDaMemoria(d)],
      verificacao: [
        `Seção de ${paraCampo(d.secao)} mm². Critério: ${criterio}.`,
        `Corrente de projeto de ${correnteDe(t)} A, disjuntor de ${paraCampo(d.in)} A e capacidade do cabo de `
          + `${formatarContraLimite(d.iz, d.in)} A.`,
        `Queda do trecho de ${quedaDoTrecho(t)}%; acumulada ${t.quedaAcumuladaPct ? `de ${acumulada(p, t)}%` : 'não calculada'}.`,
        `Situação: ${situacao}${t.pendencias.length ? ` (${t.pendencias.join(' ').replace(/\.$/, '')})` : ''}.`,
      ].join('\n'),
    };
  };
  const itens = [
    // Antes do transformador, ele e depois dele, nessa ordem; o transformador sai mesmo sem a conta, com o que falta.
    ...c.quadros.flatMap((q) => {
      const [primeiro, depois] = ladosDe(c, q).map((x) => (x.r.dimensionado ? item(`Alimentador de ${x.nome}`, x.r, { quadro: x }) : null));
      return (q.transformador ? [primeiro, memoriaDoTrafo(c, q), depois] : [primeiro]).filter((x) => x !== null && x !== undefined);
    }),
    ...circuitosDaMemoria(c, completa).map((x) => item(nomeDoAlvo(p, x.id), r.circuitos[x.id], { circuito: x })),
  ];
  return [
    { texto: completa ? 'Memória completa: todos os alimentadores e circuitos dimensionados.'
      : 'Os alimentadores e um circuito de cada tipo (uso, número de fases e método de instalação), o de maior corrente. '
        + 'Os demais seguem o mesmo procedimento.' },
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
    ...c.circuitos.map((x) => ({ id: x.id, trecho: x.trecho, carregados: carregadosDe(x.fases.length, x.comNeutro, x.trecho.neutroCarregado), r: c.r.circuitos[x.id] })),
  ].filter((x) => x.r.dimensionado);
}

// Os cabos usados, como estão na cópia que o projeto guarda.
function cabosUsados(c: Contexto) {
  return dimensionados(c).flatMap(({ trecho, carregados, r }) => {
    const arranjo = trecho.arranjo ?? (carregados === 2 ? ARRANJO_AUTOMATICO.dois : ARRANJO_AUTOMATICO.tres);
    return c.p.cabos.filter((x) => chaveDeTexto(x.origem) === chaveDeTexto(trecho.origemCabo)
      && chaveDeTexto(x.arranjo) === chaveDeTexto(arranjo) && x.secao === r.dimensionado!.secao);
  }).filter((x, i, todos) => todos.indexOf(x) === i);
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
  ];
}

const PREMISSAS_DO_TRAFO = [
  'Transformador: a demanda do quadro, com a reserva para crescimento e as perdas abaixo, não passa da potência da placa, nem a '
    + 'fase mais carregada passa da corrente nominal do secundário.',
  'A corrente do primário é calculada circuito a circuito. No triângulo-estrela, ela não fica abaixo da calculada com os ângulos; '
    + 'o grupo de ligação não é pedido.',
  'A queda interna sai da resistência (das perdas) e da reatância (da impedância) da placa, com o ângulo de cada carga. Cada trecho '
    + 'tem a queda em % sobre a própria tensão nominal.',
  'Não se verificam a energização do transformador, o aterramento do neutro do secundário nem o curto-circuito.',
];

function premissas(c: Contexto): string[] {
  const { p, r } = c;
  const desprezados = [
    ...lados(c).filter((x) => x.r.desprezado).map((x) => x.alvoId),
    ...p.circuitos.filter(({ id }) => r.circuitos[id].desprezado).map(({ id }) => id),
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
    'O disjuntor tem um polo por fase do trecho; a curva é registrada, não verificada.',
    'Queda de tensão pela fórmula aproximada com R e X do cabo, a resistência corrigida para a temperatura do condutor.',
    ...(p.desprezarLeves ? ['Circuitos com corrente de até 30% da própria capacidade não contam no agrupamento dos demais '
      + `(NBR 5410, 6.2.5.5.2). Desconsiderados: ${desprezados.length ? enumerar(desprezados) : 'nenhum'}.`] : []),
    ...(temTrafo(c) ? PREMISSAS_DO_TRAFO : []),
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
    objetivo: e.textos.objetivo.trim() || OBJETIVO_SUGERIDO,
    normas: normas(c),
    premissas: premissas(c),
    secoes: [
      { titulo: 'Dados da instalação', blocos: dados(c, diagrama !== undefined) },
      { titulo: 'Relação de carga', blocos: cargas(c) },
      { titulo: 'Demanda', blocos: demandas(c) },
      ...(temTrafo(c) ? [{ titulo: 'Transformadores', deitada: true, blocos: transformadores(c) }] : []),
      { titulo: 'Árvore de quadros', blocos: arvore(c) },
      ...(diagrama ? [{ titulo: 'Diagrama unifilar', deitada: true, blocos: diagramaUnifilar(c, diagrama) }] : []),
      { titulo: 'Quadros e circuitos', deitada: true, blocos: quadrosECircuitos(c) },
      { titulo: 'Correntes por fase', blocos: fases(c) },
      { titulo: 'Quedas acumuladas', blocos: quedas(c) },
      { titulo: 'Pendências e avisos', blocos: pendenciasEAvisos(c) },
      { titulo: 'Memória de cálculo', blocos: memoria(c, memoriaCompleta) },
    ],
    conclusao: conclusaoDe(c),
    anexos: anexos(c),
  };
}
