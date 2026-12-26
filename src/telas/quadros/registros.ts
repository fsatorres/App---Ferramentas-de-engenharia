// O que o app mudou sozinho num circuito com transformador, campo a campo: o texto do aviso e a volta às fases de
// antes saem só daqui. Não vai para o estudo.
import type { EstudoQuadros } from '../../estudos/tipos';
import { alvoDoTrafo, type Circuito, type Fase, type LigacaoDaCarga, type TrafoDaCarga } from '../../modulos/quadros/projeto';
import { paraCampo } from '../../nucleo/numeros';
import { escolherLigacao, escolherTipoDoTrafo, marcarTrafo, mudarCircuito, retirarTrafo, type Mudanca, type Tensoes, type Valores } from './edicao';

const CAMPOS = ['ligacao', 'tensao', 'neutro', 'neutroDaCarga'] as const;
type Campo = (typeof CAMPOS)[number];
type Registro<K extends Campo = Campo> = {
  de: Valores[K] | string | undefined; // na tensão, o texto que estava meio digitado; undefined: não se sabe
  para: Valores[K];
  fasesDe: number; // quantas fases havia
  dispensado?: boolean;
};
export type Registros = { [K in Campo]?: Registro<K> };
export type Acao = { fases: Fase[] } | { ligacao: LigacaoDaCarga } | { tipo: TrafoDaCarga['tipo'] } | { marcado: boolean };

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
// Sem diferença não há o que dizer; fica só para a volta, que devolve também o que a troca não mexeu.
const calado = (r: Registro) => igual(r.de, r.para);
const circuitoDe = (e: EstudoQuadros, id: string) => e.projeto.circuitos.find((c) => c.id === id);

function valoresDe({ comNeutro: neutro, transformador: t }: Circuito): Partial<Valores> {
  if (!t) return { neutro };
  const { ligacao, tensaoLinha, tensaoFase, comNeutro: neutroDaCarga } = t;
  return { neutro, ligacao, tensao: { tensaoLinha, tensaoFase }, neutroDaCarga };
}

function digitadoNaTensao(e: EstudoQuadros, id: string): string | undefined {
  const { tensaoLinha, tensaoFase } = e.rascunhos[alvoDoTrafo(id)] ?? {};
  return tensaoLinha === undefined ? tensaoFase : tensaoFase === undefined ? tensaoLinha : `${tensaoLinha}/${tensaoFase}`;
}

const filtrar = (registros: Registros, fica: (campo: Campo, r: Registro) => boolean): Registros =>
  Object.fromEntries(CAMPOS.filter((k) => registros[k] && fica(k, registros[k])).map((k) => [k, registros[k]]));

// Os que ainda valem: o campo está como o app o deixou, e nada se digita nele.
export function vivos(e: EstudoQuadros, id: string, registros: Registros): Registros {
  const c = circuitoDe(e, id);
  const agora = c ? valoresDe(c) : {};
  const digitando = digitadoNaTensao(e, id) !== undefined;
  const ficam = filtrar(registros, (k, r) => igual(agora[k], r.para) && !(k === 'tensao' && digitando));
  return Object.keys(ficam).length === Object.keys(registros).length ? registros : ficam;
}

export const dispensar = (registros: Registros): Registros =>
  Object.fromEntries(Object.entries(registros).map(([k, r]) => [k, calado(r) ? r : { ...r, dispensado: true }]));

// O que volta com este número de fases; texto meio digitado não volta.
const voltas = (registros: Registros, fases: number): Partial<Valores> => Object.fromEntries(
  Object.entries(filtrar(registros, (k, r) => r.fasesDe === fases && r.de !== undefined && !(k === 'tensao' && typeof r.de === 'string')))
    .map(([k, r]) => [k, r.de]));

// A mudança pedida num controle, com os acertos que ela traz, e os registros depois dela.
export function ajustar(e: EstudoQuadros, id: string, guardados: Registros, acao: Acao): [Mudanca, Registros] {
  const c = circuitoDe(e, id);
  const antes = vivos(e, id, guardados);
  const fasesDe = c?.fases.length ?? 0;
  const outroNumero = 'fases' in acao && acao.fases.length !== fasesDe;
  const mudanca = 'fases' in acao ? mudarCircuito(id, acao, outroNumero ? voltas(antes, acao.fases.length) : {})
    : 'ligacao' in acao ? escolherLigacao(id, acao.ligacao)
      : 'tipo' in acao ? escolherTipoDoTrafo(id, acao.tipo)
        : acao.marcado ? marcarTrafo(id) : retirarTrafo(id, voltas(antes, fasesDe).neutro);
  const novo = mudanca(e);
  const d = circuitoDe(novo, id);
  if (!c || !d) return [mudanca, {}]; // o do quadro não tem aviso
  const [era, ficou] = [valoresDe(c), valoresDe(d)];
  const depois: Record<string, Registro> = {};
  for (const k of CAMPOS) {
    const para = ficou[k];
    // A ligação escolhida é de quem a escolheu; o que ainda não havia não mudou.
    if (para === undefined || era[k] === undefined || (k === 'ligacao' && 'ligacao' in acao)) continue;
    const digitado = k === 'tensao' ? digitadoNaTensao(e, id) : undefined;
    if (digitado !== undefined && digitadoNaTensao(novo, id) !== undefined) continue;
    const de = digitado ?? era[k];
    const mudou = !igual(de, para);
    const r = antes[k];
    // Depois de “Entendi”, ou sem saber como era, a contagem recomeça.
    const x: Registro = r && !(mudou && (r.dispensado || r.de === undefined)) ? { ...r, para } : { de, para, fasesDe };
    if ((mudou || r || outroNumero) && (d.transformador || !calado(x))) depois[k] = x;
  }
  // Retirado o transformador, o circuito ficou sem neutro e não se sabe se já era assim: a tela manda conferir.
  if ('marcado' in acao && !d.transformador && !d.comNeutro && !depois.neutro) depois.neutro = { de: undefined, para: false, fasesDe };
  return [mudanca, depois as Registros];
}

const NOME_DA_LIGACAO: Record<LigacaoDaCarga, string> = {
  'triangulo-estrela': 'triângulo-estrela', 'estrela-estrela': 'estrela-estrela', monofasico: 'monofásico',
};
const vazia = (t: Tensoes) => t.tensaoLinha === null && t.tensaoFase === null;
const escrita = ({ tensaoLinha: l, tensaoFase: f }: Tensoes) => `${l === null ? '–' : paraCampo(l)}${f === null ? '' : `/${paraCampo(f)}`} V`;

function trechoDaTensao({ de, para }: Registro<'tensao'>, dele: string, monofasico: boolean): string {
  const ficou = `ficou em ${escrita(para)}${monofasico ? ', entre os dois condutores' : ''}`;
  if (typeof de !== 'object') return `o que estava digitado na tensão (“${de}”) foi descartado; ${vazia(para) ? 'informe a tensão de novo' : ficou}`;
  if (vazia(para)) return `a tensão depois ${dele}, de ${escrita(de)}, foi apagada: informe de novo`;
  return `a tensão depois ${dele} ${ficou} (${vazia(de) ? 'estava por informar' : `era ${escrita(de)}`})`;
}

// O aviso do circuito, só com o que ainda vale e não foi dispensado; null se nada.
export function textoDoAviso(e: EstudoQuadros, id: string, registros: Registros): string | null {
  const c = circuitoDe(e, id);
  if (!c) return null;
  const { ligacao, tensao, neutro, neutroDaCarga } = filtrar(vivos(e, id, registros), (_, r) => !r.dispensado && !calado(r));
  const agora = c.transformador?.ligacao;
  const doTrafo = [
    ...(ligacao ? [`a ligação do transformador passou a ${NOME_DA_LIGACAO[ligacao.para]}`] : []),
    ...(tensao ? [trechoDaTensao(tensao, ligacao ? 'dele' : 'do transformador', agora === 'monofasico')] : []),
  ];
  const semSaber = neutro && neutro.de === undefined;
  const motivoSemNeutro = agora === 'triangulo-estrela' ? ': no triângulo-estrela, o trecho antes do transformador não leva neutro' : '';
  const doNeutro = neutro && (semSaber ? 'o circuito está sem neutro: confira a marca “Com neutro”'
    : neutro.para ? 'o circuito ganhou neutro'
      : `o circuito ficou sem neutro${motivoSemNeutro}`);
  const partes = [
    ...(doTrafo.length ? [[...doTrafo, 'confira a placa'].join('; ')] : []),
    ...(doNeutro ? [doNeutro] : []),
    ...(neutroDaCarga ? [`a carga ficou ${neutroDaCarga.para ? 'com' : 'sem'} neutro`] : []),
  ];
  if (!partes.length) return null;
  const numero = c.numero.trim() || 'sem número';
  // Só o neutro tirado: uma frase direta.
  if (partes.length === 1 && !semSaber && neutro && !neutro.para) return `O app tirou o neutro do circuito ${numero}${motivoSemNeutro}.`;
  // Só o neutro que não se sabe como era: o app não mudou nada agora.
  const inicio = semSaber && partes.length === 1 ? '' : `O app ajustou o circuito ${numero}: `;
  return `${inicio}${partes.map((x, i) => (i || !inicio ? `${x[0].toUpperCase()}${x.slice(1)}` : x)).join('. ')}.`;
}
