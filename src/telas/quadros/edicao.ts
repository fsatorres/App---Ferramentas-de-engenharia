// Toda alteração do projeto de quadros: recebe o estudo e devolve outro, sem tocar no que não mudou (as linhas
// da tabela se apoiam nisso para não se redesenharem).
import type { EstudoQuadros } from '../../estudos/tipos';
import { classeDaIsolacao, sugerirTipo, type Instalacao } from '../../modulos/ampacidade/calculo';
import { METODOS } from '../../modulos/ampacidade/metodos';
import {
  motivoDoRecomeco,
  alvoDoGeral, alvoDoSecundario, alvoDoTrafo, ARRANJO_AUTOMATICO, cabosEmUso, chaveDeTexto, copiarParticulares, atualizarCurto, comOrigem, FONTE_AUTOMATICA, fonteAutomatica, semParticularesSoltos, novoCircuito, tensoesDaEntrada, trechosDoProjeto,
  type Circuito, type Curto, type DadosDoUnifilar, type DisjuntorParticular, type Dps, type FonteDeCurto, type LinhaDeDisjuntor, type Fase, type LigacaoDaCarga, type Projeto, type Quadro, type TrafoDaCarga, type Transformador,
  type Trecho, alvosDoTrafo, donoDoTrafo,
} from '../../modulos/quadros/projeto';
import { comFases } from '../../modulos/quadros/fases';
import { DO_CURTO, DO_PROJETO, DO_UNIFILAR, doUnifilar, ESPECIFICO } from '../../modulos/quadros/rascunhos';
import { subarvore } from '../../modulos/quadros/resumo';
import { eMotor, type Ajuste, type Carga, type TipoCarga } from '../../modulos/quadros/tiposDeCarga';
import { cabosDiferem } from '../../nucleo/cabos';
import { lerNumero, paraCampo } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';

export type Mudanca = (e: EstudoQuadros) => EstudoQuadros;

export const noProjeto = (mudar: (p: Projeto) => Projeto): Mudanca => (e) => {
  const mudado = mudar(e.projeto);
  // Com o quadro, o circuito, o transformador ou o disjuntor geral que sai, saem os dados próprios do disjuntor dele.
  const projeto = mudado === e.projeto ? mudado : semParticularesSoltos(mudado);
  return projeto === e.projeto ? e : { ...e, projeto };
};

// ---- Rascunhos ----

// `texto` null tira o campo; o alvo sem campo sai do registro.
export function comRascunho(e: EstudoQuadros, alvoId: string, campo: string, texto: string | null): EstudoQuadros {
  const antes = e.rascunhos[alvoId];
  if (texto === null ? antes?.[campo] === undefined : antes?.[campo] === texto) return e;
  const campos = { ...antes };
  if (texto === null) delete campos[campo];
  else campos[campo] = texto;
  const rascunhos = { ...e.rascunhos, [alvoId]: campos };
  if (!Object.keys(campos).length) delete rascunhos[alvoId];
  return { ...e, rascunhos };
}

const semRascunhosDe = (e: EstudoQuadros, ids: string[]): EstudoQuadros => (ids.some((id) => e.rascunhos[id])
  ? { ...e, rascunhos: Object.fromEntries(Object.entries(e.rascunhos).filter(([id]) => !ids.includes(id))) } : e);

// Número legível vai para o projeto e tira o rascunho; vazio vira null onde o projeto o aceita; o resto fica como texto.
export const escreverNumero = (
  alvoId: string, campo: string, texto: string, gravar: (p: Projeto, v: number | null) => Projeto, anulavel = false,
): Mudanca => (e) => {
  const valor = lerNumero(texto);
  if (valor === null && !(anulavel && !texto.trim())) return comRascunho(e, alvoId, campo, texto);
  return comRascunho(noProjeto((p) => gravar(p, valor))(e), alvoId, campo, null);
};

// Correntes inteiras, separadas por ponto e vírgula, espaço ou linha. Vírgula e ponto não passam: “10,16” e “10.16”
// tanto podem ser um disjuntor como dois.
export const escreverDisjuntores = (texto: string): Mudanca => (e) => {
  const valores = texto.split(/[;\s]+/).filter(Boolean).map((t) => lerNumero(t));
  if (/[.,]/.test(texto) || !valores.length || !valores.every((v): v is number => Number.isInteger(v) && v! > 0)) {
    return comRascunho(e, DO_PROJETO, 'disjuntores', texto);
  }
  const disjuntores = [...new Set(valores)].sort((a, b) => a - b);
  return comRascunho(noProjeto((p) => ({ ...p, disjuntores }))(e), DO_PROJETO, 'disjuntores', null);
};

// ---- Trechos ----

const naLista = <T extends { id: string }>(itens: T[], id: string, mudar: (x: T) => T): T[] => {
  const i = itens.findIndex((x) => x.id === id);
  if (i < 0) return itens;
  const novo = mudar(itens[i]);
  return novo === itens[i] ? itens : itens.map((x, j) => (j === i ? novo : x));
};

// Os pares de tensão da lista do secundário.
export const PRONTAS = ['220/127', '380/220', '440/254'];
export type Tensoes = Pick<TrafoDaCarga, 'tensaoLinha' | 'tensaoFase'>;
// O que o app acerta sozinho no circuito com transformador.
export type Valores = { ligacao: LigacaoDaCarga; tensao: Tensoes; neutro: boolean; neutroDaCarga: boolean };
const monofasico = (t: Pick<TrafoDaCarga, 'ligacao'>) => t.ligacao === 'monofasico';

// Entre monofásico e trifásico a tensão entre os condutores não se perde: ela é a de linha. De volta, só se há um par
// da lista com ela. A de linha meio digitada não se sabe qual é.
function tensaoNaTroca({ tensaoLinha }: Tensoes, paraMonofasico: boolean, meioDigitada: boolean): Tensoes {
  if (meioDigitada) return { tensaoLinha: null, tensaoFase: null };
  if (paraMonofasico) return { tensaoLinha, tensaoFase: null };
  const par = PRONTAS.map((x) => x.split('/').map(Number)).find(([linha]) => linha === tensaoLinha);
  return { tensaoLinha: par?.[0] ?? null, tensaoFase: par?.[1] ?? null };
}

// Toda edição do circuito e do transformador dele passa por aqui, para a tensão e a ligação não se desencontrarem: no
// monofásico não há tensão de fase, e entre monofásico e trifásico a tensão é refeita e o texto por terminar nela sai.
// `volta`: a tensão a repor, se servir para a ligação.
const noCircuito = (id: string, mudar: (c: Circuito) => Circuito, volta?: Tensoes): Mudanca => (e) => {
  const antes = e.projeto.circuitos.find((c) => c.id === id);
  if (!antes) return e;
  let novo = mudar(antes);
  if (novo === antes) return e;
  const alvo = alvoDoTrafo(id);
  const [a, t] = [antes.transformador, novo.transformador];
  const trocou = Boolean(a && t && monofasico(a) !== monofasico(t));
  if (a && t) {
    const serve = volta && (monofasico(t) ? volta.tensaoFase === null : volta.tensaoFase !== null || volta.tensaoLinha === null);
    const tensao = serve ? volta : trocou ? tensaoNaTroca(a, monofasico(t), e.rascunhos[alvo]?.tensaoLinha !== undefined)
      : monofasico(t) ? { tensaoFase: null } : {};
    novo = { ...novo, transformador: { ...t, ...tensao } };
  }
  const depois = noProjeto((p) => ({ ...p, circuitos: naLista(p.circuitos, id, () => novo) }))(e);
  return trocou ? comRascunho(comRascunho(depois, alvo, 'tensaoLinha', null), alvo, 'tensaoFase', null) : depois;
};

// O circuito com outras fases: com outro número delas, a ligação e os neutros que deixaram de servir são acertados. A
// tensão fica para `noCircuito`. `volta`: o que repor, se servir para as fases novas.
export function acertarFases(c: Circuito, fases: Fase[], volta: Partial<Valores> = {}): Circuito {
  const novo: Circuito = { ...c, fases };
  const t = c.transformador;
  const n = fases.length;
  if (n === c.fases.length || n < 1 || n > 3) return novo;
  if (!t) return volta.neutro === undefined ? novo : { ...novo, comNeutro: volta.neutro };
  const trifasico = n === 3;
  const auto = t.tipo === 'auto';
  const trocou = trifasico === monofasico(t);
  const serve = volta.ligacao && (volta.ligacao !== 'monofasico') === trifasico && !(auto && volta.ligacao === 'triangulo-estrela');
  const ligacao = serve ? volta.ligacao! : !trocou ? t.ligacao : !trifasico ? 'monofasico' : auto ? 'estrela-estrela' : 'triangulo-estrela';
  let daCarga = volta.neutroDaCarga ?? (trocou ? n !== 2 : t.comNeutro);
  if (!trifasico && auto) daCarga = n === 1;
  let neutro = n === 1;
  if (trifasico) {
    neutro = trocou ? ligacao !== 'triangulo-estrela' && (c.comNeutro || daCarga) : c.comNeutro;
    // No triângulo não há neutro a repor.
    if (volta.neutro !== undefined && !(volta.neutro && ligacao === 'triangulo-estrela')) neutro = volta.neutro;
  }
  return { ...novo, comNeutro: neutro, transformador: { ...t, ligacao, comNeutro: daCarga } };
}

// `volta`: ver `acertarFases`.
export const mudarCircuito = (id: string, parte: Partial<Circuito>, volta: Partial<Valores> = {}): Mudanca => noCircuito(id, (c) =>
  ({ ...(parte.fases ? acertarFases(c, parte.fases, volta) : c), ...parte }), volta.tensao);

export const mudarQuadro = (id: string, parte: Partial<Quadro>): Mudanca => noProjeto((p) =>
  ({ ...p, quadros: naLista(p.quadros, id, (q) => ({ ...q, ...parte })) }));

// O que se conferiu sobre condutores em paralelo vale só para os números e a instalação da conferência.
const conferidos = (antes: Trecho, t: Trecho): Trecho => (t.paralelosConferidos && antes.paralelosConferidos
  && (antes.condutoresPorFase !== t.condutoresPorFase || antes.circuitosInformados !== t.circuitosInformados
    || antes.instalacao?.metodo !== t.instalacao?.metodo || antes.instalacao?.agrupamento !== t.instalacao?.agrupamento)
  ? { ...t, paralelosConferidos: false } : t);

// O quadro ou o circuito cujo trecho 2 é este alvo.
const doSecundario = (p: Projeto, alvoId: string) => (alvoId === alvoDoSecundario(donoDoTrafo(p, alvoId)?.id ?? '')
  ? donoDoTrafo(p, alvoId) : undefined);

// O transformador de um quadro ou de um circuito, pelo id dele.
function noTrafo(p: Projeto, donoId: string, mudar: (t: TrafoDaCarga) => TrafoDaCarga): Projeto {
  const aplicar = <T extends { id: string; transformador?: Transformador | TrafoDaCarga }>(x: T): T =>
    (x.transformador ? { ...x, transformador: mudar(x.transformador as TrafoDaCarga) } : x);
  const quadros = naLista(p.quadros, donoId, aplicar);
  const circuitos = naLista(p.circuitos, donoId, aplicar);
  return quadros === p.quadros && circuitos === p.circuitos ? p : { ...p, quadros, circuitos };
}

// O trecho de um circuito, o alimentador de um quadro ou o trecho depois do transformador, pelo alvo dele.
function noTrecho(p: Projeto, alvoId: string, mudar: (t: Trecho) => Trecho): Projeto {
  const aplicar = (t: Trecho) => conferidos(t, mudar(t));
  const comTrafo = doSecundario(p, alvoId);
  if (comTrafo) return noTrafo(p, comTrafo.id, (t) => ({ ...t, secundario: aplicar(t.secundario) }));
  const circuitos = naLista(p.circuitos, alvoId, (c) => ({ ...c, trecho: aplicar(c.trecho) }));
  const quadros = naLista(p.quadros, alvoId, (q) => ({ ...q, alimentador: aplicar(q.alimentador) }));
  return circuitos === p.circuitos && quadros === p.quadros ? p : { ...p, circuitos, quadros };
}

export const trechoDe = (p: Projeto, alvoId: string): Trecho | undefined =>
  p.circuitos.find((c) => c.id === alvoId)?.trecho ?? p.quadros.find((q) => q.id === alvoId)?.alimentador
    ?? doSecundario(p, alvoId)?.transformador!.secundario;

export const mudarTrecho = (alvoId: string, mudar: (t: Trecho) => Trecho): Mudanca => noProjeto((p) => noTrecho(p, alvoId, mudar));

type CampoDoTrecho = 'comprimento' | 'condutoresPorFase' | 'tempCondutor' | 'circuitosInformados' | 'temperatura' | 'resistividadeSolo';
const DA_INSTALACAO = ['temperatura', 'resistividadeSolo'];
const ANULAVEIS = ['comprimento', 'circuitosInformados'];

export const escreverNoTrecho = (alvoId: string, campo: CampoDoTrecho | 'eletroduto', texto: string): Mudanca => (e) => {
  if (campo === 'eletroduto') {
    const novo = mudarTrecho(alvoId, (t) => ({ ...t, eletroduto: texto }))(e);
    // Com o nome, o número informado não é usado nem aparece.
    return texto.trim() ? comRascunho(novo, alvoId, 'circuitosInformados', null) : novo;
  }
  return escreverNumero(alvoId, campo, texto, (p, v) => noTrecho(p, alvoId, (t) => (DA_INSTALACAO.includes(campo)
    ? { ...t, instalacao: { ...t.instalacao, [campo]: v } } : { ...t, [campo]: v })), ANULAVEIS.includes(campo))(e);
};

const noSolo = (i: Trecho['instalacao']) => METODOS.find((m) => m.id === i.metodo)?.referencia[i.tipoCabo] === 'D';

export const mudarInstalacao = (alvoId: string, parte: Partial<Instalacao>): Mudanca => (e) => {
  const antes = trechoDe(e.projeto, alvoId)?.instalacao;
  if (!antes) return e;
  let instalacao = { ...antes, ...parte };
  let novo = e;
  // O ar e o solo têm cada um a sua temperatura. A que o usuário alterou não passa para o outro: é pedida de novo.
  if (noSolo(antes) !== noSolo(instalacao)) {
    const [de, para] = noSolo(instalacao) ? [30, 20] : [20, 30];
    const alterada = antes.temperatura !== de || e.rascunhos[alvoId]?.temperatura !== undefined;
    instalacao = { ...instalacao, temperatura: para, ...(noSolo(instalacao) && { resistividadeSolo: instalacao.resistividadeSolo ?? 2.5 }) };
    novo = comRascunho(comRascunho(novo, alvoId, 'temperatura', alterada ? '' : null), alvoId, 'resistividadeSolo', null);
  }
  return mudarTrecho(alvoId, (t) => ({ ...t, instalacao }))(novo);
};

// ---- Cabos ----

// Retira as famílias que nenhum trecho usa, nem o cabo da fonte do curto-circuito, mesmo com ele desligado.
export const enxugar: Mudanca = noProjeto((p) => {
  const fonte = p.curto?.fonte;
  const cabos = cabosEmUso([...trechosDoProjeto(p), ...(fonte?.modo === 'transformador' && fonte.cabo ? [fonte.cabo] : [])], p.cabos);
  return cabos.length === p.cabos.length ? p : { ...p, cabos };
});

const AUTOMATICOS: string[] = Object.values(ARRANJO_AUTOMATICO);
export const temAutomatico = (origem: string, cabos: Cabo[]) => AUTOMATICOS.every((a) =>
  cabos.some((c) => chaveDeTexto(c.origem) === chaveDeTexto(origem) && chaveDeTexto(c.arranjo) === chaveDeTexto(a)));

const familiaDe = (c: Cabo) => JSON.stringify([chaveDeTexto(c.origem), chaveDeTexto(c.arranjo)]);

// Escolher o cabo: a família que o projeto já copiou se mantém; a nova vem do catálogo.
type EscolhaDoCabo = { origemCabo?: string; arranjo?: string | null };
function comFamilia(p: Projeto, antes: Pick<Trecho, 'origemCabo' | 'arranjo'>, { origemCabo, arranjo }: EscolhaDoCabo, catalogo: Cabo[]) {
  const origem = origemCabo ?? antes.origemCabo;
  const disponiveis = [...p.cabos, ...catalogo].filter((c) => chaveDeTexto(c.origem) === chaveDeTexto(origem));
  const arranjos = [...new Set(disponiveis.map((c) => c.arranjo))];
  let escolhido = arranjo === undefined ? antes.arranjo : arranjo;
  if (origemCabo !== undefined) {
    escolhido = temAutomatico(origem, disponiveis) ? null
      : arranjos.find((a) => a === antes.arranjo) ?? arranjos[0] ?? null;
  }
  const familia = { origemCabo: origem, arranjo: escolhido };
  const jaTem = new Set(cabosEmUso([familia], p.cabos).map(familiaDe));
  const cabos = [...p.cabos, ...cabosEmUso([familia], catalogo).filter((c) => !jaTem.has(familiaDe(c))).map((c) => ({ ...c }))];
  return { familia, cabos };
}

export const escolherFamilia = (alvoId: string, escolha: EscolhaDoCabo, catalogo: Cabo[]): Mudanca => noProjeto((p) => {
  const antes = trechoDe(p, alvoId);
  if (!antes) return p;
  const { familia, cabos } = comFamilia(p, antes, escolha, catalogo);
  const trecho: Trecho = { ...antes, ...familia };
  const cabo = cabosEmUso([trecho], cabos)[0];
  const classe = classeDaIsolacao(cabo?.isolacao ?? '');
  let instalacao = trecho.instalacao;
  let tempCondutor = trecho.tempCondutor;
  if (escolha.origemCabo !== undefined && cabo) {
    const tipoCabo = sugerirTipo(trecho.arranjo === null ? { ...cabo, arranjo: '' } : cabo) ?? instalacao.tipoCabo;
    instalacao = { ...instalacao, tipoCabo, ...(classe && { classe }) };
    if (classe) tempCondutor = classe;
  }
  return noTrecho({ ...p, cabos }, alvoId, () => ({ ...trecho, instalacao, tempCondutor }));
});

// Os cabos do trecho que o catálogo alterou depois de copiados.
export function caboDesatualizado(p: Projeto, t: Trecho, catalogo: Cabo[]): boolean {
  const atuais = new Map(cabosEmUso([t], catalogo).map((c) => [`${familiaDe(c)} ${c.secao}`, c]));
  return cabosEmUso([t], p.cabos).some((c) => {
    const atual = atuais.get(`${familiaDe(c)} ${c.secao}`);
    return atual !== undefined && cabosDiferem(atual, c);
  });
}

export const atualizarFamilia = (alvoId: string, catalogo: Cabo[]): Mudanca => noProjeto((p) => {
  const t = trechoDe(p, alvoId);
  const novos = t ? cabosEmUso([t], catalogo) : [];
  if (!novos.length) return p;
  // Cada família entra no lugar em que estava: a ordem delas diz o cabo dos circuitos novos.
  const porEntrar = new Map<string, Cabo[]>();
  for (const c of novos) porEntrar.set(familiaDe(c), [...porEntrar.get(familiaDe(c)) ?? [], c]);
  const trocadas = new Set(porEntrar.keys());
  const cabos = p.cabos.flatMap((c) => {
    const familia = familiaDe(c);
    if (!trocadas.has(familia)) return [c];
    const dela = porEntrar.get(familia) ?? [];
    porEntrar.delete(familia);
    return dela.map((x) => ({ ...x }));
  });
  return { ...p, cabos: [...cabos, ...[...porEntrar.values()].flat().map((c) => ({ ...c }))] };
});

// ---- Cargas ----

export const novaCarga = (tipo: TipoCarga = 'especifico', id: string = crypto.randomUUID()): Carga => ({
  id, descricao: '', tipo, quantidade: 1, potencia: 0, unidade: 'W', fp: 0.92, reserva: false,
});
// Força começa como específica, a 100%: a classificação que reduz a demanda é escolha de quem projeta.
const tipoInicial = (c: Circuito): TipoCarga => (c.uso === 'iluminacao' ? 'iluminacao' : 'especifico');

// O fator por carga só vale na específica, e o cv e o rendimento só em motor.
function comParte(c: Carga, parte: Partial<Carga>): Carga {
  const novo = { ...c, ...parte };
  if (novo.tipo !== 'especifico') delete novo.ajuste;
  if (!novo.cv || !eMotor(novo.tipo)) delete novo.cv;
  if (!eMotor(novo.tipo)) delete novo.rendimento;
  return novo;
}

export const mudarCarga = (id: string, parte: Partial<Carga>): Mudanca => (e) => {
  const aplicar = (cargas: Carga[]) => naLista(cargas, id, (c) => comParte(c, parte));
  let novo = noProjeto((p) => {
    const circuitos = p.circuitos.map((c) => {
      const cargas = aplicar(c.cargas);
      return cargas === c.cargas ? c : { ...c, cargas };
    });
    return { ...p, circuitos, aDistribuir: aplicar(p.aDistribuir) };
  })(e);
  // O texto por terminar não fica num campo que deixou de aparecer: com o motor da tabela, a potência, o FP e o
  // rendimento; sem motor, o rendimento.
  if (parte.cv || (parte.tipo && !eMotor(parte.tipo))) novo = comRascunho(novo, id, 'rendimento', null);
  if (parte.cv) novo = comRascunho(comRascunho(novo, id, 'potencia', null), id, 'fp', null);
  if (parte.tipo && parte.tipo !== 'especifico') {
    novo = comRascunho(comRascunho(novo, DO_PROJETO, `fator:${ESPECIFICO}${id}`, null), DO_PROJETO, `motivo:${ESPECIFICO}${id}`, null);
  }
  return novo;
};

export const escreverNaCarga = (id: string, campo: 'quantidade' | 'potencia' | 'fp' | 'rendimento', texto: string): Mudanca => (e) =>
  escreverNumero(id, campo, texto, (p, v) => mudarCarga(id, { [campo]: v })({ ...e, projeto: p }).projeto, campo === 'rendimento')(e);

export const adicionarCarga = (circuitoId: string | null, carga = novaCarga()): Mudanca => noProjeto((p) => (circuitoId === null
  ? { ...p, aDistribuir: [...p.aDistribuir, carga] }
  : { ...p, circuitos: naLista(p.circuitos, circuitoId, (c) => ({ ...c, cargas: [...c.cargas, carga] })) }));

// Na linha da tabela: o circuito ainda sem carga ganha a primeira no primeiro campo escrito.
function comPrimeira(circuitoId: string, fazer: (cargaId: string) => Mudanca): Mudanca {
  return (e) => {
    const circuito = e.projeto.circuitos.find((c) => c.id === circuitoId);
    if (!circuito) return e;
    const [primeira] = circuito.cargas;
    const carga = primeira ?? novaCarga(tipoInicial(circuito));
    return fazer(carga.id)(primeira ? e : adicionarCarga(circuitoId, carga)(e));
  };
}
export const escreverCarga = (circuitoId: string, campo: 'quantidade' | 'potencia' | 'fp', texto: string): Mudanca =>
  comPrimeira(circuitoId, (id) => escreverNaCarga(id, campo, texto));
export const tipoDaCarga = (circuitoId: string, tipo: TipoCarga): Mudanca =>
  comPrimeira(circuitoId, (id) => mudarCarga(id, { tipo }));

const semCarga = (p: Projeto, id: string): Projeto => ({
  ...p,
  circuitos: p.circuitos.map((c) => (c.cargas.some((x) => x.id === id) ? { ...c, cargas: c.cargas.filter((x) => x.id !== id) } : c)),
  aDistribuir: p.aDistribuir.filter((x) => x.id !== id),
});
const semFatorDe = (e: EstudoQuadros, cargaId: string) =>
  comRascunho(comRascunho(e, DO_PROJETO, `fator:${ESPECIFICO}${cargaId}`, null), DO_PROJETO, `motivo:${ESPECIFICO}${cargaId}`, null);

export const excluirCarga = (id: string): Mudanca => (e) =>
  semFatorDe(semRascunhosDe(noProjeto((p) => semCarga(p, id))(e), [id]), id);

export const distribuirCarga = (cargaId: string, circuitoId: string): Mudanca => noProjeto((p) => {
  const carga = p.aDistribuir.find((c) => c.id === cargaId);
  if (!carga || !p.circuitos.some((c) => c.id === circuitoId)) return p;
  const sem = semCarga(p, cargaId);
  return { ...sem, circuitos: naLista(sem.circuitos, circuitoId, (c) => ({ ...c, cargas: [...c.cargas, carga] })) };
});

// ---- Circuitos e quadros ----

export const adicionarCircuito = (quadroId: string, id: string = crypto.randomUUID()): Mudanca => noProjeto((p) =>
  ({ ...p, circuitos: [...p.circuitos, { ...novoCircuito(p, quadroId), id }] }));

// Ids novos para o circuito e as cargas, e o texto por terminar vai junto: sem ele a cópia valeria o número antigo.
export const duplicarCircuito = (id: string, novoId: string = crypto.randomUUID()): Mudanca => (e) => {
  const i = e.projeto.circuitos.findIndex((c) => c.id === id);
  if (i < 0) return e;
  const original = e.projeto.circuitos[i];
  const alvos = alvosDoTrafo(novoId);
  const ids = new Map([
    [original.id, novoId], ...alvosDoTrafo(original.id).map((alvo, k) => [alvo, alvos[k]] as const),
    ...original.cargas.map((c) => [c.id, crypto.randomUUID()] as const),
  ]);
  const copia: Circuito = {
    ...structuredClone(original), id: novoId, numero: novoCircuito(e.projeto, original.quadroId).numero,
    cargas: original.cargas.map((c) => ({ ...structuredClone(c), id: ids.get(c.id)! })),
  };
  // O transformador da cópia é outro: o nome automático segue a numeração.
  if (copia.transformador && /^TR\d+$/.test(copia.transformador.nome.trim())) copia.transformador.nome = proximoNome(e.projeto);
  let novo = noProjeto((p) => copiarParticulares({ ...p, circuitos: p.circuitos.toSpliced(i + 1, 0, copia) }, ids))(e);
  for (const [de, para] of ids) {
    if (e.rascunhos[de]) novo = { ...novo, rascunhos: { ...novo.rascunhos, [para]: { ...e.rascunhos[de] } } };
    for (const campo of ['fator', 'motivo']) {
      const texto = e.rascunhos[DO_PROJETO]?.[`${campo}:${ESPECIFICO}${de}`];
      if (texto !== undefined) novo = comRascunho(novo, DO_PROJETO, `${campo}:${ESPECIFICO}${para}`, texto);
    }
  }
  return novo;
};

export const excluirCircuito = (id: string): Mudanca => (e) => {
  const circuito = e.projeto.circuitos.find((c) => c.id === id);
  if (!circuito) return e;
  const novo = noProjeto((p) => ({ ...p, circuitos: p.circuitos.filter((c) => c.id !== id) }))(e);
  return circuito.cargas.reduce((x, c) => semFatorDe(x, c.id), semRascunhosDe(novo, [id, ...alvosDoTrafo(id), ...circuito.cargas.map((c) => c.id)]));
};

// Os colados entram no fim do quadro, com ids novos: os dados na ordem de `ids`.
export const colarCircuitos = (
  quadroId: string, dados: Omit<Circuito, 'id' | 'quadroId'>[], ids: string[],
): Mudanca => noProjeto((p) => ({
  ...p,
  circuitos: [...p.circuitos, ...dados.map((c, i): Circuito => ({
    ...structuredClone(c), id: ids[i], quadroId, cargas: c.cargas.map((x) => ({ ...x, id: crypto.randomUUID() })),
  }))],
}));

export const excluirCircuitos = (ids: string[]): Mudanca => (e) => ids.reduce((x, id) => excluirCircuito(id)(x), e);

export const aplicarFases = (fases: Record<string, Fase[]>): Mudanca => noProjeto((p) => comFases(p, fases));

// Troca com o vizinho do mesmo quadro.
export const moverCircuito = (id: string, passo: -1 | 1): Mudanca => noProjeto((p) => {
  const i = p.circuitos.findIndex((c) => c.id === id);
  if (i < 0) return p;
  let j = i + passo;
  while (p.circuitos[j] && p.circuitos[j].quadroId !== p.circuitos[i].quadroId) j += passo;
  if (!p.circuitos[j]) return p;
  const circuitos = [...p.circuitos];
  [circuitos[i], circuitos[j]] = [circuitos[j], circuitos[i]];
  return { ...p, circuitos };
});

export const adicionarQuadro = (paiId: string | null, id: string = crypto.randomUUID()): Mudanca => noProjeto((p) => {
  const nomes = new Set(p.quadros.map((q) => q.nome.trim()));
  let n = p.quadros.length;
  while (nomes.has(`QD${n}`)) n++;
  // O alimentador começa como o trecho de um circuito novo.
  const alimentador = novoCircuito(p, id).trecho;
  return { ...p, quadros: [...p.quadros, { id, nome: `QD${n}`, local: '', paiId, alimentador, reservaPct: 0 }] };
});

// Sem transformador nenhum, a escolha de recomeçar a queda não tem onde valer e não fica guardada.
function semRecomecoSemTrafo(p: Projeto): Projeto {
  if (p.quadros.some((q) => q.transformador) || p.recomecarNoTransformador === undefined) return p;
  const { recomecarNoTransformador: _, ...resto } = p;
  return resto;
}

// Se tirar o transformador destes quadros apaga também um motivo escrito de recomeçar a queda.
export const levaOMotivo = (p: Projeto, quadros: string[]): boolean =>
  motivoDoRecomeco(p) !== null && p.quadros.every((q) => !q.transformador || quadros.includes(q.id));
export const AVISO_DO_MOTIVO = ' O motivo de recomeçar a queda também será apagado.';

// Leva o que está abaixo. O projeto nunca fica sem quadro.
export const excluirQuadro = (id: string): Mudanca => (e) => {
  const fora = subarvore(e.projeto, id);
  if (fora.quadros.length >= e.projeto.quadros.length) return e;
  let novo = e;
  for (const circuito of fora.circuitos) novo = excluirCircuito(circuito)(novo);
  novo = noProjeto((p) => semRecomecoSemTrafo({ ...p, quadros: p.quadros.filter((q) => !fora.quadros.includes(q.id)) }))(novo);
  return semRascunhosDe(novo, fora.quadros.flatMap((x) => [x, ...alvosDoTrafo(x), alvoDoGeral(x)]));
};

// ---- Transformador ----

// Os nomes dos transformadores, de quadro e de circuito: a numeração “TR” é uma só.
const nomesDosTrafos = (p: Projeto): string[] => [...p.quadros, ...p.circuitos].flatMap((x) => x.transformador?.nome.trim() ?? []);
// O seguinte ao maior.
const proximoNome = (p: Projeto) => `TR${Math.max(0, ...nomesDosTrafos(p).map((n) => Number(/^TR(\d+)$/.exec(n)?.[1] ?? 0))) + 1}`;

// O recém-marcado: `TR` com o próximo número livre, placa vazia e o trecho 2 como o de um circuito novo.
function novoTrafo(p: Projeto, quadroId: string): Transformador {
  const nomes = new Set(nomesDosTrafos(p));
  let n = 1;
  while (nomes.has(`TR${n}`)) n++;
  const entrada = tensoesDaEntrada(p, quadroId);
  const [tensaoLinha, tensaoFase] = entrada?.linha === 220 && entrada.fase === 127 ? [380, 220] : [220, 127];
  return {
    nome: `TR${n}`, tipo: 'isolador', ligacao: 'triangulo-estrela', tensaoLinha, tensaoFase,
    potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null, secundario: novoCircuito(p, quadroId).trecho,
  };
}

// Antes da carga de um circuito: a ligação sai das fases, a placa e a tensão ficam por informar, e o trecho 2 leva o
// cabo e a instalação do trecho 1. O neutro do trecho 1 que a ligação não admite sai.
function comTrafoDaCarga(p: Projeto, c: Circuito): Circuito {
  const n = c.fases.length;
  const ligacao: LigacaoDaCarga = n === 3 ? 'triangulo-estrela' : 'monofasico';
  const { origemCabo, arranjo, tempCondutor, instalacao } = c.trecho;
  return {
    ...c, comNeutro: ligacao === 'monofasico' && n === 1,
    transformador: {
      nome: proximoNome(p), tipo: 'isolador', ligacao, tensaoLinha: null, tensaoFase: null, potencia: null, impedancia: null,
      perdasVazio: null, perdasTotais: null, comNeutro: n !== 2,
      secundario: { ...novoCircuito(p, c.quadroId).trecho, origemCabo, arranjo, tempCondutor, instalacao: structuredClone(instalacao) },
    },
  };
}

// Antes de um quadro ou antes da carga de um circuito.
export const marcarTrafo = (donoId: string): Mudanca => (e) => {
  const circuito = e.projeto.circuitos.find((c) => c.id === donoId);
  if (!circuito) {
    return noProjeto((p) => {
      const quadros = naLista(p.quadros, donoId, (q) => (q.transformador ? q : { ...q, transformador: novoTrafo(p, donoId) }));
      return quadros === p.quadros ? p : { ...p, quadros };
    })(e);
  }
  if (circuito.transformador) return e;
  let novo = noProjeto((p) => ({ ...p, circuitos: naLista(p.circuitos, donoId, (c) => comTrafoDaCarga(p, c)) }))(e);
  // A temperatura e a resistividade copiadas levam o que estiver por terminar nelas.
  for (const campo of ['temperatura', 'resistividadeSolo', 'tempCondutor']) {
    novo = comRascunho(novo, alvoDoSecundario(donoId), campo, e.rascunhos[donoId]?.[campo] ?? null);
  }
  return novo;
};

// Se há o que perder ao desmarcar: algo difere do recém-marcado, o nome inclusive, há texto por terminar ou o
// disjuntor depois dele tem dados próprios do curto-circuito.
// No circuito, o que há a perder são os dados da placa.
const DA_PLACA = ['tensaoLinha', 'tensaoFase', 'potencia', 'impedancia', 'perdasVazio', 'perdasTotais'] as const;
export function trafoAlterado({ projeto: p, rascunhos }: EstudoQuadros, quadroId: string): boolean {
  const { [alvoDoSecundario(quadroId)]: doDisjuntor = {} } = p.curto?.particulares ?? {};
  if (Object.keys(doDisjuntor).length) return true;
  const daCarga = p.circuitos.find((c) => c.id === quadroId)?.transformador;
  if (daCarga) {
    const c = p.circuitos.find((x) => x.id === quadroId)!;
    // O trecho 2 como sairia da marcação agora: o copiado do trecho 1 e o resto vazio.
    const copiado = comTrafoDaCarga(p, { ...c, transformador: undefined }).transformador!.secundario;
    return Boolean(rascunhos[alvoDoTrafo(quadroId)]) || DA_PLACA.some((campo) => daCarga[campo] !== null)
      || JSON.stringify(daCarga.secundario) !== JSON.stringify(copiado)
      // Os por terminar que a marcação copiou não contam.
      || Object.entries(rascunhos[alvoDoSecundario(quadroId)] ?? {}).some(([campo, texto]) => rascunhos[quadroId]?.[campo] !== texto);
  }
  const trafo = p.quadros.find((q) => q.id === quadroId)?.transformador;
  if (!trafo) return false;
  // O recém-marcado de agora, sem contar o nome deste entre os ocupados.
  const semEste = { ...p, quadros: p.quadros.map((q) => (q.id === quadroId ? { ...q, transformador: undefined } : q)) };
  return Boolean(rascunhos[alvoDoTrafo(quadroId)] || rascunhos[alvoDoSecundario(quadroId)])
    || JSON.stringify(trafo) !== JSON.stringify(novoTrafo(semEste, quadroId));
}

// `comNeutro`: o do circuito antes de marcar, para ele voltar ao que era.
export const retirarTrafo = (donoId: string, comNeutro?: boolean): Mudanca => (e) => semRascunhosDe(
  noProjeto((p) => (p.circuitos.some((c) => c.id === donoId)
    ? { ...p, circuitos: naLista(p.circuitos, donoId, ({ transformador: _, ...c }) => ({ ...c, ...(comNeutro !== undefined && { comNeutro }) })) }
    : semRecomecoSemTrafo({ ...p, quadros: naLista(p.quadros, donoId, ({ transformador: _, ...q }) => q) })))(e),
  alvosDoTrafo(donoId),
);

export const mudarTrafo = (donoId: string, parte: Partial<TrafoDaCarga>): Mudanca => (e) => (e.projeto.circuitos.some((c) => c.id === donoId)
  ? noCircuito(donoId, (c) => (c.transformador ? { ...c, transformador: { ...c.transformador, ...parte } } : c))
  : noProjeto((p) => noTrafo(p, donoId, (t) => ({ ...t, ...parte }))))(e);

export const escolherLigacao = (donoId: string, ligacao: LigacaoDaCarga): Mudanca => mudarTrafo(donoId, { ligacao });

// O autotransformador é sempre em estrela; o isolador volta ao triângulo-estrela, o padrão. O monofásico continua.
export const escolherTipoDoTrafo = (donoId: string, tipo: Transformador['tipo']): Mudanca => (e) => {
  const t = [...e.projeto.quadros, ...e.projeto.circuitos].find((x) => x.id === donoId)?.transformador;
  const ligacao = t?.ligacao === 'monofasico' ? t.ligacao : tipo === 'auto' ? 'estrela-estrela' : 'triangulo-estrela';
  return mudarTrafo(donoId, { tipo, ligacao })(e);
};

export type CampoDoTrafo = 'tensaoLinha' | 'tensaoFase' | 'potencia' | 'impedancia' | 'perdasVazio' | 'perdasTotais';
// `quadroId`: o do quadro ou o do circuito que tem o transformador.
export const escreverNoTrafo = (quadroId: string, campo: CampoDoTrafo, texto: string): Mudanca => (e) =>
  escreverNumero(alvoDoTrafo(quadroId), campo, texto, (p, v) => mudarTrafo(quadroId, { [campo]: v })({ ...e, projeto: p }).projeto, true)(e);

// null: somar desde a origem, o padrão.
export const escolherRecomeco = (motivo: string | null): Mudanca => noProjeto(({ recomecarNoTransformador: _, ...p }) =>
  (motivo === null ? p : { ...p, recomecarNoTransformador: { motivo } }));

// ---- Disjuntor geral na entrada ----

// Sem o campo, há o geral e ele é automático: o projeto só guarda o que difere disso.
export const escolherGeral = (quadroId: string, geral: Quadro['geral']): Mudanca => (e) => semRascunhosDe(noProjeto((p) => ({
  ...p,
  quadros: naLista(p.quadros, quadroId, ({ geral: _, ...q }) => (geral === undefined ? q : { ...q, geral })),
}))(e), geral === null ? [alvoDoGeral(quadroId)] : []);

// ---- Dados do unifilar ----

const SEM_DADOS: DadosDoUnifilar = { barramento: null, dps: null, reservas: null, entrada: '' };

// O campo do quadro existe enquanto há dado, gravado ou por terminar. Só com o texto por terminar, um app que não
// conhece estes dados abriria o estudo e o tomaria por pendência.
const noUnifilar = (id: string, mudar: (u: DadosDoUnifilar) => DadosDoUnifilar = (u) => u): Mudanca => (e) =>
  noProjeto((p) => ({ ...p, quadros: naLista(p.quadros, id, ({ unifilar, ...q }) => {
    const novo = mudar(unifilar ?? SEM_DADOS);
    const existe = novo.barramento !== null || novo.dps || novo.reservas !== null || novo.entrada
      || Object.keys(e.rascunhos[id] ?? {}).some(doUnifilar);
    return existe ? { ...q, unifilar: novo } : q;
  }) }))(e);

const DO_DPS = ['quantidade', 'tensao', 'corrente'] as const;
export type CampoDoUnifilar = 'barramento' | 'reservas' | (typeof DO_DPS)[number];
const doDps = (campo: CampoDoUnifilar) => DO_DPS.some((x) => x === campo);

// Nenhuma conta recusaria estes números depois: o que não serve fica por terminar já aqui.
export function recusaNoUnifilar(campo: CampoDoUnifilar, valor: number): string | null {
  const minimo = { quantidade: 1, reservas: 0 }[campo as string];
  if (minimo === undefined) return valor > 0 ? null : 'Informe um número maior que zero.';
  return Number.isInteger(valor) && valor >= minimo ? null : `Informe um número inteiro, a partir de ${minimo}.`;
}

export const escreverNoUnifilar = (quadroId: string, campo: CampoDoUnifilar, texto: string): Mudanca => (e) => {
  const valor = lerNumero(texto);
  const chave = DO_UNIFILAR + campo;
  if (texto.trim() && (valor === null || recusaNoUnifilar(campo, valor))) {
    return noUnifilar(quadroId)(comRascunho(e, quadroId, chave, texto));
  }
  return noUnifilar(quadroId, (u) => (doDps(campo) ? { ...u, dps: u.dps && { ...u.dps, [campo]: valor } } : { ...u, [campo]: valor }))(
    comRascunho(e, quadroId, chave, null));
};

export const escreverEntrada = (quadroId: string, entrada: string): Mudanca => noUnifilar(quadroId, (u) => ({ ...u, entrada }));

export const marcarDps = (quadroId: string, tem: boolean): Mudanca => (e) => (tem
  ? noUnifilar(quadroId, (u) => ({ ...u, dps: { quantidade: null, tensao: null, classe: 'II', corrente: null } }))(e)
  : noUnifilar(quadroId, (u) => ({ ...u, dps: null }))(DO_DPS.reduce((x, campo) => comRascunho(x, quadroId, DO_UNIFILAR + campo, null), e)));

export const mudarClasseDoDps = (quadroId: string, classe: Dps['classe']): Mudanca =>
  noUnifilar(quadroId, (u) => ({ ...u, dps: u.dps && { ...u.dps, classe } }));

export const escreverObservacao = (circuitoId: string, texto: string): Mudanca => noProjeto((p) =>
  ({ ...p, circuitos: naLista(p.circuitos, circuitoId, ({ observacao: _, ...c }) => (texto ? { ...c, observacao: texto } : c)) }));

// ---- Fatores de demanda ----

// O de uma parcela da instalação ou de um quadro, ou, sem a parcela, o fator único do quadro.
export type AlvoDoAjuste = { parcela: string } | { quadroId: string; parcela?: string };

export const chaveDoRascunho = (alvo: AlvoDoAjuste, campo: 'fator' | 'motivo'): [string, string] =>
  ['quadroId' in alvo ? alvo.quadroId : DO_PROJETO, alvo.parcela === undefined ? campo : `${campo}:${alvo.parcela}`];

export function ajusteDe(p: Projeto, alvo: AlvoDoAjuste): Ajuste | undefined {
  if ('quadroId' in alvo) {
    const quadro = p.quadros.find((q) => q.id === alvo.quadroId);
    return alvo.parcela === undefined ? quadro?.ajuste : quadro?.ajustes?.[alvo.parcela];
  }
  if (!alvo.parcela.startsWith(ESPECIFICO)) return p.ajustes[alvo.parcela];
  const id = alvo.parcela.slice(ESPECIFICO.length);
  return [...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir].find((c) => c.id === id)?.ajuste;
}

const trocar = (ajustes: Projeto['ajustes'], parcela: string, ajuste: Ajuste | undefined): Projeto['ajustes'] => {
  const { [parcela]: _, ...outros } = ajustes;
  return ajuste ? { ...outros, [parcela]: ajuste } : outros;
};

// Os da instalação. Quem altera o primeiro já nesta versão não precisa do aviso de que eles deixaram os alimentadores.
function comAjustes({ fatoresSoNoTotal, ...p }: Projeto, ajustes: Projeto['ajustes']): Projeto {
  const tem = (x: Projeto['ajustes']) => Object.values(x).some(Boolean);
  return { ...p, ajustes, ...(tem(ajustes) && (fatoresSoNoTotal || !tem(p.ajustes)) && { fatoresSoNoTotal: true }) };
}

// O campo do quadro existe enquanto há fator de parcela, gravado ou por terminar.
const comFatoresDoQuadro = (id: string): Mudanca => (e) => noProjeto((p) => ({ ...p, quadros: naLista(p.quadros, id, ({ ajustes = {}, ...q }) => {
  const existe = Object.keys(ajustes).length > 0 || Object.keys(e.rascunhos[id] ?? {}).some((campo) => /^(fator|motivo):/.test(campo));
  return existe ? { ...q, ajustes } : q;
}) }))(e);

function comAjuste(alvo: AlvoDoAjuste, ajuste: Ajuste | undefined): Mudanca {
  if ('quadroId' in alvo) {
    const { quadroId, parcela } = alvo;
    if (parcela === undefined) return mudarQuadro(quadroId, { ajuste });
    return noProjeto((p) => ({ ...p, quadros: naLista(p.quadros, quadroId, (q) => ({ ...q, ajustes: trocar(q.ajustes ?? {}, parcela, ajuste) })) }));
  }
  if (alvo.parcela.startsWith(ESPECIFICO)) return mudarCarga(alvo.parcela.slice(ESPECIFICO.length), { ajuste });
  return noProjeto((p) => comAjustes(p, trocar(p.ajustes, alvo.parcela, ajuste)));
}

// O fator alterado só entra no projeto com o motivo e entre 0 e 1; até lá, é texto por terminar.
// `daTabela`: o fator que a tabela dá agora, guardado quando o fator muda.
export const escreverAjuste = (alvo: AlvoDoAjuste, parte: { fator?: string; motivo?: string }, daTabela: number | null): Mudanca => (e) => {
  const antes = ajusteDe(e.projeto, alvo);
  const texto = (campo: 'fator' | 'motivo') => {
    const [id, nome] = chaveDoRascunho(alvo, campo);
    return parte[campo] ?? e.rascunhos[id]?.[nome]
      ?? (campo === 'motivo' ? antes?.motivo ?? '' : antes ? paraCampo(antes.fator) : '');
  };
  const [fator, motivo] = [texto('fator'), texto('motivo')];
  const rascunhos = (antesDeles: EstudoQuadros, guardar: boolean) => {
    const novo = (['fator', 'motivo'] as const).reduce(
      (x, campo) => comRascunho(x, ...chaveDoRascunho(alvo, campo), guardar ? (campo === 'fator' ? fator : motivo) : null), antesDeles,
    );
    return 'quadroId' in alvo && alvo.parcela !== undefined ? comFatoresDoQuadro(alvo.quadroId)(novo) : novo;
  };
  if (!fator.trim() && !motivo.trim()) return rascunhos(comAjuste(alvo, undefined)(e), false);
  const valor = lerNumero(fator);
  if (valor === null || valor < 0 || valor > 1 || !motivo.trim()) return rascunhos(e, true);
  const guardado = antes && antes.fator === valor ? antes.daTabela : daTabela;
  return rascunhos(comAjuste(alvo, { fator: valor, motivo, daTabela: guardado })(e), false);
};

// Os das parcelas e os das cargas específicas, com o que estiver por terminar. Os dos quadros ficam.
export const voltarTodosOsFatores: Mudanca = (e) => {
  const semAjuste = (c: Carga) => (c.ajuste ? { ...c, ajuste: undefined } : c);
  const novo = noProjeto((p) => ({
    ...comAjustes(p, {}),
    circuitos: p.circuitos.map((c) => ({ ...c, cargas: c.cargas.map(semAjuste) })),
    aDistribuir: p.aDistribuir.map(semAjuste),
  }))(e);
  return Object.keys(e.rascunhos[DO_PROJETO] ?? {}).filter((campo) => /^(fator|motivo):/.test(campo))
    .reduce((x, campo) => comRascunho(x, DO_PROJETO, campo, null), novo);
};

// ---- Curto-circuito ----

const FONTE_VAZIA: { [M in FonteDeCurto['modo']]: Extract<FonteDeCurto, { modo: M }> } = {
  transformador: FONTE_AUTOMATICA,
  corrente: { modo: 'corrente', maxima: null, minima: null },
};

const mudarCurto = (mudar: (c: Curto) => Curto): Mudanca => noProjeto((p) => {
  if (!p.curto) return p;
  const curto = mudar(p.curto);
  return curto === p.curto ? p : { ...p, curto };
});

// Desligar guarda os dados.
export const ligarCurto = (ligado: boolean): Mudanca => (e) => noProjeto((p) => {
  if (p.curto) return atualizarCurto({ ...p, curto: { ...p.curto, ligado } }, e.rascunhos);
  return ligado ? { ...p, curto: { ligado, fonte: fonteAutomatica(p.origem), disjuntores: [], particulares: {} } } : p;
})(e);

// A fonte que ninguém mexeu acompanha a origem.
export const mudarOrigem = (origem: Projeto['origem']): Mudanca => (e) => noProjeto((p) => comOrigem(p, origem, e.rascunhos))(e);

// Tira o texto por terminar dos campos que deixaram de existir.
const semCampos = (e: EstudoQuadros, alvoId: string, prefixo: string): EstudoQuadros =>
  Object.keys(e.rascunhos[alvoId] ?? {}).filter((campo) => campo.startsWith(prefixo))
    .reduce((x, campo) => comRascunho(x, alvoId, campo, null), e);

// Quem alimenta a instalação: o transformador próprio, a rede da rua ou só a corrente conhecida.
export type Alimentacao = 'proprio' | 'rua' | 'corrente';
// Trocar apaga os dados do outro: a tela pergunta antes, quando há o que perder.
export const trocarFonte = (quem: Alimentacao): Mudanca => (e) => {
  const fonte: FonteDeCurto = quem === 'corrente' ? FONTE_VAZIA.corrente : { ...FONTE_AUTOMATICA, alimenta: quem };
  return semCampos(mudarCurto((c) => ({ ...c, fonte }))(e), DO_CURTO, 'fonte.');
};

const mudarFonte = (parte: Record<string, unknown>): Mudanca => mudarCurto((c) => ({ ...c, fonte: { ...c.fonte, ...parte } as FonteDeCurto }));

export type CampoDaFonte = 'potencia' | 'impedancia' | 'perdasVazio' | 'perdasTotais' | 'potenciaDeCurto' | 'maxima' | 'minima';
type Transformadora = Extract<FonteDeCurto, { modo: 'transformador' }>;
// Mexer no transformador grava quem alimenta: a fonte que veio da 0.7.1 passa a ter as perdas opcionais.
const noTransformador = (mudar: (f: Transformadora) => Partial<Transformadora>): Mudanca => mudarCurto((c) => (c.fonte.modo !== 'transformador' ? c
  : { ...c, fonte: { ...c.fonte, alimenta: c.fonte.alimenta ?? 'proprio', ...mudar(c.fonte) } }));
const DA_TABELA = ['impedancia', 'perdasVazio', 'perdasTotais'] as const;

// O valor digitado passa a valer no lugar do estimado ou do de tabela.
export const escreverNaFonte = (campo: CampoDaFonte, texto: string): Mudanca => (e) =>
  escreverNumero(DO_CURTO, `fonte.${campo}`, texto, (p, v) => {
    const comOValor = { ...e, projeto: p };
    if (campo === 'potencia') return noTransformador(() => ({ potencia: v, ...(v !== null && { automatica: undefined }) }))(comOValor).projeto;
    if (DA_TABELA.some((x) => x === campo)) return noTransformador(() => ({ [campo]: v, ...(v !== null && { deTabela: undefined }) }))(comOValor).projeto;
    return mudarFonte({ [campo]: v })(comOValor).projeto;
  }, true)(e);

// Da lista: a estimada ou uma da tabela. Sem impedância nem perdas digitadas, as da tabela passam a valer.
export const escolherPotencia = (potencia: number | 'automatica'): Mudanca => (e) => {
  const semTexto = !DA_TABELA.some((x) => e.rascunhos[DO_CURTO]?.[`fonte.${x}`] !== undefined);
  return comRascunho(noTransformador((f) => ({
    ...(potencia === 'automatica' ? { automatica: true, potencia: null } : { automatica: undefined, potencia }),
    ...(semTexto && DA_TABELA.every((x) => f[x] === null) && { deTabela: true }),
  }))(e), DO_CURTO, 'fonte.potencia', null);
};

export const escolherTipo = (tipo: 'oleo' | 'seco'): Mudanca => noTransformador(() => ({ tipo }));

export const voltarATabela: Mudanca = (e) => DA_TABELA.reduce((x, campo) => comRascunho(x, DO_CURTO, `fonte.${campo}`, null),
  noTransformador(() => ({ deTabela: true, impedancia: null, perdasVazio: null, perdasTotais: null }))(e));

type CaboDaFonte = NonNullable<Extract<FonteDeCurto, { modo: 'transformador' }>['cabo']>;
const caboDaFonte = (p: Projeto) => (p.curto?.fonte.modo === 'transformador' ? p.curto.fonte.cabo : null);
export const mudarCaboDaFonte = (parte: Partial<CaboDaFonte>): Mudanca => noProjeto((p) => {
  const cabo = caboDaFonte(p);
  return cabo ? mudarFonte({ cabo: { ...cabo, ...parte } })({ projeto: p, rascunhos: {} } as EstudoQuadros).projeto : p;
});

// Começa com o cabo do alimentador da origem, que já está no projeto.
export const marcarCaboDaFonte = (tem: boolean): Mudanca => (e) => {
  const { origemCabo, arranjo } = (e.projeto.quadros.find((q) => q.paiId === null) ?? e.projeto.quadros[0]).alimentador;
  const cabo: CaboDaFonte = { origemCabo, arranjo, secao: null, neutro: null, condutoresPorFase: 1, comprimento: null };
  return semCampos(mudarFonte({ cabo: tem ? cabo : null })(e), DO_CURTO, 'fonte.cabo.');
};

export const escreverNoCaboDaFonte = (campo: 'comprimento' | 'condutoresPorFase', texto: string): Mudanca => (e) =>
  escreverNumero(DO_CURTO, `fonte.cabo.${campo}`, texto,
    (p, v) => mudarCaboDaFonte({ [campo]: v })({ ...e, projeto: p }).projeto, campo === 'comprimento')(e);

export const escolherCaboDaFonte = (escolha: EscolhaDoCabo, catalogo: Cabo[]): Mudanca => noProjeto((p) => {
  const antes = caboDaFonte(p);
  if (!antes) return p;
  const { familia, cabos } = comFamilia(p, antes, escolha, catalogo);
  return mudarCaboDaFonte(familia)({ projeto: { ...p, cabos }, rascunhos: {} } as EstudoQuadros).projeto;
});

export const acrescentarLinha = (linha: LinhaDeDisjuntor): Mudanca => mudarCurto((c) => ({ ...c, disjuntores: [...c.disjuntores, linha] }));

export const moverLinha = (id: string, passo: -1 | 1): Mudanca => mudarCurto((c) => {
  const i = c.disjuntores.findIndex((x) => x.id === id);
  if (i < 0 || !c.disjuntores[i + passo]) return c;
  const disjuntores = [...c.disjuntores];
  [disjuntores[i], disjuntores[i + passo]] = [disjuntores[i + passo], disjuntores[i]];
  return { ...c, disjuntores };
});

const DA_LINHA = (id: string) => `disjuntores.${id}.`;
export const excluirLinha = (id: string): Mudanca => (e) =>
  semCampos(mudarCurto((c) => ({ ...c, disjuntores: c.disjuntores.filter((x) => x.id !== id) }))(e), DO_CURTO, DA_LINHA(id));

export const mudarLinha = (id: string, mudar: (l: LinhaDeDisjuntor) => LinhaDeDisjuntor): Mudanca => mudarCurto((c) => {
  const disjuntores = naLista(c.disjuntores, id, mudar);
  return disjuntores === c.disjuntores ? c : { ...c, disjuntores };
});

// `caminho`: o campo dentro da linha, como `correntes.0.energia.desde`.
function noCaminho<T>(x: T, [chave, ...resto]: string[], mudar: (v: unknown) => unknown): T {
  const antes = (x as Record<string, unknown>)[chave];
  const depois = resto.length ? noCaminho(antes, resto, mudar) : mudar(antes);
  return (Array.isArray(x) ? x.map((v, i) => (i === Number(chave) ? depois : v)) : { ...x, [chave]: depois }) as T;
}

// Em branco, o disparo é o múltiplo da curva; nos outros, o número fica 0, que o cálculo toma por não informado.
export const escreverNaLinha = (id: string, caminho: string, texto: string): Mudanca => (e) =>
  escreverNumero(DO_CURTO, DA_LINHA(id) + caminho, texto, (p, v) => mudarLinha(id, (l) =>
    noCaminho(l, caminho.split('.'), () => v ?? (caminho.endsWith('disparo') ? null : 0)))({ ...e, projeto: p }).projeto, true)(e);

export const acrescentarNaLinha = (id: string, caminho: string, item: unknown): Mudanca =>
  mudarLinha(id, (l) => noCaminho(l, caminho.split('.'), (v) => [...(v as unknown[]), item]));

// O texto por terminar acompanha os itens que mudam de lugar.
export const retirarDaLinha = (id: string, caminho: string, indice: number): Mudanca => (e) => {
  const novo = mudarLinha(id, (l) => noCaminho(l, caminho.split('.'), (v) => (v as unknown[]).filter((_, i) => i !== indice)))(e);
  const prefixo = `${DA_LINHA(id)}${caminho}.`;
  const antes = Object.entries(e.rascunhos[DO_CURTO] ?? {}).filter(([campo]) => campo.startsWith(prefixo));
  return antes.reduce((x, [campo, texto]) => {
    const [i, ...resto] = campo.slice(prefixo.length).split('.');
    return Number(i) > indice ? comRascunho(x, DO_CURTO, `${prefixo}${[Number(i) - 1, ...resto].join('.')}`, texto) : x;
  }, semCampos(novo, DO_CURTO, prefixo));
};

// Os In que a faixa serve: os da série e os limites dela, menos os que uma faixa anterior já serve.
export const inDaFaixa = ({ correntes }: LinhaDeDisjuntor, faixa: number, serie: number[]): number[] => {
  const { de, ate } = correntes[faixa];
  return de > 0 && ate >= de ? [...new Set([de, ate, ...serie])].filter((x) => correntes.findIndex((f) => f.de > 0 && x >= f.de && x <= f.ate) === faixa).sort((a, b) => a - b) : [];
};

// ---- De um disjuntor ----

// Sem nada próprio, o disjuntor sai do registro.
export const mudarParticular = (alvo: string, mudar: (d: DisjuntorParticular) => DisjuntorParticular): Mudanca => mudarCurto((c) => {
  const { [alvo]: antes = {}, ...outros } = c.particulares;
  const depois = mudar(antes);
  const ficam = Object.fromEntries(Object.entries(depois).filter(([, v]) => v !== undefined));
  return { ...c, particulares: Object.keys(ficam).length ? { ...c.particulares, [alvo]: ficam } : outros };
});

export const escolherLinha = (alvo: string, linhaId: string): Mudanca =>
  mudarParticular(alvo, (d) => ({ ...d, linhaId: linhaId || undefined }));

// `tensao`: a entre fases onde o disjuntor está, até onde o kA vale. null tira o escolhido; o texto que o campo antigo deixou vai junto.
export const escolherKa = (alvo: string, ka: number | null, tensao: number): Mudanca => (e) =>
  comRascunho(mudarParticular(alvo, (d) => ({ ...d, capacidade: ka === null ? undefined : { ka, tensao } }))(e), alvo, `${DO_CURTO}:ka`, null);

export const escreverDisparo = (alvo: string, texto: string): Mudanca => (e) =>
  escreverNumero(alvo, `${DO_CURTO}:disparo`, texto,
    (p, v) => mudarParticular(alvo, (d) => ({ ...d, disparo: v ?? undefined }))({ ...e, projeto: p }).projeto, true)(e);

export const verificarDisparo = (verificar: boolean): Mudanca => mudarCurto(({ verificarDisparo: _, ...c }) =>
  (verificar ? { ...c, verificarDisparo: true } : c));

// Só o alvo do circuito leva a marca, que vale pelos dois trechos dele.
export const analisar = (circuitoId: string): Mudanca => mudarParticular(circuitoId, (d) => ({ ...d, analisar: true }));

// Há no curto-circuito dele algo digitado que dá trabalho refazer: aí se pergunta antes de retirar. O kA só se escolhe.
const DIGITADOS = ['disparo', 'linhaId', 'energia', 'conferido'] as const;
export const temDadosDigitados = ({ projeto, rascunhos }: EstudoQuadros, circuitoId: string): boolean =>
  [circuitoId, alvoDoSecundario(circuitoId)].some((alvo) => DIGITADOS.some((c) => projeto.curto?.particulares[alvo]?.[c] !== undefined)
    || rascunhos[alvo]?.[`${DO_CURTO}:disparo`] !== undefined);

// Sai tudo o que era do curto-circuito dele, nos dois trechos, com o texto por terminar: senão voltaria marcado ao abrir.
export const retirarDaAnalise = (circuitoId: string): Mudanca => (e) => {
  const alvos = [circuitoId, alvoDoSecundario(circuitoId)];
  const novo = mudarCurto((c) => ({ ...c, particulares: Object.fromEntries(Object.entries(c.particulares).filter(([a]) => !alvos.includes(a))) }))(e);
  return alvos.reduce((x, alvo) => semCampos(x, alvo, `${DO_CURTO}:`), novo);
};
