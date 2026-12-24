import { useCallback, useEffect, useRef, useState } from 'react';
import { excluirEstudo, lerPerfil, listarEstudos, novoEstudo } from '../estudos/estudos';
import type { Cenario, Estudo } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import { camposDoCenario, cenarioComCampos, PADROES, type Campos } from './campos';
import { guardarLimite, lerUltimoLimite } from './preferencias';
import { useSalvamento } from './useSalvamento';

export type Meta = Partial<Pick<Estudo, 'nome' | 'cliente' | 'local' | 'responsavel' | 'registro' | 'art' | 'revisao'>>;

type Aberto = { estudo: Estudo; cenarioId: string; campos: Record<string, Campos> };

function montar(estudo: Estudo): Aberto {
  return {
    estudo,
    cenarioId: estudo.cenarios[0].id,
    campos: Object.fromEntries(estudo.cenarios.map((c) => [c.id, camposDoCenario(c)])),
  };
}

async function criar(): Promise<Estudo> {
  const [perfil, limite] = await Promise.all([lerPerfil(), lerUltimoLimite()]);
  const estudo = novoEstudo();
  return {
    ...estudo,
    responsavel: perfil.responsavel,
    registro: perfil.registro,
    cenarios: [{ ...estudo.cenarios[0], rascunho: { ...PADROES, ...limite } }],
  };
}

// O estudo que está na tela. O texto dos campos vive aqui; gravar nunca o reescreve.
export function useEstudoAberto() {
  const salvamento = useSalvamento();
  const { abrir: ler, agendar, descarregar, descartar, recuperar, zerar } = salvamento;
  const [aberto, definir] = useState<Aberto>();
  // Sempre a versão mais nova, mesmo entre duas renderizações.
  const atual = useRef<Aberto>(undefined);
  const pedido = useRef(0);
  const [erroAbertura, definirErroAbertura] = useState('');

  const mostrar = useCallback((a: Aberto) => {
    atual.current = a;
    definir(a);
  }, []);

  // Lê (ou cria) e mostra; um pedido mais novo cancela os anteriores.
  const carregar = useCallback(async (buscar: () => Promise<Estudo | undefined>) => {
    const meu = ++pedido.current;
    try {
      const estudo = (await buscar()) ?? (await criar());
      if (meu !== pedido.current) return;
      definirErroAbertura('');
      zerar();
      mostrar(montar(estudo));
    } catch (erro) {
      definirErroAbertura(`Não foi possível abrir os dados guardados neste navegador. ${mensagemDe(erro)}`);
    }
  }, [mostrar, zerar]);

  const maisRecente = useCallback(async () => {
    const [primeiro] = await listarEstudos();
    return primeiro && ler(primeiro.id);
  }, [ler]);

  useEffect(() => {
    void carregar(async () => {
      await recuperar();
      return maisRecente();
    });
  }, [carregar, maisRecente, recuperar]);

  const alterar = useCallback((mudar: (a: Aberto) => Aberto) => {
    if (!atual.current) return;
    const novo = mudar(atual.current);
    mostrar(novo);
    agendar(novo.estudo);
  }, [mostrar, agendar]);

  const mudarCampos = useCallback((mudanca: Campos) => {
    alterar((a) => {
      const campos = { ...a.campos[a.cenarioId], ...mudanca };
      if ('limitePct' in mudanca || 'limiteReferencia' in mudanca) void guardarLimite(campos);
      return {
        ...a,
        campos: { ...a.campos, [a.cenarioId]: campos },
        estudo: {
          ...a.estudo,
          cenarios: a.estudo.cenarios.map((c) => (c.id === a.cenarioId ? cenarioComCampos(c, campos) : c)),
        },
      };
    });
  }, [alterar]);

  const mudarMeta = useCallback((meta: Meta) => {
    alterar((a) => ({ ...a, estudo: { ...a.estudo, ...meta } }));
  }, [alterar]);

  const escolherCenario = useCallback((cenarioId: string) => {
    if (atual.current) mostrar({ ...atual.current, cenarioId });
  }, [mostrar]);

  const renomearCenario = useCallback((nome: string) => {
    alterar((a) => ({
      ...a,
      estudo: { ...a.estudo, cenarios: a.estudo.cenarios.map((c) => (c.id === a.cenarioId ? { ...c, nome } : c)) },
    }));
  }, [alterar]);

  // O novo cenário começa como cópia do aberto.
  const adicionarCenario = useCallback(() => {
    alterar((a) => {
      if (a.estudo.cenarios.length >= 4) return a;
      const nomes = new Set(a.estudo.cenarios.map((c) => c.nome));
      let numero = a.estudo.cenarios.length + 1;
      while (nomes.has(`Cenário ${numero}`)) numero += 1;
      const campos = { ...a.campos[a.cenarioId] };
      const cenario: Cenario = cenarioComCampos(
        { id: crypto.randomUUID(), nome: `Cenário ${numero}`, entrada: null, rascunho: null }, campos,
      );
      return {
        cenarioId: cenario.id,
        campos: { ...a.campos, [cenario.id]: campos },
        estudo: { ...a.estudo, cenarios: [...a.estudo.cenarios, cenario] },
      };
    });
  }, [alterar]);

  const excluirCenario = useCallback(() => {
    alterar((a) => {
      const cenarios = a.estudo.cenarios.filter((c) => c.id !== a.cenarioId);
      if (cenarios.length === 0) return a;
      return { ...a, cenarioId: cenarios[0].id, estudo: { ...a.estudo, cenarios } };
    });
  }, [alterar]);

  const abrir = useCallback(async (id: string) => {
    await descarregar();
    if (atual.current?.estudo.id !== id) await carregar(() => ler(id));
  }, [descarregar, carregar, ler]);

  const novo = useCallback(async () => {
    await descarregar();
    await carregar(async () => undefined);
  }, [descarregar, carregar]);

  const excluir = useCallback(async (id: string) => {
    descartar(id);
    await excluirEstudo(id);
    if (atual.current?.estudo.id === id) await carregar(maisRecente);
  }, [descartar, carregar, maisRecente]);

  // Depois de importar: mostra o estudo pedido como está no banco.
  const recarregar = useCallback(async (id: string) => {
    await carregar(() => ler(id));
  }, [carregar, ler]);

  return {
    ...aberto, erroAbertura, salvamento, mudarCampos, mudarMeta, escolherCenario, renomearCenario,
    adicionarCenario, excluirCenario, abrir, novo, excluir, recarregar,
  };
}

export type EstudoAberto = ReturnType<typeof useEstudoAberto>;
