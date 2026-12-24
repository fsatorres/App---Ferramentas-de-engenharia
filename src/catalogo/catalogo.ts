import { banco } from '../estudos/banco';
import { cabo as leitorCabo, conferir } from '../estudos/validacao';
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
  const aparado: Cabo = {
    ...cabo,
    nome: cabo.nome.trim(),
    origem: cabo.origem.trim(),
    isolacao: cabo.isolacao.trim(),
    arranjo: cabo.arranjo.trim(),
    fonte: cabo.fonte.trim(),
  };
  conferirCabo(aparado);
  const chave = chaveCabo(aparado);
  // Conferência e gravação na mesma transação: duas gravações simultâneas não duplicam.
  await banco.transaction('rw', banco.cabos, async () => {
    const outro = await banco.cabos.filter((c) => c.id !== aparado.id && chaveCabo(c) === chave).first();
    if (outro) {
      throw new Error(
        `Já existe outro cabo ("${outro.nome}") com a mesma origem, material, isolação, arranjo e seção.`,
      );
    }
    await banco.cabos.put(aparado);
  });
}

export async function excluirCabo(id: string): Promise<void> {
  await banco.cabos.delete(id);
}

// Só grava o que poderia voltar de um arquivo: um cabo ruim impediria o backup.
const conferirCabo = (c: Cabo) =>
  conferir(leitorCabo, c, (campo) => `O cabo "${c.nome}" tem um valor inválido no campo ${campo}.`);

// Quem tem a mesma chave de um cabo já gravado o substitui, com o id antigo.
export async function importarCabos(cabos: Cabo[]): Promise<void> {
  cabos.forEach(conferirCabo);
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
