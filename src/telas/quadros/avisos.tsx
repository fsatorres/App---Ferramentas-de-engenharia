// O que mudou sozinho num circuito com transformador (ao marcar, trocar as fases ou a ligação): um aviso por circuito,
// até a pessoa dispensar, o circuito sair ou o estudo ser trocado. Guardado acima das páginas; não vai para o estudo.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { alvoDoTrafo, type Circuito, type Fase, type LigacaoDaCarga } from '../../modulos/quadros/projeto';
import {
  avisoDaMarcacao, avisoDaMudanca, escolherLigacao, marcarTrafo, mudarCircuito, retirarTrafo, semAMeioDigitar, type Mudanca,
} from './edicao';
import type { Editar } from './useProjeto';

type Controle = 'fases' | 'ligacao' | 'marca'; // no detalhe, o aviso fica junto dele
type Motivo = Controle | 'retirada';
type Entrada = {
  base: Circuito | undefined; // o de antes da primeira mudança ainda não dispensada: o texto é a diferença dele ao de agora
  visto: Circuito; // o de depois da última mudança já contada
  volta: Partial<Record<number, Circuito>> | undefined; // o último com cada número de fases, para voltar a ele
  motivo: Motivo;
  controle: Controle;
  origem: HTMLElement | null; // o controle usado
  naTabela: boolean;
  vista: boolean;
};
export type Entradas = Record<string, Entrada>;

// As entradas de um estudo; com outro na tela, ou nenhum, começam vazias.
export function useEntradasDosAvisos(estudoId: string | undefined): [Entradas, Dispatch<SetStateAction<Entradas>>] {
  const [guardadas, definir] = useState({ estudo: estudoId, entradas: {} as Entradas });
  if (guardadas.estudo !== estudoId) definir({ estudo: estudoId, entradas: {} });
  const mudar = useCallback((m: SetStateAction<Entradas>) => definir((g) => {
    const entradas = typeof m === 'function' ? m(g.entradas) : m;
    return entradas === g.entradas ? g : { ...g, entradas };
  }), []);
  return [guardadas.entradas, mudar];
}

const DO_TRAFO = ['ligacao', 'tipo', 'comNeutro', 'tensaoLinha', 'tensaoFase'] as const;
const retrato = ({ fases, comNeutro, transformador: t }: Circuito) => JSON.stringify([fases, comNeutro, t && DO_TRAFO.map((k) => t[k])]);

// Uma mudança feita em outro lugar: o que a pessoa escreveu passa a valer também no de antes, e deixa de ser dito.
// Trocar só as fases (como faz “Sugerir fases”) não tira nada do aviso. A volta às fases de antes já não serve.
function acompanhar(x: Entrada, c: Circuito): Entrada {
  if (retrato(c) === retrato(x.visto)) return x;
  const [agora, visto] = [c.transformador, x.visto.transformador];
  let { base } = x;
  if (Boolean(agora) !== Boolean(visto)) base = undefined;
  else if (base) {
    if (c.comNeutro !== x.visto.comNeutro) base = { ...base, comNeutro: c.comNeutro };
    if (agora && visto && base.transformador) {
      const escritos = Object.fromEntries(DO_TRAFO.filter((k) => agora[k] !== visto[k]).map((k) => [k, agora[k]]));
      base = { ...base, transformador: { ...base.transformador, ...escritos } };
    }
  }
  return { ...x, base, visto: c, volta: undefined };
}

function textoDoAviso({ base, motivo }: Entrada, c: Circuito, meioDigitada: boolean): string | null {
  if (!base) return null;
  if (motivo === 'retirada') return !c.transformador && !c.comNeutro ? 'O circuito está sem neutro: confira a marca “Com neutro”.' : null;
  if (motivo === 'marca') return c.transformador && c.comNeutro !== base.comNeutro ? avisoDaMarcacao(base) : null;
  return avisoDaMudanca(base, c, motivo, meioDigitada);
}

export function useAvisosDosCircuitos(
  estudo: EstudoQuadros, editar: Editar, [entradas, definir]: [Entradas, Dispatch<SetStateAction<Entradas>>],
) {
  const atual = useRef({ estudo, entradas });
  atual.current = { estudo, entradas };

  useEffect(() => {
    definir((antes) => {
      let mudou = false;
      const depois: Entradas = {};
      for (const [id, x] of Object.entries(antes)) {
        const c = estudo.projeto.circuitos.find((y) => y.id === id);
        if (c) depois[id] = acompanhar(x, c);
        mudou ||= depois[id] !== x;
      }
      return mudou ? depois : antes;
    });
  }, [estudo.projeto, definir]);

  const mudar = useCallback((
    id: string, mudanca: Mudanca, motivo: Motivo, origem = document.activeElement as HTMLElement | null,
  ) => {
    const { estudo: e, entradas: todas } = atual.current;
    const achado = e.projeto.circuitos.find((x) => x.id === id);
    const d = mudanca(e).projeto.circuitos.find((x) => x.id === id);
    editar(mudanca);
    if (!achado || !d) return;
    const t = achado.transformador;
    // A tensão meio digitada não se sabe qual era.
    const c = t ? { ...achado, transformador: semAMeioDigitar(t, e.rascunhos[alvoDoTrafo(id)]) } : achado;
    const x = todas[id] && acompanhar(todas[id], achado);
    const trocas = motivo === 'fases' || motivo === 'ligacao';
    let base = trocas ? x?.base ?? c : motivo === 'marca' ? { ...d, comNeutro: c.comNeutro } : c;
    // A ligação é a escolhida à mão: só o que veio junto com ela é dito.
    if (motivo === 'ligacao' && base.transformador && d.transformador) {
      base = { ...base, transformador: { ...base.transformador, ligacao: d.transformador.ligacao } };
    }
    definir((outras) => ({
      ...outras,
      [id]: {
        base: motivo === 'retirada' && d.comNeutro ? undefined : base, visto: d,
        volta: motivo === 'fases' ? { ...x?.volta, [c.fases.length]: c } : undefined,
        // Depois de uma troca de fases, o aviso continua a falar delas.
        motivo: motivo === 'ligacao' && x?.base && x.motivo === 'fases' ? 'fases' : motivo,
        controle: motivo === 'retirada' ? 'marca' : motivo,
        origem, naTabela: Boolean(origem?.closest('.circuitos')), vista: false,
      },
    }));
  }, [editar, definir]);

  const acoes = useMemo(() => ({
    trocarFases(id: string, fases: Fase[], origem?: HTMLElement) {
      const { estudo: e, entradas: todas } = atual.current;
      const c = e.projeto.circuitos.find((x) => x.id === id);
      if (!c) return;
      const antes = todas[id] && acompanhar(todas[id], c).volta?.[fases.length];
      mudar(id, mudarCircuito(id, { fases }, antes), 'fases', origem);
    },
    // O do quadro não tem aviso: `mudar` só aplica.
    trocarLigacao: (id: string, ligacao: LigacaoDaCarga) => mudar(id, escolherLigacao(id, ligacao), 'ligacao'),
    marcar: (id: string) => mudar(id, marcarTrafo(id), 'marca'),
    // Sem saber como era antes, o neutro que o transformador não admitia não volta sozinho.
    retirar(id: string, comNeutro: boolean | undefined, origem: HTMLElement | null) {
      mudar(id, retirarTrafo(id, comNeutro), 'retirada', origem);
    },
    // Recomeça a contagem; a volta às fases de antes continua.
    dispensar: (id: string) => definir((todas) => (todas[id] ? { ...todas, [id]: { ...todas[id], base: undefined } } : todas)),
  }), [mudar, definir]);

  const ver = useCallback((id: string) => {
    const guardada = entradas[id];
    const c = guardada && estudo.projeto.circuitos.find((y) => y.id === id);
    if (!c) return undefined;
    const meio = estudo.rascunhos[alvoDoTrafo(id)];
    const texto = textoDoAviso(acompanhar(guardada, c), c, meio?.tensaoLinha !== undefined || meio?.tensaoFase !== undefined);
    return texto === null ? undefined : { entrada: guardada, texto };
  }, [entradas, estudo]);

  return useMemo(() => ({ ...acoes, ver }), [acoes, ver]);
}

export const AvisosDosCircuitos = createContext<ReturnType<typeof useAvisosDosCircuitos> | null>(null);
export const useAvisos = () => useContext(AvisosDosCircuitos)!;

// `lugar`: a tabela, ou o controle do detalhe junto do qual se está.
export function AvisoDoCircuito({ id, lugar }: { id: string; lugar: 'tabela' | Controle }) {
  const { ver, dispensar } = useAvisos();
  const aviso = ver(id);
  const x = aviso?.entrada;
  const aqui = x && (lugar === 'tabela' || lugar === x.controle);
  const caixa = useRef<HTMLDivElement>(null);
  // Vem à vista uma vez só, onde foi a mudança.
  useEffect(() => {
    if (!aqui || x.vista || (lugar === 'tabela') !== x.naTabela) return;
    x.vista = true;
    caixa.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [aqui, x, lugar]);
  if (!aqui) return null;
  return (
    <div ref={caixa} className="aviso aviso-do-circuito" role="status">
      <span>{aviso!.texto}</span>
      <button type="button" onClick={() => {
        dispensar(id);
        // O controle usado pode ter saído da tela; aí vai para as fases na tabela.
        (x.origem?.isConnected ? x.origem : document.querySelector<HTMLElement>(`tr[data-id="${id}"] [data-col="Fases"]`))?.focus();
      }}>
        Entendi
      </button>
    </div>
  );
}
