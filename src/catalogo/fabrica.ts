import { banco } from '../estudos/banco';
import type { Cabo } from '../nucleo/tipos';
import { chaveCabo, lerCsv } from './csv';

// Aumente ao mudar as planilhas de dados/: é o que faz os aparelhos receberem os cabos novos.
export const VERSAO_DADOS = 1;
export const ORIGEM_PADRAO = 'Corfio BWF Flexível 750 V';
const MARCA = 'cabosDeFabrica';

const carregado = async () => (await banco.config.get(MARCA))?.valor === VERSAO_DADOS;

// As planilhas vão em arquivos separados, baixados só quando é preciso.
async function lerCabosDeFabrica(): Promise<Cabo[]> {
  const planilhas = await Promise.all([
    import('./dados/cabos-corfio-bt.csv?raw'),
    import('./dados/cabos-prysmian-bt.csv?raw'),
  ]);
  return planilhas.flatMap(({ default: texto }) => {
    const lido = lerCsv(texto);
    if (!lido.ok) throw new Error('A planilha de cabos de fábrica tem um erro.');
    // O id vem da chave: o mesmo cabo tem o mesmo id em qualquer aparelho.
    return lido.cabos.map((c) => ({ ...c, id: `fabrica:${chaveCabo(c)}` }));
  });
}

// Grava os que faltam, com a marca, sem tocar em nenhum cabo existente. Chamar dentro de uma transação.
async function gravarFaltantes(deFabrica: Cabo[]): Promise<number> {
  const locais = await banco.cabos.toArray();
  const chaves = new Set(locais.map(chaveCabo));
  const ids = new Set(locais.map((c) => c.id));
  const faltam = deFabrica
    .filter((c) => !chaves.has(chaveCabo(c)))
    // Um cabo de fábrica editado pode ter mudado de chave e continuar com o id.
    .map((c) => (ids.has(c.id) ? { ...c, id: crypto.randomUUID() } : c));
  await banco.cabos.bulkAdd(faltam);
  await banco.config.put({ chave: MARCA, valor: VERSAO_DADOS });
  return faltam.length;
}

// Uma vez por versão dos dados: um cabo excluído depois não volta sozinho.
export async function carregarCabosDeFabrica(): Promise<void> {
  if (await carregado()) return;
  const deFabrica = await lerCabosDeFabrica(); // fora da transação, que não espera por arquivos
  await banco.transaction('rw', banco.cabos, banco.config, async () => {
    if (!(await carregado())) await gravarFaltantes(deFabrica); // outra aba pode ter chegado antes
  });
}

export async function restaurarCabosDeFabrica(): Promise<number> {
  const deFabrica = await lerCabosDeFabrica();
  return banco.transaction('rw', banco.cabos, banco.config, () => gravarFaltantes(deFabrica));
}
