// Os avisos do que mudou sozinho num circuito com transformador: um por circuito, até a pessoa dispensar, o circuito
// sair ou o estudo ser trocado. O que cada um diz sai dos registros. Guardado acima das páginas; não vai para o estudo.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { Fase, LigacaoDaCarga, TrafoDaCarga } from '../../modulos/quadros/projeto';
import { ajustar, dispensar, textoDoAviso, vivos, type Acao, type Registros } from './registros';
import type { Editar } from './useProjeto';

type Controle = 'fases' | 'ligacao' | 'marca'; // no detalhe, o aviso fica junto dele
type Entrada = {
  registros: Registros;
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

export function useAvisosDosCircuitos(
  estudo: EstudoQuadros, editar: Editar, [entradas, definir]: [Entradas, Dispatch<SetStateAction<Entradas>>],
) {
  const atual = useRef({ estudo, entradas });
  atual.current = { estudo, entradas };

  // O registro do campo que a pessoa mudou sai de vez, mesmo que ela volte ao valor de antes.
  useEffect(() => {
    definir((antes) => {
      const depois = Object.fromEntries(Object.entries(antes).flatMap(([id, x]) => {
        const registros = vivos(estudo, id, x.registros);
        return !Object.keys(registros).length ? [] : [[id, registros === x.registros ? x : { ...x, registros }]];
      }));
      const ids = Object.keys(antes);
      return ids.length === Object.keys(depois).length && ids.every((id) => depois[id] === antes[id]) ? antes : depois;
    });
  }, [estudo, definir]);

  const acoes = useMemo(() => {
    const mudar = (id: string, acao: Acao, controle: Controle, origem = document.activeElement as HTMLElement | null) => {
      const { estudo: e, entradas: todas } = atual.current;
      const [mudanca, registros] = ajustar(e, id, todas[id]?.registros ?? {}, acao);
      editar(mudanca);
      definir((outras) => ({
        ...outras, [id]: { registros, controle, origem, naTabela: Boolean(origem?.closest('.circuitos')), vista: false },
      }));
    };
    return {
      trocarFases: (id: string, fases: Fase[], origem?: HTMLElement) => mudar(id, { fases }, 'fases', origem),
      trocarLigacao: (id: string, ligacao: LigacaoDaCarga) => mudar(id, { ligacao }, 'ligacao'),
      trocarTipo: (id: string, tipo: TrafoDaCarga['tipo']) => mudar(id, { tipo }, 'ligacao'),
      marcar: (id: string) => mudar(id, { marcado: true }, 'marca'),
      retirar: (id: string, origem: HTMLElement | null) => mudar(id, { marcado: false }, 'marca', origem),
      dispensar: (id: string) => definir((todas) => (todas[id]
        ? { ...todas, [id]: { ...todas[id], registros: dispensar(todas[id].registros) } } : todas)),
    };
  }, [editar, definir]);

  const ver = useCallback((id: string) => {
    const entrada = entradas[id];
    const texto = entrada && textoDoAviso(estudo, id, entrada.registros);
    return texto ? { entrada, texto } : undefined;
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
