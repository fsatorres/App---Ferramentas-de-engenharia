import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  abrirEstudo, EstudoMaisNovo, EstudoMudado, gravadoDepoisDe, marcaDe, mesmoConteudo, salvarEstudo, salvarSeNovo, semSobras,
} from '../estudos/estudos';
import type { Estudo } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import {
  adotarPendente, anotarPendente, apagarPendente, esquecerPendente, lerPendentes, pendenteDaqui, reterPendente, type Pendente,
} from './pendentes';
import { pedirPersistencia } from './preferencias';

const ESPERA = 500; // ms após a última alteração

// `acao`: o que resta fazer quando não adianta tentar de novo. 'descartar': a edição está guardada, à espera;
// 'fechar': já não há edição, é só um aviso; 'conflito': o estudo mudou em outra janela, e a edição segue nesta, por gravar.
// `copiavel`: a edição guardada pode virar outro estudo.
export type Falha = { id: string; nome: string; mensagem: string; acao?: 'descartar' | 'fechar' | 'conflito'; copiavel?: boolean };

const CONTINUA = 'A edição que estava por gravar continua guardada neste aparelho';
const DEPOIS = 'e será tentada de novo na próxima abertura.';
const naoLida = ({ problema, naoFinito }: Pendente) => (naoFinito
  ? `Há uma edição que não chegou a ser gravada, por causa de um número inválido: ${problema}. ${CONTINUA}, mas não pode ser `
    + 'gravada assim. Abra o estudo, refaça a edição e digite de novo esse campo: a nova edição a substitui.'
  : `Há uma edição que não chegou a ser gravada e que esta versão do app não consegue ler: ${problema}. ${CONTINUA} e será `
    + 'gravada quando o app, atualizado, conseguir lê-la. Se você editar este estudo aqui, a nova edição a substitui.');

const emConflito = ({ id, nome }: Estudo, erro: EstudoMudado): Falha => ({
  id, nome, acao: 'conflito', mensagem: `${mensagemDe(erro)} A sua edição continua nesta janela, por gravar: escolha o que fazer com ela.`,
});

// Um valor recusado não chega ao banco: a marca dele não importa.
function marcaDoGravado(e: Estudo): string {
  try {
    return marcaDe(semSobras(e));
  } catch {
    return marcaDe(e);
  }
}

const nomeDaCopia = (nome: string) => `${nome} (edição recuperada)`;
const aEspera = (id: string, nome: string, erro: unknown): Falha => ({
  id, nome, mensagem: `${mensagemDe(erro)} ${CONTINUA} ${DEPOIS}`, acao: 'descartar', copiavel: true,
});

// Salvamento automático. Fica acima das telas: trocar de tela ou de estudo não perde nada.
export function useSalvamento() {
  const [situacao, definirSituacao] = useState<'' | 'Salvando…' | 'Salvo' | 'Não salvo'>('');
  const [falhas, definirFalhas] = useState<Falha[]>([]);
  const pendente = useRef<Estudo | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);
  const naoGravados = useRef(new Map<string, Estudo>());
  // Número da versão mais nova de cada estudo: uma gravação antiga que termine depois não vale.
  const versoes = useRef(new Map<string, number>());
  const ultima = useRef(0);
  // Estudos em exclusão: nada deles é gravado até se saber se ela deu certo.
  const emExclusao = useRef(new Set<string>());
  const emAndamento = useRef(new Set<Promise<void>>());
  // As marcas do que esta janela leu ou pôs a gravar de cada estudo: outra coisa no banco veio de outra janela.
  const vistas = useRef(new Map<string, string[]>());

  // O estudo que vai para a tela foi lido do banco. O que não se conseguiu gravar parte do que já se tinha lido.
  const conhecer = useCallback((estudo: Estudo) => {
    if (naoGravados.current.has(estudo.id)) return;
    const marca = marcaDe(estudo);
    vistas.current.set(estudo.id, [marca]);
    // A edição que outra janela, já fechada, deixou guardada e chegou ao banco não tem mais o que recuperar.
    lerPendentes().filter((p) => p.id === estudo.id && p.estudo && marcaDe(p.estudo) === marca).forEach((p) => apagarPendente(p.chave));
  }, []);

  // Sem await antes de salvarEstudo. Gravações seguidas não esperam umas pelas outras: cada uma conta com as anteriores.
  const noBanco = useCallback(async (estudo: Estudo) => {
    const { id } = estudo;
    const antes = vistas.current.get(id) ?? [];
    const marca = marcaDoGravado(estudo);
    vistas.current.set(id, [...antes, marca]);
    const mudar = (nova: (lista: string[]) => string[]) => {
      const lista = vistas.current.get(id);
      if (lista?.includes(marca)) vistas.current.set(id, nova(lista));
    };
    try {
      await salvarEstudo(estudo, antes);
    } catch (erro) {
      mudar((lista) => lista.filter((_, i) => i !== lista.lastIndexOf(marca)));
      throw erro;
    }
    mudar((lista) => lista.slice(lista.indexOf(marca)));
  }, []);

  const gravarUm = useCallback(async (estudo: Estudo) => {
    if (emExclusao.current.has(estudo.id)) {
      naoGravados.current.set(estudo.id, estudo);
      return;
    }
    const versao = ++ultima.current;
    versoes.current.set(estudo.id, versao);
    // A que falhou antes já não vale: "tentar de novo" com esta a caminho a poria por cima.
    if (naoGravados.current.has(estudo.id)) naoGravados.current.set(estudo.id, estudo);
    const vigente = () => versoes.current.get(estudo.id) === versao;
    const semFalha = (lista: Falha[]) => lista.filter((f) => f.id !== estudo.id);
    try {
      // Sem await antes daqui: a ordem das gravações é a ordem das chamadas.
      await noBanco(estudo);
      pedirPersistencia();
      if (!vigente()) return;
      naoGravados.current.delete(estudo.id);
      if (pendente.current?.id !== estudo.id) esquecerPendente(estudo.id);
      definirFalhas(semFalha);
      if (!pendente.current) definirSituacao('Salvo');
    } catch (erro) {
      if (!vigente()) return;
      let falha: Falha = { id: estudo.id, nome: estudo.nome, mensagem: mensagemDe(erro) };
      if (!(erro instanceof EstudoMaisNovo)) {
        naoGravados.current.set(estudo.id, estudo);
        if (erro instanceof EstudoMudado) falha = emConflito(estudo, erro);
      } else {
        naoGravados.current.delete(estudo.id);
        if (erro.problema === undefined) {
          // Guardar esta edição para depois passaria por cima do estudo mais novo, já com o app atualizado.
          esquecerPendente(estudo.id);
        } else if (pendente.current?.id === estudo.id || reterPendente(estudo, new Date().toISOString())) {
          // Se já se digitou mais, a cópia mais nova é a que vale.
          falha = aEspera(estudo.id, estudo.nome, erro);
        } else {
          naoGravados.current.set(estudo.id, estudo); // sem onde guardá-la, só existe aqui
        }
      }
      definirFalhas((lista) => [...semFalha(lista), falha]);
      definirSituacao('Não salvo');
    }
  }, [noBanco]);

  // Para quem precisa saber se gravou. `naTela`: o que continua por gravar se o estudo mudou em outra janela.
  const gravarOuFalhar = useCallback(async (estudo: Estudo, naTela: Estudo) => {
    try {
      await noBanco(estudo);
    } catch (erro) {
      if (erro instanceof EstudoMudado) {
        naoGravados.current.set(naTela.id, naTela);
        definirFalhas((lista) => [...lista.filter((f) => f.id !== naTela.id), emConflito(naTela, erro)]);
        definirSituacao('Não salvo');
      }
      throw erro;
    }
  }, [noBanco]);

  const gravar = useCallback((estudo: Estudo) => {
    const gravacao = gravarUm(estudo);
    emAndamento.current.add(gravacao);
    void gravacao.finally(() => emAndamento.current.delete(gravacao));
    return gravacao;
  }, [gravarUm]);

  const descarregar = useCallback(async () => {
    clearTimeout(relogio.current);
    const estudo = pendente.current;
    pendente.current = null;
    if (estudo) await gravar(estudo);
  }, [gravar]);

  const agendar = useCallback((estudo: Estudo) => {
    if (pendente.current && pendente.current.id !== estudo.id) void descarregar();
    clearTimeout(relogio.current);
    pendente.current = estudo;
    anotarPendente(estudo, vistas.current.get(estudo.id) ?? []);
    definirSituacao('Salvando…');
    relogio.current = setTimeout(() => void descarregar(), ESPERA);
  }, [descarregar]);

  // Sem nada mudado, "Salvar" não troca a edição guardada, que não é a da tela, nem tira o aviso dela.
  const salvar = useCallback(async (estudo: Estudo) => {
    const { id } = estudo;
    const naFila = () => pendente.current?.id === id || naoGravados.current.has(id);
    if (!naFila() && pendenteDaqui(id)) {
      let guardado: Estudo | undefined;
      try {
        guardado = await abrirEstudo(id);
      } catch {
        return definirSituacao('Não salvo'); // o aviso já diz por quê
      }
      if (naFila()) return; // digitou-se enquanto isso: vai ser gravado
      if (guardado && mesmoConteudo(guardado, estudo)) {
        return definirSituacao((s) => (s === 'Não salvo' ? s : 'Salvo'));
      }
    }
    agendar(estudo);
    await descarregar();
  }, [agendar, descarregar]);

  // A edição retida vira um estudo à parte. O id sai do estudo e do momento da edição: repetir não cria outro.
  const copiar = useCallback(async (id: string) => {
    const guardada = pendenteDaqui(id);
    if (guardada && !guardada.estudo) throw new Error(naoLida(guardada));
    if (guardada?.estudo) {
      const { estudo, nome, quando } = guardada;
      await salvarSeNovo({ ...estudo, id: `${id}-recuperada-${quando}`, nome: nomeDaCopia(nome) });
      esquecerPendente(id, quando);
    }
    definirFalhas((lista) => lista.filter((f) => f.id !== id || !f.acao));
  }, []);

  const gravarComoCopia = useCallback(async ({ id, nome }: Falha) => {
    if (pendente.current?.id === id) await descarregar(); // o que se digitou por último vai na cópia
    try {
      await copiar(id);
    } catch (erro) {
      definirFalhas((lista) => lista.map((f) => (f.id === id ? aEspera(id, nome, erro) : f)));
    }
  }, [copiar, descarregar]);

  // O que a exclusão do estudo faz com a edição guardada: vira a cópia `copia` ou, ilegível, vai junto.
  const edicaoGuardada = useCallback((id: string): { copia?: string } | undefined => {
    const guardada = pendenteDaqui(id);
    if (!guardada) return undefined;
    if (!guardada.estudo) return {};
    const retida = guardada.retida || falhas.some((f) => f.id === id && f.copiavel);
    return retida ? { copia: nomeDaCopia(guardada.nome) } : undefined;
  }, [falhas]);

  // Esquece o que houver por gravar de um estudo que deixou de valer (excluído ou substituído).
  const descartar = useCallback((id: string) => {
    if (pendente.current?.id === id) {
      clearTimeout(relogio.current);
      pendente.current = null;
    }
    naoGravados.current.delete(id);
    esquecerPendente(id);
    versoes.current.delete(id);
    vistas.current.delete(id);
    definirFalhas((lista) => lista.filter((f) => f.id !== id));
    definirSituacao('');
  }, []);

  // O que estava por gravar só é descartado se a exclusão der certo; se falhar, é gravado.
  // A edição retida é gravada antes como cópia; sem isso, nada é excluído.
  const excluir = useCallback(async (id: string, apagar: () => Promise<void>) => {
    const copia = edicaoGuardada(id)?.copia;
    emExclusao.current.add(id);
    try {
      if (copia) await copiar(id);
      await apagar();
    } catch (erro) {
      emExclusao.current.delete(id);
      const retido = naoGravados.current.get(id);
      if (pendente.current?.id === id) void descarregar();
      else if (retido) void gravar(retido);
      throw erro;
    }
    descartar(id);
    emExclusao.current.delete(id);
  }, [copiar, descarregar, descartar, edicaoGuardada, gravar]);

  // A versão que não pôde ser gravada vale mais que a do banco.
  // Quem a põe na tela chama `conhecer`.
  const abrir = useCallback(async (id: string) => naoGravados.current.get(id) ?? abrirEstudo(id), []);

  const tentarDeNovo = useCallback(() => {
    for (const estudo of naoGravados.current.values()) void gravar(estudo);
  }, [gravar]);

  // Antes de recarregar a página: espera o que está indo para o banco, insiste no que falhou
  // e só responde "sim" se não sobrar nada por gravar.
  const gravarTudo = useCallback(async () => {
    await descarregar();
    tentarDeNovo();
    while (pendente.current || emAndamento.current.size > 0) {
      await descarregar();
      await Promise.all(emAndamento.current);
    }
    return naoGravados.current.size === 0;
  }, [descarregar, tentarDeNovo]);

  // Vira um estudo à parte, se tiver algo que nem o banco nem a edição mais nova têm. Se não der, fica para a próxima abertura.
  const guardarAnterior = useCallback(async ({ chave, id, nome, quando, estudo }: Pendente, maisNova: Pendente) => {
    if (!estudo) return;
    try {
      const outros = [maisNova.estudo, await abrirEstudo(id).catch(() => undefined)];
      if (!outros.some((e) => e && mesmoConteudo(e, estudo))) {
        await salvarSeNovo({ ...estudo, id: `${id}-recuperada-${quando}`, nome: nomeDaCopia(nome) });
      }
      apagarPendente(chave);
    } catch {
      // Continua guardada.
    }
  }, []);

  // Na abertura: grava o que ficou por gravar da vez anterior, sem passar por cima de algo mais novo.
  // O que não puder ser gravado é dito, e não impede os outros.
  const recuperar = useCallback(async () => {
    const avisar = (falha: Falha) => definirFalhas((lista) => [...lista.filter((f) => f.id !== falha.id), falha]);
    // Janelas que caíram juntas podem ter deixado mais de uma edição do mesmo estudo: a mais nova segue nele.
    const lidas = lerPendentes().sort((a, b) => Date.parse(b.quando) - Date.parse(a.quando));
    const maisNovas = new Map<string, Pendente>();
    for (const guardada of lidas) {
      const { id, nome, quando, estudo, retida } = guardada;
      const maisNova = maisNovas.get(id);
      if (maisNova) {
        await guardarAnterior(guardada, maisNova);
        continue;
      }
      maisNovas.set(id, guardada);
      adotarPendente(guardada);
      if ((!estudo || !guardada.vistas) && await gravadoDepoisDe(id, quando)) {
        esquecerPendente(id);
        continue;
      }
      if (!estudo) {
        avisar({ id, nome, mensagem: naoLida(guardada), acao: 'descartar' });
        continue;
      }
      try {
        const guardado = await abrirEstudo(id);
        if (guardado && mesmoConteudo(guardado, estudo)) {
          esquecerPendente(id); // chegou ao banco
        } else if (retida && guardado) {
          // O estudo não estava danificado: era de um app mais novo que o da edição. Ficam os dois.
          await copiar(id).catch((erro) => avisar(aEspera(id, nome, erro)));
        } else {
          vistas.current.set(id, guardada.vistas ?? (guardado ? [marcaDe(guardado)] : []));
          await gravar(estudo);
        }
      } catch (erro) {
        if (!(erro instanceof EstudoMaisNovo)) throw erro;
        if (erro.problema === undefined) {
          // De um app mais novo com certeza: recuperada depois, a edição passaria por cima dele.
          esquecerPendente(id);
          avisar({ id, nome, mensagem: `${mensagemDe(erro)} A edição que estava por gravar foi descartada.`, acao: 'fechar' });
        } else {
          reterPendente(estudo, quando);
          avisar(aEspera(id, nome, erro));
        }
      }
    }
  }, [copiar, gravar, guardarAnterior]);

  // O que se digitou depois, e ainda está indo para o banco, não é descartado.
  const dispensar = useCallback((id: string) => {
    if (pendente.current?.id !== id && !naoGravados.current.has(id)) esquecerPendente(id);
    definirFalhas((lista) => lista.filter((f) => f.id !== id || !f.acao));
  }, []);

  const zerar = useCallback(() => definirSituacao(''), []);

  useEffect(() => {
    const aoEsconder = () => void descarregar();
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'hidden') aoEsconder();
    };
    window.addEventListener('pagehide', aoEsconder);
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      window.removeEventListener('pagehide', aoEsconder);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      aoEsconder();
    };
  }, [descarregar]);

  return useMemo(
    () => ({
      situacao, falhas, agendar, salvar, gravarComoCopia, edicaoGuardada, descarregar, descartar, dispensar, excluir, abrir, recuperar,
      tentarDeNovo, gravarTudo, zerar, conhecer, gravarOuFalhar,
    }),
    [
      situacao, falhas, agendar, salvar, gravarComoCopia, edicaoGuardada, descarregar, descartar, dispensar, excluir, abrir, recuperar,
      tentarDeNovo, gravarTudo, zerar, conhecer, gravarOuFalhar,
    ],
  );
}
