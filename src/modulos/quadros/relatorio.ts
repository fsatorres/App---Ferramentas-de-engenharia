// Miolo do relatório do projeto de quadros. Nenhuma conta é feita aqui: tudo vem de `calcularComRascunhos`.
import type { EstudoQuadros } from '../../estudos/tipos';
import { trafosDe } from '../../estudos/trafoEmitido';
import { computado, formatar, formatarContraLimite, paraCampo, parComparado } from '../../nucleo/numeros';
import type { Passo } from '../../nucleo/tipos';
import type { Bloco, ConteudoEmSecoes, Tabela } from '../../relatorio/modelo';
import { doGuia, NORMA } from '../ampacidade/calculo';
import { carregadosDe, fatorDaTabela, QUEDA_TERMINAL, QUEDA_TOTAL, type ResultadoTrecho } from './calculo';
import { AVISO_DIMENSIONAMENTO, type Criterio } from './dimensionamento';
import { ARRANJO_AUTOMATICO, chaveDeTexto, ordemDosQuadros, type Circuito, type Projeto, type Quadro, type Trecho } from './projeto';
import type { ParcelaDemanda } from './demanda';
import { calcularComRascunhos, DO_PROJETO, doUnifilar, ESPECIFICO, unifilarPorTerminar, type ResultadoNaTela } from './rascunhos';
import {
  acumulada, ATIVIDADES, avisosDo, cargasPorTerminar, casas, correnteDe, limiteDoTrecho, nomeDoAlvo, nomeDoQuadro, notaADistribuir,
  geralDoQuadro, ORIGENS, passosDaMemoria, passosDosMotores, porFase, potenciaDoCircuito, motivoForaDaDemanda, potenciaDoQuadro, PREMISSAS_DO_CALCULO, quedaDoTrecho, relacaoDeCarga,
  situacaoDoProjeto, situacaoDoQuadro, situacaoDoTrecho, textoDoRendimento,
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

// ---- Conclusão ----

function demandaEmTexto({ r }: Contexto): string {
  const d = r.demanda;
  return d ? `Demanda da instalação: ${formatar(d.instaladaKw, 2)} kW instalados, ${formatar(d.demandaKw, 2)} kW de demanda, `
    + `${formatar(d.demandaKva, 2)} kVA.` : 'A demanda da instalação não foi calculada.';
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
    `Foram dimensionados ${contar(dimensionados(p.quadros, r.quadros), 'alimentador', 'alimentadores')} e `
      + `${contar(dimensionados(p.circuitos, r.circuitos), 'circuito', 'circuitos')}.`,
    texto === 'ATENDE' && 'Todos os trechos dimensionados atendem aos critérios verificados: seção mínima, capacidade de condução, '
      + 'coordenação entre corrente de projeto, disjuntor e capacidade do cabo, e queda de tensão. Não cumprir a meta de queda '
      + 'dos alimentadores só gera aviso; o que se exige é o limite de cada circuito e o total.',
    naoAtendem.length > 0 && `Não atendem aos critérios: ${enumerar(naoAtendem.map((id) => nomeDoAlvo(p, id)))}.`,
    r.pendencias.length > 0 && `Há ${contar(r.pendencias.length, 'pendência', 'pendências')}, listadas em Pendências e avisos.`
      + `${texto.includes('PENDÊNCIAS') ? ' O que depende de um dado que falta não está verificado.' : ''}`,
    texto === 'SEM RESULTADO' && 'Nada há a afirmar sobre a conformidade do projeto.',
    soReserva.length > 0 && `Só com cargas de reserva, sem dimensionamento: ${enumerar(soReserva.map((x) => nomeDoAlvo(p, x.id)))}.`,
    avisos > 0 && `Há ${contar(avisos, 'aviso', 'avisos')} a conferir, em Pendências e avisos.`,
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
    ...[AVISO_DIMENSIONAMENTO, NAO_VERIFICADO].filter((t) => !escrita.includes(t)),
  ].join('\n');
}

// O que um texto sobre o projeto pode citar: se mudar, o texto precisa ser conferido.
export function resumoDosResultados(e: EstudoQuadros): string {
  const { p, r } = contexto(e);
  const trafos = trafosDe(p, e.rascunhos, r);
  return JSON.stringify([
    situacaoDoProjeto(p, r).texto, r.demanda?.demandaKva,
    [...p.quadros.map((x) => [x.nome, r.quadros[x.id]]), ...p.circuitos.map((x) => [x.nome, r.circuitos[x.id]])]
      .map(([nome, t]) => {
        const { ib, quedaAcumuladaPct, dimensionado: d, pendencias } = t as ResultadoTrecho;
        return [nome, ib, quedaAcumuladaPct, d && [d.secao, d.in, d.iz], pendencias];
      }),
    // Do transformador e do trecho depois dele, também os dados: o texto pode citar a placa.
    ...(trafos.length ? [p.recomecarNoTransformador?.motivo.trim(), trafos.map(({ secundario: { tipoDisjuntor: _, ...trecho2 }, ...trafo }) => {
      const { trafo: t, secundario: s } = r.quadros[trafo.quadroId];
      const d = s!.dimensionado;
      return [trafo, trecho2, t!.pendencias, s!.ib, s!.quedaAcumuladaPct, d && [d.secao, d.in, d.iz], s!.pendencias];
    })] : []),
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

function protecao(p: Projeto, t: Trecho, polos: number, r: ResultadoTrecho): string[] {
  const d = r.dimensionado;
  const corrente = t.disjuntor ?? d?.in;
  const eletroduto = t.eletroduto.trim();
  const circuitos = r.circuitosNoEletroduto ? `${r.circuitosNoEletroduto} circ.` : '';
  return [
    corrente === undefined ? '–' : `${paraCampo(corrente)}, ${t.curva}, ${polos}P${t.disjuntor === null ? '' : ' (fixado)'}`,
    d ? formatarContraLimite(d.iz, d.in) : '–',
    eletroduto ? `${eletroduto}${circuitos && ` (${circuitos})`}` : circuitos || '–',
    quedaDoTrecho(r), acumulada(p, r), situacaoDoTrecho(p, r).texto,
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

// O disjuntor geral dos quadros ligados a outro.
function entradaDoQuadro({ r }: Contexto, q: Quadro): Bloco[] {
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
      c.quadros.map((q) => {
        const doPai = pai(q);
        return [nomeDoQuadro(q), doPai ? nomeDoQuadro(doPai) : 'Origem da instalação', demandaKva(q),
          correnteDe(r.quadros[q.id]), ...cabos(c, q.id, q.alimentador, r.quadros[q.id])];
      }),
      [12, 12, 9, 8, 7, 26, 9, 8, 8]),
    tabela('Alimentadores: proteção e queda',
      ['Quadro', ...DE_PROTECAO],
      c.quadros.map((q) => [nomeDoQuadro(q), ...protecao(p, q.alimentador, 3, r.quadros[q.id])]),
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
            return ['', `Quadro ${nomeDoQuadro(x)}`, instalada ? formatar(instalada.kw * 1000, 0) : motivoForaDaDemanda(p, x.id)?.split(':')[0] ?? '–',
              instalada ? formatar(instalada.fp, 2) : '–', 'ABC', correnteDe(r.quadros[x.id]), ...cabos(c, x.id, x.alimentador, r.quadros[x.id])];
          })],
          [5, 20, 8, 5, 6, 8, 7, 20, 8, 7, 6]),
        tabela(`${nomeDoQuadro(q)}: proteção e queda`,
          ['Nº', 'Circuito', ...DE_PROTECAO],
          [...circuitos.map((x) => [...nome(x), ...protecao(p, x.trecho, x.fases.length, r.circuitos[x.id])]),
            ...abaixo.map((x) => {
              // A situação é a do quadro inteiro, e não só a do alimentador.
              const { texto, onde } = situacaoDoQuadro(p, r, x.id);
              return ['', `Quadro ${nomeDoQuadro(x)}`, ...protecao(p, x.alimentador, 3, r.quadros[x.id]).slice(0, -1),
                onde ? `${texto} (${onde})` : texto];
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
      ['Tensão de linha', geral('tensaoLinha', `${paraCampo(p.tensaoLinha)} V`)],
      ['Tensão de fase', geral('tensaoFase', `${paraCampo(p.tensaoFase)} V`)],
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
    return [[nomeDoQuadro(q), par.a, par.b]];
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
  return [{ tabela: {
    titulo: 'Árvore de quadros', compacta: true, proporcoes: [22, 14, 10, 11, 9, 11, 10, 13],
    colunas: ['Quadro', 'Local', 'Reserva (%)', 'Demanda (kVA)', 'Ib (A)', 'Disjuntor (A)', 'Queda acum. (%)', 'Situação'],
    linhas: c.quadros.map((q) => {
      const t = r.quadros[q.id];
      const n = nivel.get(q.id)!;
      return [
        `${n ? `${'\u00a0\u00a0\u00a0'.repeat(n - 1)}└ ` : ''}${nomeDoQuadro(q)}`, q.local.trim() || '–',
        c.porTerminar(q.id, 'reservaPct') ? '–' : paraCampo(q.reservaPct), casas(t.demanda?.demandaKva ?? NaN), casas(t.ib),
        t.dimensionado ? paraCampo(t.dimensionado.in) : '–', acumulada(p, t),
        situacaoDoQuadro(p, r, q.id).texto,
      ];
    }),
  } }, { texto: 'A situação de um quadro junta o alimentador, os circuitos dele e o que está abaixo dele.' }, ...aDistribuir(c)];
}

function fases(c: Contexto): Bloco[] {
  return [{ tabela: {
    titulo: 'Correntes por fase nos alimentadores', colunas: ['Quadro', 'Fase A (A)', 'Fase B (A)', 'Fase C (A)', 'Desequilíbrio (%)'],
    proporcoes: [3, 2, 2, 2, 2],
    linhas: c.quadros.map((q) => {
      const { correntePorFase: f, desequilibrioPct } = c.r.quadros[q.id];
      const calculada = f.A + f.B + f.C > 0;
      return [nomeDoQuadro(q), ...[f.A, f.B, f.C].map((v) => (calculada ? formatar(v, 2) : '–')),
        calculada ? formatar(desequilibrioPct, 1) : '–'];
    }),
  } }, { texto: 'Com a demanda e a reserva para crescimento.' }, ...aDistribuir(c)];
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
    { texto: `Limite de cada circuito terminal: ${QUEDA_TERMINAL}%, ou o que sobrar do total. Total desde a origem: `
      + `${QUEDA_TOTAL[p.origem]}%. Nos alimentadores, a coluna traz a meta, que só gera aviso.` },
    { tabela: {
      titulo: 'Queda de tensão por trecho e acumulada', compacta: true, proporcoes: [30, 13, 9, 11, 10, 10, 11],
      colunas: ['Trecho', 'Referência', 'ΔV (V)', 'Tensão na carga (V)', 'Queda (%)', 'Limite ou meta (%)', 'Acumulada (%)'],
      linhas: [
        ...c.quadros.map((q) => linha(`Alimentador de ${nomeDoQuadro(q)}`, false, r.quadros[q.id])),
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
      linhas: itens.map(({ alvoId, mensagem }) => [nomeDoAlvo(p, alvoId), mensagem]),
    } } : { texto: nenhum },
  ];
  return [
    ...lista('Pendências', 'Pendência', r.pendencias, 'Nenhuma pendência.'),
    ...lista('Avisos', 'Aviso', avisosDo(p, r, c.e.rascunhos), 'Nenhum aviso.'),
  ];
}

// ---- Memória ----

// Da demanda por fase ao Ib: a maior das três, sem ficar abaixo do maior circuito ou quadro ligado diretamente (o piso).
function passoDoIb(c: Contexto, q: Quadro): Passo {
  const { p, r } = c;
  const t = r.quadros[q.id];
  const { A, B, C } = t.correntePorFase;
  const diretos = [
    ...p.circuitos.filter((x) => x.quadroId === q.id).map((x) => ({ nome: nomeDoAlvo(p, x.id), ib: r.circuitos[x.id].ib })),
    ...p.quadros.filter((x) => x.paiId === q.id).map((x) => ({ nome: `o alimentador de ${nomeDoQuadro(x)}`, ib: r.quadros[x.id].ib })),
  ];
  const piso = t.ib > Math.max(A, B, C) ? diretos.find((x) => x.ib === t.ib) : undefined;
  return {
    titulo: 'Corrente de projeto do alimentador',
    formula: piso ? 'Ib = máx(IA; IB; IC; Ipiso)' : 'Ib = máx(IA; IB; IC)',
    substituicao: `Ib = máx(${[A, B, C, ...(piso ? [piso.ib] : [])].map(computado).join('; ')})`,
    valor: t.ib, unidade: 'A',
    referencia: `IA, IB e IC: correntes por fase da demanda do quadro, com a reserva para crescimento de ${paraCampo(q.reservaPct)}%. `
      + (piso ? `Vale o piso: a corrente de ${piso.nome}, o maior circuito ou quadro ligado diretamente a este.`
        : 'O maior circuito ou quadro ligado diretamente não passa dessas correntes.'),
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
  const item = (titulo: string, t: ResultadoTrecho, dono: { quadro: Quadro } | { circuito: Circuito }) => {
    const d = t.dimensionado!;
    const criterio = 'quadro' in dono && d.criterio === 'queda' ? 'queda acumulada abaixo do total' : CRITERIOS[d.criterio];
    return {
      titulo,
      passos: 'quadro' in dono ? [passoDoIb(c, dono.quadro), ...passosDaMemoria(d, true)]
        : [...passosDosMotores(dono.circuito), ...passosDaMemoria(d)],
      verificacao: [
        `Seção de ${paraCampo(d.secao)} mm². Critério: ${criterio}.`,
        `Corrente de projeto de ${correnteDe(t)} A, disjuntor de ${paraCampo(d.in)} A e capacidade do cabo de `
          + `${formatarContraLimite(d.iz, d.in)} A.`,
        `Queda do trecho de ${quedaDoTrecho(t)}%; acumulada ${t.quedaAcumuladaPct ? `de ${acumulada(p, t)}%` : 'não calculada'}.`,
        `Situação: ${situacaoDoTrecho(p, t).texto}${t.pendencias.length ? ` (${t.pendencias.join(' ').replace(/\.$/, '')})` : ''}.`,
      ].join('\n'),
    };
  };
  const itens = [
    ...c.quadros.filter((q) => r.quadros[q.id].dimensionado)
      .map((q) => item(`Alimentador de ${nomeDoQuadro(q)}`, r.quadros[q.id], { quadro: q })),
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
    ...c.quadros.map((q) => ({ id: q.id, trecho: q.alimentador, carregados: carregadosDe(3, true, q.alimentador.neutroCarregado), r: c.r.quadros[q.id] })),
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

function premissas(c: Contexto): string[] {
  const { p, r } = c;
  const desprezados = [...p.quadros, ...p.circuitos].filter(({ id }) => (r.quadros[id] ?? r.circuitos[id]).desprezado)
    .map(({ id }) => nomeDoAlvo(p, id));
  return [
    'Demanda pelas tabelas da NDU 001, versão 7.0 (nov/2024); em kVA, a demanda em kW dividida por 0,92. Aparelho de '
      + 'reserva não entra.',
    'Cada circuito usa a potência cheia, sem fator de demanda. Cada alimentador usa a demanda das cargas abaixo dele, '
      + 'na fase mais carregada, com a reserva para crescimento, e nunca menos que o maior circuito ou quadro ligado a ele.',
    ...PREMISSAS_DO_CALCULO,
    'Somente alimentação trifásica em estrela, com a tensão de linha igual a √3 vezes a de fase.',
    'Num eletroduto com seções espalhadas por mais de três tamanhos consecutivos, a capacidade de todos usa o fator 1/√n '
      + '(NBR 5410, 6.2.5.5.5).',
    'Cabos de 70 °C e de 90 °C no mesmo eletroduto são calculados a 70 °C.',
    'Condutor de proteção pela Tabela 58, na seção comercial igual ou maior que a calculada.',
    'O disjuntor tem um polo por fase do trecho; a curva é registrada, não verificada.',
    'Queda de tensão pela fórmula aproximada com R e X do cabo, a resistência corrigida para a temperatura do condutor.',
    ...(p.desprezarLeves ? ['Circuitos com corrente de até 30% da própria capacidade não contam no agrupamento dos demais '
      + `(NBR 5410, 6.2.5.5.2). Desconsiderados: ${desprezados.length ? enumerar(desprezados) : 'nenhum'}.`] : []),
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
