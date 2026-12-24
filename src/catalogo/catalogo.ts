import { banco } from '../estudos/banco';
import type { Cabo } from '../nucleo/tipos';
import { chaveCabo } from './csv';

const ordem = new Intl.Collator('pt-BR');

export async function listarCabos(): Promise<Cabo[]> {
  const cabos = await banco.cabos.toArray();
  return cabos.sort(
    (a, b) => ordem.compare(a.origem, b.origem) || ordem.compare(a.arranjo, b.arranjo) || a.secao - b.secao,
  );
}

export async function salvarCabo(cabo: Cabo): Promise<void> {
  await banco.cabos.put(cabo);
}

export async function excluirCabo(id: string): Promise<void> {
  await banco.cabos.delete(id);
}

// Quem tem a mesma chave de um cabo já gravado o substitui, com o id antigo.
export async function importarCabos(cabos: Cabo[]): Promise<void> {
  await banco.transaction('rw', banco.cabos, async () => {
    const ids = new Map((await banco.cabos.toArray()).map((c) => [chaveCabo(c), c.id]));
    await banco.cabos.bulkPut(
      cabos.map((cabo) => {
        const chave = chaveCabo(cabo);
        const id = ids.get(chave) ?? cabo.id;
        ids.set(chave, id);
        return { ...cabo, id };
      }),
    );
  });
}
