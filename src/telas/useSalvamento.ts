import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { abrirEstudo, salvarEstudo } from '../estudos/estudos';
import type { Estudo } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import { anotarPendente, esquecerPendente, lerPendentes } from './pendentes';
import { pedirPersistencia } from './preferencias';

const ESPERA = 500; // ms após a última alteração

export type Falha = { id: string; nome: string; mensagem: string };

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

  const gravar = useCallback(async (estudo: Estudo) => {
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
      naoGravados.current.set(estudo.id, estudo);
      definirFalhas((lista) => [...semFalha(lista), { id: estudo.id, nome: estudo.nome, mensagem: mensagemDe(erro) }]);
      definirSituacao('Não salvo');
    }
  }, []);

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

  // Na abertura: grava o que ficou por gravar da vez anterior, sem passar por cima de algo mais novo.
  const recuperar = useCallback(async () => {
    for (const { quando, estudo } of lerPendentes()) {
      const guardado = await abrirEstudo(estudo.id);
      if (guardado && guardado.alteradoEm > quando) esquecerPendente(estudo.id);
      else await gravar(estudo);
    }
  }, [gravar]);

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
    () => ({ situacao, falhas, agendar, descarregar, descartar, excluir, abrir, recuperar, tentarDeNovo, zerar }),
    [situacao, falhas, agendar, descarregar, descartar, excluir, abrir, recuperar, tentarDeNovo, zerar],
  );
}
