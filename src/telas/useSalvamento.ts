import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { abrirEstudo, EstudoMaisNovo, gravadoDepoisDe, salvarEstudo } from '../estudos/estudos';
import type { Estudo } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import { anotarPendente, esquecerPendente, lerPendentes, reterPendente } from './pendentes';
import { pedirPersistencia } from './preferencias';

const ESPERA = 500; // ms após a última alteração

// `acao`: o que resta fazer quando não adianta tentar de novo. 'descartar': a edição está guardada, à espera;
// 'fechar': já não há edição, é só um aviso.
export type Falha = { id: string; nome: string; mensagem: string; acao?: 'descartar' | 'fechar' };

const CONTINUA = 'A edição que estava por gravar continua guardada neste aparelho';
const DEPOIS = 'e será tentada de novo na próxima abertura.';
const naoLida = (problema: string) => `Há uma edição que não chegou a ser gravada e que esta versão do app não consegue ler: ${problema}. `
  + `${CONTINUA} e será gravada quando o app, atualizado, conseguir lê-la. Se você editar este estudo aqui, a nova edição a substitui.`;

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

  const gravarUm = useCallback(async (estudo: Estudo) => {
    if (emExclusao.current.has(estudo.id)) {
      naoGravados.current.set(estudo.id, estudo);
      return;
    }
    const versao = ++ultima.current;
    versoes.current.set(estudo.id, versao);
    const vigente = () => versoes.current.get(estudo.id) === versao;
    const semFalha = (lista: Falha[]) => lista.filter((f) => f.id !== estudo.id);
    try {
      // Sem await antes daqui: a ordem das gravações é a ordem das chamadas.
      await salvarEstudo(estudo);
      pedirPersistencia();
      if (!vigente()) return;
      naoGravados.current.delete(estudo.id);
      if (pendente.current?.id !== estudo.id) esquecerPendente(estudo.id);
      definirFalhas(semFalha);
      if (!pendente.current) definirSituacao('Salvo');
    } catch (erro) {
      if (!vigente()) return;
      const falha: Falha = { id: estudo.id, nome: estudo.nome, mensagem: mensagemDe(erro) };
      if (!(erro instanceof EstudoMaisNovo)) {
        naoGravados.current.set(estudo.id, estudo);
      } else {
        naoGravados.current.delete(estudo.id);
        if (erro.problema === undefined) {
          // Guardar esta edição para depois passaria por cima do estudo mais novo, já com o app atualizado.
          esquecerPendente(estudo.id);
        } else {
          // Se já se digitou mais, a cópia mais nova é a que vale.
          if (pendente.current?.id !== estudo.id) reterPendente(estudo, new Date().toISOString());
          Object.assign(falha, { mensagem: `${falha.mensagem} ${CONTINUA} ${DEPOIS}`, acao: 'descartar' });
        }
      }
      definirFalhas((lista) => [...semFalha(lista), falha]);
      definirSituacao('Não salvo');
    }
  }, []);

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
    anotarPendente(estudo);
    definirSituacao('Salvando…');
    relogio.current = setTimeout(() => void descarregar(), ESPERA);
  }, [descarregar]);

  // Esquece o que houver por gravar de um estudo que deixou de valer (excluído ou substituído).
  const descartar = useCallback((id: string) => {
    if (pendente.current?.id === id) {
      clearTimeout(relogio.current);
      pendente.current = null;
    }
    naoGravados.current.delete(id);
    esquecerPendente(id);
    versoes.current.delete(id);
    definirFalhas((lista) => lista.filter((f) => f.id !== id));
    definirSituacao('');
  }, []);

  // O que estava por gravar só é descartado se a exclusão der certo; se falhar, é gravado.
  const excluir = useCallback(async (id: string, apagar: () => Promise<void>) => {
    emExclusao.current.add(id);
    try {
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
  }, [descarregar, descartar, gravar]);

  // A versão que não pôde ser gravada vale mais que a do banco.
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

  // Na abertura: grava o que ficou por gravar da vez anterior, sem passar por cima de algo mais novo.
  // O que não puder ser gravado é dito, e não impede os outros.
  const recuperar = useCallback(async () => {
    const avisar = (falha: Falha) => definirFalhas((lista) => [...lista.filter((f) => f.id !== falha.id), falha]);
    for (const { id, nome, quando, estudo, problema, retida } of lerPendentes()) {
      if (await gravadoDepoisDe(id, quando)) {
        esquecerPendente(id);
        continue;
      }
      if (!estudo) {
        avisar({ id, nome, mensagem: naoLida(problema), acao: 'descartar' });
        continue;
      }
      try {
        const guardado = await abrirEstudo(id);
        if (retida && guardado) {
          // O estudo não estava danificado: era de um app mais novo que o da edição. Ficam os dois.
          const copia = { ...estudo, id: crypto.randomUUID(), nome: `${nome} (edição recuperada)` };
          await salvarEstudo(copia).then(() => esquecerPendente(id), (erro) => avisar({
            id, nome, mensagem: `${mensagemDe(erro)} ${CONTINUA} ${DEPOIS}`, acao: 'descartar',
          }));
        } else {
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
          avisar({ id, nome, mensagem: `${mensagemDe(erro)} ${CONTINUA} ${DEPOIS}`, acao: 'descartar' });
        }
      }
    }
  }, [gravar]);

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
      situacao, falhas, agendar, descarregar, descartar, dispensar, excluir, abrir, recuperar, tentarDeNovo, gravarTudo, zerar,
    }),
    [situacao, falhas, agendar, descarregar, descartar, dispensar, excluir, abrir, recuperar, tentarDeNovo, gravarTudo, zerar],
  );
}
