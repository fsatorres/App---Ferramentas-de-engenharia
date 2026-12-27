// Texto por terminar nos campos numéricos. O projeto guarda o último valor válido; aqui o resultado nunca se apoia
// nele: o campo entra no cálculo como o que falta, e o alvo ganha uma pendência que diz o texto.
import { calcularProjeto, comCurto, dimensionarProjeto, resultadoDoAlvo, type PorTerminar, type ResultadoProjeto, type ResultadoTrecho } from './calculo';
import { sugerirSecoesNoCurto } from './curto';
import { dependencias } from './dependencias';
import {
  alvoDoSecundario, alvoDoTrafo, alvosAnalisados, donoDoTrafo, nomeDaChegada, nomeDoAlvo, nomeDoQuadro, type Projeto, type TrafoDaCarga, type Transformador, type Trecho,
  DO_UNIFILAR, doUnifilar,
} from './projeto';
import type { Ajuste, Carga } from './tiposDeCarga';

export type Rascunhos = Record<string, Record<string, string>>; // alvoId → campo → texto
export const DO_PROJETO = 'projeto'; // alvo dos dados gerais e dos fatores das parcelas
// Alvo dos dados do curto-circuito, com os campos `fonte.<campo>` e `disjuntores.<...>`; os de um disjuntor vão no alvo dele, com
// o prefixo `curto:`. Por terminar, só prendem o que o curto verifica.
export const DO_CURTO = 'curto';
export const doCurto = (alvo: string, campo: string) => alvo === DO_CURTO || campo.startsWith(`${DO_CURTO}:`);
// O que o curto-circuito verifica e, com o campo por terminar, espera: não o de quem não é analisado, nem o do disparo sem ele, nem
// o do I²t, que não se verifica.
export function prendeOCurto(p: Projeto): (alvo: string, campo: string) => boolean {
  if (p.curto?.ligado !== true) return () => false;
  const alvos = alvosAnalisados(p); // o geral pode ter sido retirado, e o trecho, apagado
  const doDisparo = (campo: string) => campo === 'fonte.minima' || /[.:]disparo$/.test(campo);
  const doI2t = (campo: string) => campo === `${DO_CURTO}:i2t` || campo === `${DO_CURTO}:ik` || campo.split('.').includes('energia');
  return (alvo, campo) => doCurto(alvo, campo) && (alvo === DO_CURTO || alvos.has(alvo))
    && !doI2t(campo) && (p.curto!.verificarDisparo === true || !doDisparo(campo));
}
export const ESPECIFICO = 'especifico-'; // o id da parcela de uma carga específica é este mais o da carga

export { DO_UNIFILAR, doUnifilar };

export const NOMES_DO_UNIFILAR = {
  barramento: 'Corrente do barramento', reservas: 'Espaços de reserva', quantidade: 'Quantidade de DPS', tensao: 'Tensão do DPS',
  corrente: 'Corrente nominal do DPS',
};

// Os campos do desenho por terminar, ditos pelo quadro e pelo nome.
export const unifilarPorTerminar = (p: Projeto, r: Rascunhos): string[] => p.quadros.flatMap((q) =>
  Object.keys(r[q.id] ?? {}).filter(doUnifilar).map((campo) => {
    const nome = campo.slice(DO_UNIFILAR.length);
    return `Quadro ${nomeDoQuadro(q)}: ${NOMES_DO_UNIFILAR[nome as keyof typeof NOMES_DO_UNIFILAR] ?? nome}`;
  }));

const NOMES: Record<string, string> = {
  tensaoLinha: 'Tensão de linha', tensaoFase: 'Tensão de fase', quedaInicialPct: 'Queda inicial', disjuntores: 'Disjuntores',
  reservaPct: 'Reserva para crescimento', comprimento: 'Comprimento', condutoresPorFase: 'Condutores por fase',
  tempCondutor: 'Temperatura do condutor', circuitosInformados: 'Circuitos agrupados', temperatura: 'Temperatura da instalação',
  resistividadeSolo: 'Resistividade do solo', quantidade: 'Quantidade', potencia: 'Potência', fp: 'Fator de potência',
  rendimento: 'Rendimento', impedancia: 'Impedância', perdasVazio: 'Perdas em vazio', perdasTotais: 'Perdas totais',
  // Do curto-circuito.
  potenciaDeCurto: 'Potência de curto-circuito da média tensão', maxima: 'Ik máxima', minima: 'Ik mínima',
  ka: 'Capacidade de interrupção', ate: 'Limite da faixa', de: 'Começo da faixa', disparo: 'Disparo instantâneo', desde: 'Começo do I²t',
  tensao: 'Tensão do I²t', ik: 'Ik do I²t', i2t: 'I²t',
};

// Um fator alterado usa dois campos, `fator` e `motivo`; o de uma parcela, da instalação ou de um quadro, leva o id dela
// depois de dois-pontos.
const doAjuste = (campo: string) => /^(?:fator|motivo)(?::(.+))?$/.exec(campo);
const parcelasDe = (campos: string[]) => campos.flatMap((campo) => doAjuste(campo)?.[1] ?? []);
const invalidas = (parcelas: string[]) => Object.fromEntries(parcelas.map((id) => [id, AJUSTE_INVALIDO]));
const AJUSTE_INVALIDO: Ajuste = { fator: NaN, motivo: 'por terminar', daTabela: null };

const trecho = (t: Trecho, campos: string[]): Trecho => campos.reduce<Trecho>((novo, campo) => {
  if (campo === 'comprimento' || campo === 'circuitosInformados') return { ...novo, [campo]: null };
  if (campo === 'condutoresPorFase' || campo === 'tempCondutor') return { ...novo, [campo]: NaN };
  if (campo === 'temperatura' || campo === 'resistividadeSolo') return { ...novo, instalacao: { ...novo.instalacao, [campo]: NaN } };
  return novo;
}, t);

const DO_TRAFO = ['tensaoLinha', 'tensaoFase', 'potencia', 'impedancia', 'perdasVazio', 'perdasTotais'];
const trafo = <T extends Transformador | TrafoDaCarga>(t: T, campos: string[], doSecundario: string[]): T => ({
  ...t, ...Object.fromEntries(campos.filter((c) => DO_TRAFO.includes(c)).map((c) => [c, null])), secundario: trecho(t.secundario, doSecundario),
});

// O projeto como o cálculo o deve ver.
function substituir(p: Projeto, r: Rascunhos): Projeto {
  const campos = (id: string) => (Object.hasOwn(r, id) ? Object.keys(r[id]) : []);
  const doProjeto = campos(DO_PROJETO);
  const parcelas = parcelasDe(doProjeto);
  const carga = (c: Carga): Carga => {
    const novo = campos(c.id).reduce((x, campo) => ({ ...x, [campo]: NaN }), c);
    return parcelas.includes(ESPECIFICO + c.id) ? { ...novo, ajuste: AJUSTE_INVALIDO } : novo;
  };
  const comTrafo = <T extends Transformador | TrafoDaCarga>({ id, transformador: t }: { id: string; transformador?: T }) =>
    t && { transformador: trafo(t, campos(alvoDoTrafo(id)), campos(alvoDoSecundario(id))) };
  return {
    ...p,
    ...Object.fromEntries(doProjeto.filter((c) => ['tensaoLinha', 'tensaoFase', 'quedaInicialPct'].includes(c)).map((c) => [c, NaN])),
    ...(doProjeto.includes('disjuntores') && { disjuntores: [] }),
    ajustes: { ...p.ajustes, ...invalidas(parcelas.filter((id) => !id.startsWith(ESPECIFICO))) },
    quadros: p.quadros.map((q) => ({
      ...q, alimentador: trecho(q.alimentador, campos(q.id)),
      ...comTrafo(q),
      ...(campos(q.id).includes('reservaPct') && { reservaPct: NaN }),
      ...(['fator', 'motivo'].some((campo) => campos(q.id).includes(campo)) && { ajuste: AJUSTE_INVALIDO }),
      ...(parcelasDe(campos(q.id)).length && { ajustes: { ...q.ajustes, ...invalidas(parcelasDe(campos(q.id))) } }),
    })),
    circuitos: p.circuitos.map((c) => ({ ...c, trecho: trecho(c.trecho, campos(c.id)), cargas: c.cargas.map(carga), ...comTrafo(c) })),
    aDistribuir: p.aDistribuir.map(carga),
  };
}

function mensagemDe(campo: string, texto: string): string {
  if (doAjuste(campo)) return 'Há um fator de demanda por terminar: informe o fator, de 0 a 1, e o motivo.';
  const dito = texto.trim() ? `“${texto}” não é um número claro` : 'em branco';
  return `${NOMES[campo] ?? campo}: ${dito}. O resultado espera a correção.`;
}

// O campo de uma linha de disjuntores, dito pela linha, pela faixa ou tensão e pelo rótulo do editor.
const DA_LINHA: Record<string, string> = {
  'capacidades.ate': 'Até (V)', 'capacidades.ka': 'Capacidade (kA)', 'correntes.de': 'In de (A)', 'correntes.ate': 'In até (A)',
  'correntes.disparo': 'Disparo (A)', 'energia.desde': 'Vale a partir de (kA)', 'energia.tensao': 'I²t até (V)',
  'pontos.ik': 'Ik (kA)', 'pontos.i2t': 'I²t (A²s)',
};
function campoDoCurto(p: Projeto, campo: string): string {
  const partes = campo.split(/[.:]/);
  const [de, id, lista, i] = partes;
  const linha = de === 'disjuntores' ? p.curto?.disjuntores.find((x) => x.id === id) : undefined;
  const ultimo = partes.at(-1)!;
  if (!linha) return ultimo;
  const noPonto = partes.at(-3) === 'pontos';
  const grupo = noPonto ? 'pontos' : partes.at(-2) === 'energia' ? 'energia' : lista;
  const rotulo = DA_LINHA[`${grupo}.${ultimo}`];
  if (!rotulo) return ultimo;
  const item = `${lista === 'capacidades' ? 'tensão' : 'faixa'} ${Number(i) + 1}${noPonto ? `, ponto ${Number(partes.at(-2)) + 1}` : ''}`;
  return `linha “${linha.nome.trim() || 'sem nome'}”, ${item}, ${rotulo}`;
}

// `guardado`: o resultado do projeto como está gravado, para a tela ter onde o usuário terminar o que começou. Sem o curto-circuito:
// dele só se usa a demanda.
export type ResultadoNaTela = ResultadoProjeto & { guardado: ResultadoProjeto };

// Repetida em cada trecho que espera; na lista do projeto, uma só por origem.
export const ESPERA_O_CAMPO = 'Espera o campo por terminar em ';

// O que há por terminar, e o projeto como o cálculo o deve ver com isso. Sem nada, `origens` vazia.
function preparar(p: Projeto, rascunhos: Rascunhos, guardado: ResultadoProjeto): { origens: Origem[]; porTerminar: PorTerminar; visto: Projeto } {
  // Nem o que sobrou de um transformador que já não existe.
  const semTrafo = (alvo: string) => [alvoDoTrafo(''), alvoDoSecundario('')].some((fim) => alvo.endsWith(fim))
    && !donoDoTrafo(p, alvo);
  const prende = prendeOCurto(p);
  // O fator por terminar de uma parcela que deixou de existir, ou que o fator único do quadro substitui, não prende nada.
  const vale = (alvo: string, campo: string) => {
    if (doUnifilar(campo) || semTrafo(alvo)) return false;
    if (doCurto(alvo, campo)) return prende(alvo, campo);
    const parcela = doAjuste(campo)?.[1];
    if (!parcela) return true;
    if (p.quadros.some((q) => q.id === alvo && q.ajuste)) return false;
    const demanda = alvo === DO_PROJETO ? guardado.demanda : guardado.quadros[alvo]?.demanda;
    return !demanda || demanda.parcelas.some((x) => x.id === parcela);
  };
  const r: Rascunhos = Object.fromEntries(Object.entries(rascunhos).map(([alvo, campos]) =>
    [alvo, Object.fromEntries(Object.entries(campos).filter(([campo]) => vale(alvo, campo)))]));
  const origens = origensDe(p, r, guardado);
  const porTerminar = {
    campos: new Set(origens.map((o) => o.chave)), esperam: new Set(origens.flatMap((o) => o.esperam)),
  };
  return { origens, porTerminar, visto: origens.length ? substituir(p, r) : p };
}

// As seções maiores que resolvem o que o curto-circuito reprova na linha de `alvo`, ou que nenhuma resolve. Refaz o cálculo a cada
// seção que experimenta: é para a linha aberta na tela e para o relatório, e não para cada tecla de todas.
export function sugerirSecoes(p: Projeto, rascunhos: Rascunhos, alvo: string): string[] {
  if (p.curto?.ligado !== true) return [];
  const base = dimensionarProjeto(p);
  const { origens, porTerminar, visto } = preparar(p, rascunhos, base.r);
  const { p: saneado, r } = origens.length ? dimensionarProjeto(visto, porTerminar) : base;
  return sugerirSecoesNoCurto(saneado, r, porTerminar, alvo, (novo) => dimensionarProjeto(novo, porTerminar).r);
}

export function calcularComRascunhos(p: Projeto, rascunhos: Rascunhos): ResultadoNaTela {
  const base = dimensionarProjeto(p);
  const { r: guardado } = base;
  const { origens, porTerminar, visto } = preparar(p, rascunhos, guardado);
  if (!origens.length) return { ...comCurto(base), guardado };

  const saida = calcularProjeto(visto, porTerminar);
  const anotar = (alvoId: string | null, mensagem: string) => {
    const doTrecho = alvoId === null ? null : resultadoDoAlvo(p, saida, alvoId);
    // Lista nova: trechos não calculados partilham a mesma.
    if (doTrecho && !doTrecho.pendencias.includes(mensagem)) doTrecho.pendencias = [...doTrecho.pendencias, mensagem];
  };
  const ditas = new Set<string>();
  const dizer = (alvoId: string | null, mensagem: string) => {
    if (ditas.has(`${alvoId} ${mensagem}`)) return;
    ditas.add(`${alvoId} ${mensagem}`);
    saida.pendencias.push({ alvoId, mensagem });
  };
  for (const { alvoId, mensagem, doQuadroTodo } of origens) {
    dizer(alvoId, mensagem);
    anotar(alvoId, mensagem);
    const quadro = doQuadroTodo && alvoId !== null ? saida.quadros[alvoId] : undefined;
    if (quadro?.trafo) (quadro.doQuadroTodo ??= []).push(mensagem);
  }
  // O que espera por um campo: uma linha em cada trecho e, na lista, uma só por origem.
  for (const origem of new Set(origens.filter((o) => o.esperam.length).map((o) => o.origem))) {
    const esperam = [...new Set(origens.filter((o) => o.origem === origem).flatMap((o) => o.esperam))];
    for (const id of esperam) anotar(id, `${ESPERA_O_CAMPO}${origem}.`);
    const quadros = p.quadros.filter((q) => esperam.includes(q.id));
    // Do trecho 2 só se fala quando o alimentador do mesmo quadro não espera.
    const chegadas = p.quadros.filter((q) => q.transformador && esperam.includes(alvoDoSecundario(q.id)));
    // Os dois trechos de um circuito são um só; do que tem o campo por terminar já se falou.
    const comCampo = new Set(origens.filter((o) => o.origem === origem).map((o) => o.alvoId));
    for (const id of esperam) {
      const dono = id.replace(/:secundario$/, '');
      // Só no circuito: o alimentador de um quadro conta como antes.
      const doTrecho = dono !== id && comCampo.has(dono) && p.circuitos.some((c) => c.id === dono)
        && resultadoDoAlvo(p, saida, id) as ResultadoTrecho | undefined | false;
      if (doTrecho) doTrecho.repetida = `${ESPERA_O_CAMPO}${origem}.`;
    }
    const circuitos = p.circuitos.filter(({ id }) => esperam.includes(id) || (esperam.includes(alvoDoSecundario(id)) && !comCampo.has(id))).length;
    const quem = [
      ...quadros.map((q) => `Alimentador de ${nomeDoQuadro(q)}`),
      ...chegadas.filter((q) => !quadros.includes(q)).map((q) => `Alimentador de ${nomeDaChegada(q)}`),
      ...(circuitos ? [`${circuitos} ${circuitos === 1 ? 'circuito' : 'circuitos'}`] : []),
    ];
    if (!quem.length) continue;
    dizer(quadros[0]?.id ?? esperam[0], `Esperam o campo por terminar em ${origem}: ${quem.join(', ')}.`);
  }
  return { ...saida, atende: saida.atende && saida.pendencias.length === 0, guardado };
}

// Um campo por terminar: a chave com que o cálculo o conhece, onde se corrige e o que fica à espera dele.
type Origem = { chave: string; alvoId: string | null; origem: string; mensagem: string; esperam: string[]; doQuadroTodo?: true };

const DA_CARGA = ['quantidade', 'potencia', 'fp', 'rendimento'];
const GERAIS: Record<string, string> = { tensaoFase: 'tensaoLinha' }; // o cálculo confere as duas juntas

// O que depende de quê. Um campo por terminar muda primeiro:
// - do projeto (tensões, queda inicial, disjuntores): tudo, e o próprio cálculo para; ninguém precisa esperar;
// - da carga (quantidade, potência, FP, rendimento, fator da específica), a reserva e os fatores de um quadro: a corrente
//   do circuito ou do quadro e a de todos os alimentadores acima dele, até a origem;
// - do transformador (tensões do secundário e placa): tudo o que está ligado à mesma origem, pelas perdas e pela tensão;
// - o fator de uma parcela da instalação: só a demanda total. Nenhum trecho espera;
// - os campos de um trecho, inclusive o comprimento: só ele. A meta de queda dos alimentadores de cima muda com o
//   comprimento de um de baixo, mas só avisa: enquanto falta, eles saem sem a comparação.
// Cargas de reserva e cargas a distribuir não entram em trecho nenhum.
// A partir daí a espera se espalha, até não haver mais quem esperar:
// - de um alimentador para tudo o que está abaixo, pela queda acumulada;
// - de um trecho para os do mesmo eletroduto, em qualquer quadro: a contagem, as três seções consecutivas e os pouco
//   carregados dependem da seção e dos condutores de cada um. Vale também para quem tem a seção fixada, que pode
//   ainda ser recusado.
// Da seção não se volta à corrente: os alimentadores acima de quem só mudou de seção não esperam.
// Um trecho sem carga ligada não é dimensionado: não espera, e só passa a espera pelos seus condutores por fase.
function origensDe(p: Projeto, r: Rascunhos, guardado: ResultadoProjeto): Origem[] {
  const { comCarga, vizinhos, topo, espalhar } = dependencias(p);
  const cargas = [...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir];
  const circuitoDe = new Map(p.circuitos.flatMap((c) => c.cargas.map((x) => [x.id, c] as const)));

  return Object.entries(r).flatMap(([alvo, campos]) => Object.entries(campos).map(([campo, texto]): Origem => {
    const mensagem = mensagemDe(campo, texto);
    if (doCurto(alvo, campo)) {
      return { chave: `${alvo}.${campo}`, alvoId: alvo === DO_CURTO ? null : alvo, origem: 'Curto-circuito', mensagem: `Curto-circuito: ${mensagemDe(campoDoCurto(p, campo), texto)}`, esperam: [] };
    }
    const [, , parcela] = /^(fator|motivo):(.+)$/.exec(campo) ?? [];
    if (alvo === DO_PROJETO) {
      // Dados gerais param tudo: os trechos só ficam sem resultado, sem repetir a pendência.
      if (!parcela) {
        return { chave: `projeto.${GERAIS[campo] ?? campo}`, alvoId: null, origem: 'Cargas e demanda', mensagem, esperam: [] };
      }
      if (!parcela.startsWith(ESPECIFICO)) return { chave: `${parcela}.ajuste`, alvoId: null, origem: 'Cargas e demanda', mensagem, esperam: [] };
      const usam = p.quadros.filter((q) => {
        const { demanda } = guardado.quadros[q.id];
        return !q.ajuste && (!demanda || demanda.parcelas.some((x) => x.id === parcela));
      });
      return {
        chave: `${parcela.slice(ESPECIFICO.length)}.ajuste`, alvoId: null, origem: 'Cargas e demanda', mensagem,
        esperam: espalhar(usam.map((q) => topo(q.id))),
      };
    }
    const carga = cargas.find((c) => c.id === alvo);
    const dono = circuitoDe.get(alvo);
    const alvoId = carga ? dono?.id ?? null : alvo;
    const doTrafo = donoDoTrafo(p, alvo);
    const comTrafo = doTrafo && alvo === alvoDoTrafo(doTrafo.id) ? doTrafo : undefined;
    // As duas tensões do secundário dão um erro só.
    const doCalculo = comTrafo ? GERAIS[campo] ?? campo : campo;
    let primeiros: string[] = [];
    // A reserva e os fatores de um quadro são dele inteiro, e não do trecho que chega a ele.
    const daCorrente = campo === 'reservaPct' || Boolean(doAjuste(campo));
    if (carga) {
      if (dono && !carga.reserva && DA_CARGA.includes(campo)) primeiros = [topo(dono.quadroId)];
    } else if (comTrafo) primeiros = [topo('quadroId' in comTrafo ? comTrafo.quadroId : comTrafo.id)];
    else if (p.quadros.some((q) => q.id === alvo)) {
      primeiros = [daCorrente && comCarga(alvo) ? topo(alvo) : alvo];
    } else primeiros = [alvo];
    if (campo === 'condutoresPorFase') primeiros.push(...vizinhos(alvo));
    return {
      chave: `${alvo}.${doAjuste(campo) ? `ajuste${parcela ? `:${parcela}` : ''}` : doCalculo}`, alvoId, origem: nomeDoAlvo(p, alvoId), mensagem,
      esperam: espalhar(primeiros).filter((id) => id !== alvoId),
      ...(daCorrente && { doQuadroTodo: true as const }),
    };
  }));
}
