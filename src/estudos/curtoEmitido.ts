// O que a emissão guarda do curto-circuito, e o que mudou nele desde então, em português.
import type { CurtoNoPonto, ResultadoCurto, Verificacao } from '../modulos/quadros/curto';
import { CAMPOS } from '../modulos/quadros/onde';
import { alvosDeDisjuntor, semParticularesSoltos, type Curto, type DisjuntorParticular } from '../modulos/quadros/projeto';
import { DO_CURTO, doCurto } from '../modulos/quadros/rascunhos';
import { canonico } from './estudos';
import type { EstudoQuadros } from './tipos';

export type SituacaoEmitida = Verificacao['classe'];
type LinhaEmitida = {
  alvoId: string; maxima: number | null; minima: number | null; // A: no disjuntor e no fim da linha
  capacidade: number | null; linhaId: string | null; // kA; a linha de disjuntores usada
  interrompe: SituacaoEmitida; dispara: SituacaoEmitida | null; aquece: SituacaoEmitida | null; // null: não se aplica
};
export type CurtoEmitido = Omit<Curto, 'ligado'> & {
  origem: CurtoNoPonto; quadros: ({ quadroId: string } & CurtoNoPonto)[]; linhas: LinhaEmitida[];
  porTerminar?: string[]; // onde havia texto por terminar: um disjuntor, pelo alvo, `curto.fonte` ou `curto.disjuntores`
};

export function curtoEmitidoDe({ projeto: p, rascunhos }: EstudoQuadros, r: ResultadoCurto | undefined): CurtoEmitido | undefined {
  if (!r) return undefined;
  const existem = alvosDeDisjuntor(p);
  const { fonte, disjuntores, particulares } = structuredClone(semParticularesSoltos(p, existem).curto!);
  const porTerminar = Object.entries(rascunhos).flatMap(([alvo, campos]) => Object.keys(campos).filter((campo) => doCurto(alvo, campo))
    .flatMap((campo) => (alvo === DO_CURTO ? `${alvo}.${campo.split('.')[0]}` : existem.has(alvo) ? alvo : [])));
  return {
    fonte, disjuntores, particulares, origem: { ...r.origem },
    quadros: Object.entries(r.quadros).map(([quadroId, ponto]) => ({ quadroId, ...ponto })),
    linhas: Object.entries(r.linhas).map(([alvoId, l]) => ({
      alvoId, maxima: l.noInicio.maxima, minima: l.minimaNoFim, capacidade: l.capacidade, linhaId: l.linha?.id ?? null,
      interrompe: l.interrupcao.classe, dispara: l.disparo?.classe ?? null, aquece: l.cabo?.classe ?? null,
    })),
    ...(porTerminar.length && { porTerminar: [...new Set(porTerminar)].sort() }),
  };
}

// ---- Comparação ----

const mesmo = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number'
  ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) : canonico(a) === canonico(b));
const enumerar = (itens: string[]) => (itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : itens.join(''));
// Os nomes do que difere, na ordem de `nomes`.
const diferem = <T extends object>(a: T, b: T, nomes: { [K in keyof T]?: string }): string[] =>
  (Object.keys(nomes) as (keyof T)[]).filter((k) => !mesmo(a[k], b[k])).map((k) => nomes[k]!);

function naFonte({ fonte: a }: CurtoEmitido, { fonte: b }: CurtoEmitido): string[] {
  if (a.modo !== b.modo) return ['tipo de fonte do curto-circuito'];
  const { modo: _, ...campos } = b;
  const mudou = diferem<object>(a, b, Object.fromEntries(Object.keys(campos).map((k) => [k, CAMPOS[k]])));
  return mudou.length ? [`fonte do curto-circuito (${enumerar(mudou)})`] : [];
}

function nasLinhas({ disjuntores: a }: CurtoEmitido, { disjuntores: b }: CurtoEmitido): string[] {
  const dizer = ({ nome }: { nome: string }, oQue: string) => `linha de disjuntores “${nome.trim() || 'sem nome'}” (${oQue})`;
  const ficam = (x: typeof a, y: typeof a) => x.filter((l) => y.some((m) => m.id === l.id)).map((l) => l.id);
  return [
    ...b.flatMap((l) => {
      const antes = a.find((x) => x.id === l.id);
      if (!antes) return dizer(l, 'incluída');
      const mudou = diferem(antes, l, { nome: 'nome', fonte: 'catálogo citado', curvas: CAMPOS.curvas, capacidades: CAMPOS.capacidades, correntes: CAMPOS.correntes });
      return mudou.length ? dizer(l, enumerar(mudou)) : [];
    }),
    ...a.filter((l) => !b.some((x) => x.id === l.id)).map((l) => dizer(l, 'excluída')),
    ...(mesmo(ficam(a, b), ficam(b, a)) ? [] : ['ordem das linhas de disjuntores']), // vale a primeira que serve
  ];
}

const DO_DISJUNTOR = {
  linhaId: 'escolha da linha de disjuntores', capacidade: 'capacidade de interrupção própria', disparo: 'corrente de disparo própria', energia: 'I²t próprio',
} as const satisfies { [K in keyof DisjuntorParticular]?: string };
const conferencia = (antes: unknown, agora: unknown) => (mesmo(antes, agora) ? []
  : [`conferência no catálogo${antes && agora ? '' : agora ? ' (feita)' : ' (retirada)'}`]);

export type MudancasNoCurto = { projeto: string[]; de: (alvoId: string) => string[] };

export function mudancasNoCurto(antes: CurtoEmitido | undefined, agora: CurtoEmitido | undefined): MudancasNoCurto {
  if (!antes || !agora) {
    return { projeto: antes ? ['verificação de curto-circuito (desligada)'] : agora ? ['verificação de curto-circuito (ligada)'] : [], de: () => [] };
  }
  const espera = ({ porTerminar = [] }: CurtoEmitido, lugar: string) => porTerminar.includes(lugar);
  const porTerminar = (lugar: string, onde: string) => (espera(antes, lugar) === espera(agora, lugar) ? [] : [`campo por terminar ${onde}`]);
  const linhaDe = (x: CurtoEmitido, alvo: string) => x.linhas.find((l) => l.alvoId === alvo);
  const quadroDe = (x: CurtoEmitido, alvo: string) => x.quadros.find((q) => q.quadroId === alvo);
  return {
    projeto: [
      ...naFonte(antes, agora), ...porTerminar('curto.fonte', 'na fonte do curto-circuito'),
      ...(mesmo(antes.origem.maxima, agora.origem.maxima) ? [] : ['Ik máxima na origem']),
      ...nasLinhas(antes, agora), ...porTerminar('curto.disjuntores', 'nas linhas de disjuntores'),
    ],
    de: (alvo) => {
      const [a, b] = [linhaDe(antes, alvo), linhaDe(agora, alvo)];
      const [meu, novo] = [antes.particulares[alvo] ?? {}, agora.particulares[alvo] ?? {}];
      const proprios = diferem(meu, novo, DO_DISJUNTOR);
      const noQuadro = mesmo(quadroDe(antes, alvo)?.maxima, quadroDe(agora, alvo)?.maxima) ? [] : ['Ik máxima no quadro'];
      if (!a !== !b) return [...noQuadro, `verificações de curto-circuito (${b ? 'incluídas' : 'retiradas'})`];
      return [
        ...noQuadro, ...proprios, ...conferencia(meu.conferido, novo.conferido), ...porTerminar(alvo, 'nos valores próprios do disjuntor'),
        ...(a && b ? diferem(a, b, {
          maxima: 'Ik máxima no disjuntor', minima: 'Ik mínima no fim da linha',
          // A mudança do valor próprio ou da escolha já diz o motivo.
          ...(!proprios.includes(DO_DISJUNTOR.capacidade) && { capacidade: 'capacidade de interrupção' }),
          ...(!proprios.includes(DO_DISJUNTOR.linhaId) && { linhaId: 'linha de disjuntores usada' }),
          interrompe: 'resultado da interrupção', dispara: 'resultado do disparo instantâneo', aquece: 'resultado do aquecimento do cabo',
        }) : []),
      ];
    },
  };
}
