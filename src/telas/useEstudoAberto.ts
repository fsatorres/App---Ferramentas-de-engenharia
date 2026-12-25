import { useCallback, useEffect, useRef, useState } from 'react';
import { comEmissao } from '../estudos/emissao';
import { excluirEstudo, lerPerfil, listarEstudos, novoEstudo, salvarEstudo } from '../estudos/estudos';
import type { Cenario, Emissao, Estudo, EstudoQuadros, EstudoQueda } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import { camposDoCenario, cenarioComCampos, comMudanca, filtrosPadrao, PADROES, type Campos } from './campos';
import { guardarLimite, lerUltimoLimite } from './preferencias';
import { useSalvamento } from './useSalvamento';

export type Meta = Partial<Pick<Estudo, 'nome' | 'cliente' | 'local' | 'responsavel' | 'registro' | 'art' | 'revisao'>>;

type QuedaAberta = {
  estudo: EstudoQueda;
  cenarioId: string;
  campos: Record<string, Campos>;
  intocado: boolean; // estudo novo em que o usuário ainda não mexeu
};
type QuadrosAbertos = { estudo: EstudoQuadros; cenarioId?: undefined; campos?: undefined; intocado: false };
type Aberto = QuedaAberta | QuadrosAbertos;

function montar(estudo: Estudo, intocado: boolean): Aberto {
  if (estudo.modulo === 'quadros') return { estudo, intocado: false };
  return {
    estudo,
    intocado,
    cenarioId: estudo.cenarios[0].id,
    campos: Object.fromEntries(estudo.cenarios.map((c) => [c.id, camposDoCenario(c)])),
  };
}

async function criar(): Promise<EstudoQueda> {
  const [perfil, limite] = await Promise.all([lerPerfil(), lerUltimoLimite()]);
  const estudo = novoEstudo();
  return {
    ...estudo,
    responsavel: perfil.responsavel,
    registro: perfil.registro,
    cenarios: [{ ...estudo.cenarios[0], rascunho: { ...PADROES, ...filtrosPadrao(PADROES.sistema), ...limite } }],
  };
}

// O estudo que está na tela. O texto dos campos vive aqui; gravar nunca o reescreve.
export function useEstudoAberto() {
  const salvamento = useSalvamento();
  const { abrir: ler, agendar, descarregar, excluir: apagar, recuperar, zerar } = salvamento;
  const [aberto, definir] = useState<Aberto>();
  // Sempre a versão mais nova, mesmo entre duas renderizações.
  const atual = useRef<Aberto>(undefined);
  const pedido = useRef(0);
  // Com que resultados a conclusão foi escrita, por estudo. Só nesta sessão: não vai para o arquivo.
  const conclusaoEscrita = useRef(new Map<string, { texto: string; resumo: string }>());
  const [erroAbertura, definirErroAbertura] = useState('');

  const mostrar = useCallback((a: Aberto) => {
    atual.current = a;
    definir(a);
  }, []);

  // Lê (ou cria) e mostra; um pedido mais novo cancela os anteriores.
  const carregar = useCallback(async (buscar: () => Promise<Estudo | undefined>) => {
    const meu = ++pedido.current;
    try {
      const achado = await buscar();
      const estudo = achado ?? (await criar());
      if (meu !== pedido.current) return;
      definirErroAbertura('');
      zerar();
      mostrar(montar(estudo, !achado));
    } catch (erro) {
      if (meu !== pedido.current) return; // já se pediu outro estudo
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

  // Só na queda de tensão: o projeto de quadros ainda não se edita na tela.
  const alterar = useCallback((mudar: (a: QuedaAberta) => QuedaAberta) => {
    if (!atual.current?.campos) return;
    const novo = { ...mudar(atual.current), intocado: false };
    mostrar(novo);
    agendar(novo.estudo);
  }, [mostrar, agendar]);

  const mudarCampos = useCallback((mudanca: Campos) => {
    alterar((a) => {
      const campos = comMudanca(a.campos[a.cenarioId], mudanca);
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

  const mudarTextos = useCallback((textos: Partial<Estudo['textos']>) => {
    alterar((a) => ({ ...a, estudo: { ...a.estudo, textos: { ...a.estudo.textos, ...textos } } }));
  }, [alterar]);

  // Grava a emissão antes de a tela passar a conhecê-la: se falhar, nada fica registrado.
  const gravarEmissao = useCallback(async (id: string, emissao: Emissao) => {
    await descarregar();
    const naTela = () => (atual.current?.estudo.id === id ? atual.current : undefined);
    const estudo = naTela()?.estudo ?? (await ler(id));
    if (estudo?.modulo !== 'queda-tensao') throw new Error('O estudo foi excluído durante a geração do relatório.');
    await salvarEstudo(comEmissao(estudo, emissao));
    // O que se editou durante a gravação é mantido, e a versão com a emissão é a última a ser gravada.
    const depois = naTela();
    const novo = comEmissao(depois?.campos ? depois.estudo : estudo, emissao);
    if (depois?.campos) mostrar({ ...depois, intocado: false, estudo: novo });
    agendar(novo);
    await descarregar();
  }, [descarregar, ler, mostrar, agendar]);

  const escolherCenario = useCallback((cenarioId: string) => {
    if (atual.current?.campos) mostrar({ ...atual.current, cenarioId });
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
        ...a,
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

  // Grava o pendente antes de trocar; o último pedido é o que vale, mesmo que seja ficar onde está.
  const trocar = useCallback(async (id: string | null, buscar: () => Promise<Estudo | undefined>) => {
    const meu = ++pedido.current;
    await descarregar();
    if (meu !== pedido.current) return;
    if (id !== null && atual.current?.estudo.id === id) definirErroAbertura('');
    else await carregar(buscar);
  }, [descarregar, carregar]);

  const abrir = useCallback((id: string) => trocar(id, () => ler(id)), [trocar, ler]);

  const novo = useCallback(() => trocar(null, async () => undefined), [trocar]);

  const excluir = useCallback(async (id: string) => {
    await apagar(id, () => excluirEstudo(id));
    if (atual.current?.estudo.id !== id) return;
    // Sai da tela já: o que se digitar nela não pode recriar o estudo excluído.
    atual.current = undefined;
    definir(undefined);
    await carregar(maisRecente);
  }, [apagar, carregar, maisRecente]);

  // Depois de importar: mostra o estudo pedido como está no banco.
  const recarregar = useCallback(async (id: string) => {
    await carregar(() => ler(id));
  }, [carregar, ler]);

  const salvar = useCallback(() => {
    if (!atual.current) return;
    mostrar({ ...atual.current, intocado: false });
    agendar(atual.current.estudo);
    void descarregar();
  }, [mostrar, agendar, descarregar]);

  // Um estudo novo ainda intocado recebe o perfil preenchido depois de ele ter sido criado.
  const atualizarPerfil = useCallback(async () => {
    if (!atual.current?.intocado) return;
    const { responsavel, registro } = await lerPerfil();
    const a = atual.current;
    if (a?.intocado) mostrar({ ...a, estudo: { ...a.estudo, responsavel, registro } });
  }, [mostrar]);

  return {
    estudo: aberto?.estudo, cenarioId: aberto?.cenarioId, campos: aberto?.campos,
    erroAbertura, salvamento, mudarCampos, mudarMeta, mudarTextos, gravarEmissao, escolherCenario,
    renomearCenario, conclusaoEscrita,
    adicionarCenario, excluirCenario, abrir, novo, excluir, recarregar, salvar, atualizarPerfil,
  };
}

export type EstudoAberto = ReturnType<typeof useEstudoAberto>;
