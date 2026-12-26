// O que mudou sozinho num circuito com transformador (ao marcar, trocar as fases ou a ligação): um aviso por circuito,
// guardado acima das abas, até a pessoa dispensar, o circuito sair ou o que ele diz deixar de valer.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { Circuito, Fase, LigacaoDaCarga } from '../../modulos/quadros/projeto';
import {
  avisoDaMarcacao, avisoDaMudanca, escolherLigacao, marcarTrafo, mudarCircuito, retirarTrafo, type Mudanca,
} from './edicao';
import type { Editar } from './useProjeto';

type Controle = 'fases' | 'ligacao' | 'marca'; // no detalhe, o aviso fica junto dele
type Entrada = {
  texto: string | null;
  controle: Controle;
  estado: string; // o circuito logo depois da mudança: diferente disso, `antes` já não serve
  dito: string; // a parte dele de que o texto fala
  comTensao: boolean;
  antes: Circuito | undefined; // o de antes das trocas de fases, para voltar a ele
  origem: HTMLElement | null; // o controle usado
  naTabela: boolean;
  vista: boolean;
};

const retrato = ({ fases, comNeutro, transformador: t }: Circuito, comTensao: boolean) => JSON.stringify([
  fases, comNeutro, t && [t.ligacao, t.tipo, t.comNeutro, ...(comTensao ? [t.tensaoLinha, t.tensaoFase] : [])],
]);

export function useAvisosDosCircuitos(estudo: EstudoQuadros, editar: Editar) {
  const [entradas, definir] = useState<Record<string, Entrada>>({});
  const atual = useRef({ estudo, entradas });
  atual.current = { estudo, entradas };

  useEffect(() => {
    definir((antes) => {
      let mudou = false;
      const depois: Record<string, Entrada> = {};
      for (const [id, x] of Object.entries(antes)) {
        const c = estudo.projeto.circuitos.find((y) => y.id === id);
        const vale = c && x.texto !== null && retrato(c, x.comTensao) === x.dito;
        const lembra = c && x.antes && retrato(c, true) === x.estado;
        if (c && (vale || lembra)) depois[id] = (vale || x.texto === null) && (lembra || !x.antes) ? x
          : { ...x, texto: vale ? x.texto : null, antes: lembra ? x.antes : undefined };
        mudou ||= depois[id] !== x;
      }
      return mudou ? depois : antes;
    });
  }, [estudo.projeto]);

  const mudar = useCallback((
    id: string, mudanca: Mudanca, controle: Controle, dizer: (antes: Circuito, depois: Circuito) => string | null,
    antes?: Circuito, origem = document.activeElement as HTMLElement | null,
  ) => {
    const { estudo: e } = atual.current;
    const c = e.projeto.circuitos.find((x) => x.id === id);
    const d = mudanca(e).projeto.circuitos.find((x) => x.id === id);
    editar(mudanca);
    if (!c || !d) return;
    const comTensao = controle !== 'marca';
    definir((todas) => ({
      ...todas,
      [id]: {
        texto: dizer(c, d), controle, estado: retrato(d, true), dito: retrato(d, comTensao), comTensao, antes, origem,
        naTabela: Boolean(origem?.closest('.circuitos')), vista: false,
      },
    }));
  }, [editar]);

  const acoes = useMemo(() => ({
    trocarFases(id: string, fases: Fase[], origem?: HTMLElement) {
      const { estudo: e, entradas: todas } = atual.current;
      const c = e.projeto.circuitos.find((x) => x.id === id);
      if (!c) return;
      const guardada = todas[id];
      const antes = guardada?.antes && retrato(c, true) === guardada.estado ? guardada.antes : c;
      mudar(id, mudarCircuito(id, { fases }, antes), 'fases', (x, y) => avisoDaMudanca(x, y, 'fases'), antes, origem);
    },
    // O do quadro não tem aviso: `mudar` só aplica.
    trocarLigacao: (id: string, ligacao: LigacaoDaCarga) =>
      mudar(id, escolherLigacao(id, ligacao), 'ligacao', (x, y) => avisoDaMudanca(x, y, 'ligacao')),
    marcar: (id: string) => mudar(id, marcarTrafo(id), 'marca', avisoDaMarcacao),
    retirar: (id: string, comNeutro: boolean | undefined, origem: HTMLElement | null) => mudar(
      id, retirarTrafo(id, comNeutro), 'marca',
      // Sem saber como era antes, o neutro que o transformador não admitia não volta sozinho.
      (c) => (comNeutro === undefined && !c.comNeutro ? 'O circuito está sem neutro: confira a marca “Com neutro”.' : null),
      undefined, origem,
    ),
    dispensar: (id: string) => definir((todas) => (todas[id] ? { ...todas, [id]: { ...todas[id], texto: null } } : todas)),
  }), [mudar]);

  // Entre a mudança e o efeito acima, o aviso que já não vale não se mostra.
  const ver = useCallback((id: string) => {
    const x = entradas[id];
    const c = x && estudo.projeto.circuitos.find((y) => y.id === id);
    return c && x.texto !== null && retrato(c, x.comTensao) === x.dito ? x : undefined;
  }, [entradas, estudo.projeto]);

  return useMemo(() => ({ ...acoes, ver }), [acoes, ver]);
}

export const AvisosDosCircuitos = createContext<ReturnType<typeof useAvisosDosCircuitos> | null>(null);
export const useAvisos = () => useContext(AvisosDosCircuitos)!;

// `lugar`: a tabela, ou o controle do detalhe junto do qual se está.
export function AvisoDoCircuito({ id, lugar }: { id: string; lugar: 'tabela' | Controle }) {
  const { ver, dispensar } = useAvisos();
  const x = ver(id);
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
      <span>{x.texto}</span>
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
