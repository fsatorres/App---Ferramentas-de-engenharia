import { useEffect } from 'react';

// O que está numa tela e se perderia ao sair dela ou recarregar o app. Cada tela registra o seu.

export type TelaComPendencia = 'config';

// Gravações que falharam ou estão a caminho: tentam de novo e dizem se ficou tudo gravado.
const gravacoes = new Map<TelaComPendencia, () => Promise<boolean>>();

export function registrarGravacao(tela: TelaComPendencia, gravar: () => Promise<boolean>): void {
  gravacoes.set(tela, gravar);
}

// A tela onde ficou algo sem gravar, se ficou.
export async function gravarPendencias(): Promise<TelaComPendencia | undefined> {
  for (const [tela, gravar] of gravacoes) if (!(await gravar())) return tela;
  return undefined;
}

// Formulários começados e não salvos: só se descartam perguntando.
const comecados = new Set<object>();

export const haRascunho = () => comecados.size > 0;

export function useRascunho(comecado: boolean): void {
  useEffect(() => {
    if (!comecado) return;
    const marca = {};
    comecados.add(marca);
    return () => void comecados.delete(marca);
  }, [comecado]);
}
