import { useCallback, useEffect, useRef, useState } from 'react';
import { comEmissao } from '../estudos/emissao';
import { listarCabos } from '../catalogo/catalogo';
import { cabosDeFabricaAssentados } from '../catalogo/fabrica';
import { abrirEstudo, excluirEstudo, lerPerfil, listarEstudos, novoEstudo, novoEstudoQuadros, salvarEstudo } from '../estudos/estudos';
import type { Cenario, Emissao, EmissaoQuadros, Estudo, EstudoQuadros, EstudoQueda } from '../estudos/tipos';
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
type QuadrosAbertos = { estudo: EstudoQuadros; cenarioId?: undefined; campos?: undefined; intocado: boolean };
type Aberto = QuedaAberta | QuadrosAbertos;

function montar(estudo: Estudo, intocado: boolean): Aberto {
  if (estudo.modulo === 'quadros') return { estudo, intocado };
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

async function criarQuadros(): Promise<EstudoQuadros> {
  await cabosDeFabricaAssentados(); // o projeto nasce com uma cópia do cabo padrão
  const [perfil, cabos] = await Promise.all([lerPerfil(), listarCabos()]);
  return { ...novoEstudoQuadros(cabos), responsavel: perfil.responsavel, registro: perfil.registro };
}

// O estudo que está na tela. O texto dos campos vive aqui; gravar nunca o reescreve.
export function useEstudoAberto() {
  const salvamento = useSalvamento();
  const {
    abrir: ler, agendar, conhecer, descarregar, descartar, excluir: apagar, gravarOuFalhar, recuperar, salvar: gravarJa, tentarDeNovo, zerar,
  } = salvamento;
  const [aberto, definir] = useState<Aberto>();
  // Sempre a versão mais nova, mesmo entre duas renderizações.
  const atual = useRef<Aberto>(undefined);
  const pedido = useRef(0);
  // Já se pediu outro estudo: o da tela não muda mais. O que se digitar nele até a troca não é dele.
  const saindo = useRef(false);
  const [abrindo, definirAbrindo] = useState(false); // o mesmo, para a tela desativar os campos
  const sair = useCallback((vai: boolean) => {
    saindo.current = vai;
    definirAbrindo(vai);
  }, []);
  // Com que resultados a conclusão foi escrita, por estudo. Só nesta sessão: não vai para o arquivo.
  const conclusaoEscrita = useRef(new Map<string, { texto: string; resumo: string }>());
  const [erroAbertura, definirErroAbertura] = useState('');

  const mostrar = useCallback((a: Aberto) => {
    atual.current = a;
    definir(a);
  }, []);

  // Lê (ou cria) e mostra; um pedido mais novo cancela os anteriores.
  const carregar = useCallback(async (buscar: () => Promise<Estudo | undefined>, novoDo: () => Promise<Estudo> = criar) => {
    const meu = ++pedido.current;
    try {
      const achado = await buscar();
      const estudo = achado ?? (await novoDo());
      if (meu !== pedido.current) return;
      if (achado) conhecer(achado);
      sair(false);
      definirErroAbertura('');
      zerar();
      mostrar(montar(estudo, !achado));
    } catch (erro) {
      if (meu !== pedido.current) return; // já se pediu outro estudo
      sair(false);
      definirErroAbertura(`Não foi possível abrir os dados guardados neste navegador. ${mensagemDe(erro)}`);
    }
  }, [conhecer, mostrar, sair, zerar]);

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

  const mudarQuadros = useCallback((mudar: (e: EstudoQuadros) => EstudoQuadros) => {
    const a = atual.current;
    if (saindo.current || !a || a.estudo.modulo !== 'quadros') return;
    const estudo = mudar(a.estudo);
    if (estudo === a.estudo) return;
    mostrar({ estudo, intocado: false });
    agendar(estudo);
  }, [mostrar, agendar]);

  // Só na queda de tensão: cenários e campos.
  const alterar = useCallback((mudar: (a: QuedaAberta) => QuedaAberta) => {
    if (saindo.current || !atual.current?.campos) return;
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
    if (atual.current?.estudo.modulo === 'quadros') mudarQuadros((e) => ({ ...e, ...meta }));
    else alterar((a) => ({ ...a, estudo: { ...a.estudo, ...meta } }));
  }, [alterar, mudarQuadros]);

  const mudarTextos = useCallback((textos: Partial<Estudo['textos']>) => {
    if (atual.current?.estudo.modulo === 'quadros') mudarQuadros((e) => ({ ...e, textos: { ...e.textos, ...textos } }));
    else alterar((a) => ({ ...a, estudo: { ...a.estudo, textos: { ...a.estudo.textos, ...textos } } }));
  }, [alterar, mudarQuadros]);

  // Grava a emissão antes de a tela passar a conhecê-la: se falhar, nada fica registrado.
  const gravarEmissao = useCallback(async (id: string, emissao: Emissao | EmissaoQuadros) => {
    await descarregar();
    const naTela = () => (atual.current?.estudo.id === id ? atual.current : undefined);
    const daTela = naTela()?.estudo;
    const estudo = daTela ?? (await ler(id));
    if (!estudo) throw new Error('O estudo foi excluído durante a geração do relatório.');
    if (!daTela) conhecer(estudo);
    // A emissão é do módulo do estudo que a gerou.
    const comEla = (e: Estudo) => comEmissao(e, emissao as Estudo['emissoes'][number]);
    await gravarOuFalhar(comEla(estudo), estudo);
    // O que se editou durante a gravação é mantido, e a versão com a emissão é a última a ser gravada.
    const depois = naTela();
    const novo = comEla(depois?.estudo ?? estudo);
    if (depois) mostrar({ ...depois, intocado: false, estudo: novo } as Aberto);
    agendar(novo);
    await descarregar();
  }, [descarregar, ler, conhecer, gravarOuFalhar, mostrar, agendar]);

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
  const trocar = useCallback(async (id: string | null, buscar: () => Promise<Estudo | undefined>, novoDo?: () => Promise<Estudo>) => {
    const meu = ++pedido.current;
    sair(id === null || atual.current?.estudo.id !== id);
    await descarregar();
    if (meu !== pedido.current) return;
    if (id !== null && atual.current?.estudo.id === id) definirErroAbertura('');
    else await carregar(buscar, novoDo);
  }, [descarregar, carregar, sair]);

  const abrir = useCallback((id: string) => trocar(id, () => ler(id)), [trocar, ler]);

  // O estudo mudou em outra janela: a edição desta e a versão salva, para comparar. undefined: a salva foi
  // excluída, e então a daqui é gravada.
  const compararComSalva = useCallback(async (id: string) => {
    const salva = await abrirEstudo(id);
    const minha = atual.current?.estudo.id === id ? atual.current.estudo : await ler(id);
    if (!salva) tentarDeNovo();
    return salva && minha && { minha, salva };
  }, [ler, tentarDeNovo]);

  // Lê antes de descartar: se não der, a edição continua aqui.
  const abrirSalva = useCallback(async (id: string) => {
    if (!(await abrirEstudo(id))) return tentarDeNovo();
    descartar(id);
    await trocar(null, () => ler(id));
  }, [descartar, ler, tentarDeNovo, trocar]);

  // A edição desta janela vira outro estudo, em que a tela continua; o salvo fica como a outra janela o deixou.
  const copiando = useRef(new Set<string>());
  const guardarComoCopia = useCallback(async (id: string) => {
    if (copiando.current.has(id)) return;
    copiando.current.add(id);
    try {
      const naTela = () => (atual.current?.estudo.id === id ? atual.current : undefined);
      const minha = naTela()?.estudo ?? (await ler(id));
      if (!minha) return;
      const novoId = crypto.randomUUID();
      const copiaDe = <E extends Estudo>(e: E): E => ({ ...e, id: novoId, nome: `${e.nome} (cópia)` });
      const copia = copiaDe(minha);
      await salvarEstudo(copia);
      conhecer(copia);
      const depois = naTela();
      descartar(id);
      if (!depois) return;
      const escrita = conclusaoEscrita.current.get(id);
      if (escrita) conclusaoEscrita.current.set(novoId, escrita);
      const final = depois.estudo === minha ? copia : copiaDe(depois.estudo);
      mostrar({ ...depois, estudo: final } as Aberto);
      if (final !== copia) agendar(final); // digitou-se durante a gravação
    } finally {
      copiando.current.delete(id);
    }
  }, [agendar, conhecer, descartar, ler, mostrar]);

  const novo = useCallback((modulo: Estudo['modulo'] = 'queda-tensao') =>
    trocar(null, async () => undefined, modulo === 'quadros' ? criarQuadros : criar), [trocar]);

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
    void gravarJa(atual.current.estudo);
  }, [mostrar, gravarJa]);

  // Um estudo novo ainda intocado recebe o perfil preenchido depois de ele ter sido criado.
  const atualizarPerfil = useCallback(async () => {
    if (!atual.current?.intocado) return;
    const { responsavel, registro } = await lerPerfil();
    const a = atual.current;
    if (a?.intocado) mostrar({ ...a, estudo: { ...a.estudo, responsavel, registro } } as Aberto);
  }, [mostrar]);

  return {
    estudo: aberto?.estudo, cenarioId: aberto?.cenarioId, campos: aberto?.campos,
    erroAbertura, abrindo, salvamento, mudarCampos, mudarQuadros, mudarMeta, mudarTextos, gravarEmissao, escolherCenario,
    renomearCenario, conclusaoEscrita,
    compararComSalva, abrirSalva, guardarComoCopia,
    adicionarCenario, excluirCenario, abrir, novo, excluir, recarregar, salvar, atualizarPerfil,
  };
}

export type EstudoAberto = ReturnType<typeof useEstudoAberto>;
