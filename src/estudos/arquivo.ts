import { chaveCabo } from '../catalogo/csv';
import type { Cabo } from '../nucleo/tipos';
import { banco } from './banco';
import { lerPerfil } from './estudos';
import type { Conteudo, Estudo, Perfil } from './tipos';
import {
  cabo, comIdsUnicos, data, estudo, lista, objeto, perfil, problemaNoEstudo, recusar, um,
  ValorInvalido,
} from './validacao';

const FORMATO = 'ferramentas-eng';
const VERSAO = 1;

function lerConteudo(bruto: Record<string, unknown>): Conteudo {
  const cabecalho = { formato: FORMATO, versao: VERSAO } as const;
  if (um('estudo', 'backup')(bruto.tipo, 'tipo') === 'estudo') {
    return { ...cabecalho, tipo: 'estudo', ...objeto<{ estudo: Estudo }>({ estudo })(bruto, '') };
  }
  return {
    ...cabecalho,
    tipo: 'backup',
    ...objeto<{ criadoEm: string; estudos: Estudo[]; cabos: Cabo[]; perfil: Perfil }>({
      criadoEm: data, estudos: comIdsUnicos(lista(estudo)), cabos: comIdsUnicos(lista(cabo)), perfil,
    })(bruto, ''),
  };
}

export function lerArquivo(conteudo: string): { ok: true; conteudo: Conteudo } | { ok: false; mensagem: string } {
  const falha = (mensagem: string) => ({ ok: false as const, mensagem });
  const alheio = 'Este não é um arquivo deste app.';
  const json = conteudo.replace(/^\uFEFF/, '');
  let bruto: unknown;
  try {
    bruto = JSON.parse(json);
  } catch {
    // Começa como um arquivo do app, mas não fecha: foi cortado ou alterado.
    return falha(/^\s*\{\s*"formato"\s*:\s*"ferramentas-eng"/.test(json)
      ? 'O arquivo está danificado: está incompleto ou foi alterado.'
      : alheio);
  }
  const arquivo = bruto as Record<string, unknown> | null;
  if (arquivo?.formato !== FORMATO) return falha(alheio);
  // Antes de tudo o mais: uma versão nova pode ter outros campos.
  if (typeof arquivo.versao === 'number' && arquivo.versao > VERSAO) {
    return falha('O arquivo foi criado por uma versão mais nova do app; atualize o app para importá-lo.');
  }
  try {
    if (arquivo.versao !== VERSAO) recusar('versao');
    return { ok: true, conteudo: lerConteudo(arquivo) };
  } catch (erro) {
    if (erro instanceof ValorInvalido) return falha(`O arquivo está danificado: ${erro.message}.`);
    throw erro;
  }
}

// --- Escrita ---

// Traduz o caminho recusado ("estudos[2].cenarios[0]...") para o nome do estudo, do cabo ou o perfil.
function problema(c: Conteudo, caminho: string): string {
  const [, grupo, indice, resto] = /^(estudos?|cabos|perfil)(?:\[(\d+)\])?\.(.+)$/.exec(caminho) ?? [];
  if (c.tipo === 'estudo' && grupo === 'estudo') return problemaNoEstudo(c.estudo, resto);
  if (c.tipo === 'backup') {
    if (grupo === 'estudos') return problemaNoEstudo(c.estudos[Number(indice)], resto);
    if (grupo === 'cabos') return `O cabo "${c.cabos[Number(indice)].nome}" tem um valor inválido no campo ${resto}.`;
    if (grupo === 'perfil') return `O perfil tem um valor inválido no campo ${resto}.`;
  }
  return `Há um valor inválido em "${caminho}".`;
}

// Última defesa: relê o que gerou e nunca entrega um arquivo que seria recusado.
function gerar(conteudo: Conteudo): string {
  const json = JSON.stringify(conteudo);
  try {
    lerConteudo(JSON.parse(json));
  } catch (erro) {
    if (erro instanceof ValorInvalido) {
      throw new Error(`O arquivo não foi gerado. ${problema(conteudo, erro.caminho)}`);
    }
    throw erro;
  }
  return json;
}

export function exportarEstudo(e: Estudo): string {
  return gerar({ formato: FORMATO, versao: VERSAO, tipo: 'estudo', estudo: e });
}

export async function exportarBackup(): Promise<string> {
  // Uma só transação: o backup é um retrato de um único momento.
  const dados = await banco.transaction('r', banco.estudos, banco.cabos, banco.config, async () => ({
    estudos: await banco.estudos.toArray(),
    cabos: await banco.cabos.toArray(),
    perfil: await lerPerfil(),
  }));
  return gerar({ formato: FORMATO, versao: VERSAO, tipo: 'backup', criadoEm: new Date().toISOString(), ...dados });
}

// --- Importação ---

type Conflito = 'substituir' | 'manter-ambos';

async function gravarEstudos(estudos: Estudo[], conflito: Conflito): Promise<void> {
  const existentes = new Set(await banco.estudos.toCollection().primaryKeys());
  await banco.estudos.bulkPut(estudos.map((e) =>
    conflito === 'manter-ambos' && existentes.has(e.id)
      ? { ...e, id: crypto.randomUUID(), nome: `${e.nome} (cópia)` }
      : e,
  ));
}

async function gravarCabos(doArquivo: Cabo[], conflito: Conflito): Promise<void> {
  // Chave repetida dentro do arquivo: vale o último, como um só cabo.
  const cabos = [...new Map(doArquivo.map((c) => [chaveCabo(c), c])).values()];
  const locais = await banco.cabos.toArray();
  const ids = new Set(locais.map((c) => c.id));
  const porChave = new Map(locais.map((c) => [chaveCabo(c), c.id]));
  if (conflito === 'manter-ambos') {
    await banco.cabos.bulkPut(cabos.filter((c) => !ids.has(c.id) && !porChave.has(chaveCabo(c))));
    return;
  }
  // Primeiro os que coincidem pela chave: assim a substituição por id nunca repete uma chave
  // nem grava por cima de um cabo que o próprio arquivo acabou de atualizar.
  const usados = new Set<string>();
  const gravar: Cabo[] = [];
  const semChave: Cabo[] = [];
  for (const c of cabos) {
    const local = porChave.get(chaveCabo(c));
    if (local === undefined) {
      semChave.push(c);
    } else {
      usados.add(local);
      gravar.push({ ...c, id: local });
    }
  }
  for (const c of semChave) {
    const novoId = usados.has(c.id) ? crypto.randomUUID() : c.id;
    usados.add(novoId);
    gravar.push({ ...c, id: novoId });
  }
  await banco.cabos.bulkPut(gravar);
}

// Recebe o que lerArquivo devolveu. Nada local é excluído; se algo falhar, nada muda.
export async function importar(c: Conteudo, conflito: Conflito): Promise<void> {
  await banco.transaction('rw', banco.estudos, banco.cabos, banco.config, async () => {
    if (c.tipo === 'estudo') {
      await gravarEstudos([c.estudo], conflito);
      return;
    }
    await gravarEstudos(c.estudos, conflito);
    await gravarCabos(c.cabos, conflito);
    // Um perfil todo vazio não apaga nem ocupa o lugar de um perfil de verdade.
    const { responsavel, registro, logotipo } = c.perfil;
    if (!responsavel && !registro && logotipo === null) return;
    const local = await lerPerfil();
    if (conflito === 'substituir' || (!local.responsavel && !local.registro && local.logotipo === null)) {
      await banco.config.put({ chave: 'perfil', valor: c.perfil });
    }
  });
}
