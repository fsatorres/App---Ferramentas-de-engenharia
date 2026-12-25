import { exportarBackup } from '../estudos/arquivo';

// O arquivo de um backup que leva tudo.
export async function textoDoBackup(): Promise<string> {
  const { texto, deFora } = await exportarBackup();
  if (deFora.length > 0) throw new Error(`ficaram de fora: ${deFora.join(', ')}`);
  return texto;
}
