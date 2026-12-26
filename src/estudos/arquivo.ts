import { chaveCabo } from '../catalogo/csv';
import type { Cabo } from '../nucleo/tipos';
import { banco } from './banco';
import { juntarEmissoes } from './emissao';
import { canonico, legivel, lerDescricoes, lerPerfil, nomeGravado, recusarMaisNovo, semRascunhosSoltos } from './estudos';
import { conhecido, estudo, explicar, problemaNoEstudo, versaoMinima } from './modulos';
import type { ArquivoBackup, Conteudo, DescricoesMetodos, Estudo, Perfil, UltimoLimite, Versao } from './tipos';
import {
  cabo, comIdsUnicos, data, lista, objeto, opcional, perfil, ultimoLimite, um, textos, ValorInvalido,
} from './validacao';

const FORMATO = 'ferramentas-eng';
const VERSOES: Versao[] = [1, 2, 3, 4, 5, 6, 7, 8]; // as que este app lê
const versaoAceita = um(...VERSOES);
const VERSAO_NOVA = 'O arquivo foi criado por uma versão mais nova do app; atualize o app para importá-lo.';

// A menor versão que leva tudo: sem nada de novo, o arquivo serve também a um app antigo.
const versaoDe = (estudos: Estudo[], descricoes?: DescricoesMetodos): Versao =>
  Math.max(descricoes ? 2 : 1, ...estudos.map(versaoMinima)) as Versao;

// A versão chega já conferida.
function lerConteudo(bruto: Record<string, unknown>, versao: Versao): Conteudo {
  const cabecalho = { formato: FORMATO, versao } as const;
  if (um('estudo', 'backup')(bruto.tipo, 'tipo') === 'estudo') {
    return { ...cabecalho, tipo: 'estudo', ...objeto<{ estudo: Estudo }>({ estudo })(bruto, '') };
  }
  return {
    ...cabecalho,
    tipo: 'backup',
    ...objeto<Omit<ArquivoBackup, 'formato' | 'versao' | 'tipo'>>({
      criadoEm: data, estudos: comIdsUnicos(lista(estudo)), cabos: comIdsUnicos(lista(cabo)), perfil,
      ultimoLimite: opcional(ultimoLimite), descricoesMetodos: opcional(textos),
    })(bruto, ''),
  };
}

// Um módulo que este app não conhece: o arquivo está inteiro, o app é que é antigo.
function temModuloDesconhecido(arquivo: Record<string, unknown>): boolean {
  const estudos: unknown[] = Array.isArray(arquivo.estudos) ? arquivo.estudos : [arquivo.estudo];
  return estudos.some((e) => {
    const modulo = (e as { modulo?: unknown } | null | undefined)?.modulo;
    return typeof modulo === 'string' && modulo !== '' && !conhecido(modulo);
  });
}

// Quando o valor recusado está num estudo, diz em qual.
function explicarNoArquivo(arquivo: Record<string, unknown>, erro: ValorInvalido): string {
  const [inicio, indice] = /^(?:estudo|estudos\[(\d+)\])\./.exec(erro.caminho) ?? [];
  if (inicio === undefined) return erro.message;
  const bruto = (indice === undefined ? arquivo.estudo : (arquivo.estudos as unknown[])[Number(indice)]) as { nome: unknown };
  const lugar = explicar(bruto, erro, inicio);
  return lugar === erro.message ? lugar : `estudo “${nomeGravado(bruto)}”, ${lugar}`;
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
  if (typeof arquivo.versao === 'number' && arquivo.versao > Math.max(...VERSOES)) {
    return falha(VERSAO_NOVA);
  }
  try {
    const versao = versaoAceita(arquivo.versao, 'versao');
    if (temModuloDesconhecido(arquivo)) return falha(VERSAO_NOVA);
    return { ok: true, conteudo: lerConteudo(arquivo, versao) };
  } catch (erro) {
    if (erro instanceof ValorInvalido) return falha(`O arquivo está danificado: ${explicarNoArquivo(arquivo, erro)}.`);
    throw erro;
  }
}

// --- Escrita ---

// Traduz o caminho recusado ("estudo.cenarios[0]...") para o nome do estudo, do cabo ou o perfil.
function problema(c: Conteudo, { caminho, motivo }: ValorInvalido): string {
  const [, grupo, indice, resto] = /^(estudo|cabos|perfil)(?:\[(\d+)\])?\.(.+)$/.exec(caminho) ?? [];
  if (c.tipo === 'estudo' && grupo === 'estudo') return problemaNoEstudo(c.estudo, resto, motivo);
  if (c.tipo === 'backup') {
    if (grupo === 'cabos') return `O cabo "${c.cabos[Number(indice)].nome}" tem um valor inválido no campo ${resto}.`;
    if (grupo === 'perfil') return `O perfil tem um valor inválido no campo ${resto}.`;
  }
  return `Há um valor inválido em "${caminho}".`;
}

// Última defesa: relê o que gerou e nunca entrega um arquivo que seria recusado.
function gerar(conteudo: Conteudo): string {
  const json = JSON.stringify(conteudo);
  try {
    lerConteudo(JSON.parse(json), conteudo.versao);
  } catch (erro) {
    if (erro instanceof ValorInvalido) {
      throw new Error(`O arquivo não foi gerado. ${problema(conteudo, erro)}`);
    }
    throw erro;
  }
  return json;
}

export function exportarEstudo(aberto: Estudo): string {
  const e = semRascunhosSoltos(aberto);
  return gerar({ formato: FORMATO, versao: versaoDe([e]), tipo: 'estudo', estudo: e });
}

// Um estudo que este app não lê inteiro fica de fora, intacto no banco, e não impede a cópia dos outros: quem chama
// precisa mostrar `deFora` antes de entregar o arquivo.
export async function exportarBackup(): Promise<{ texto: string; deFora: string[] }> {
  // Uma só transação: o backup é um retrato de um único momento.
  const dados = await banco.transaction('r', banco.estudos, banco.cabos, banco.config, async () => ({
    estudos: await banco.estudos.toArray(),
    cabos: await banco.cabos.toArray(),
    perfil: await lerPerfil(),
    ultimoLimite: await lerLimiteGravado(),
    descricoesMetodos: await lerDescricoes(),
  }));
  const estudos = dados.estudos.filter(legivel).map(semRascunhosSoltos);
  const versao = versaoDe(estudos, dados.descricoesMetodos);
  return {
    texto: gerar({ formato: FORMATO, versao, tipo: 'backup', criadoEm: new Date().toISOString(), ...dados, estudos }),
    deFora: dados.estudos.filter((e) => !legivel(e)).map(nomeGravado),
  };
}

async function lerLimiteGravado(): Promise<UltimoLimite | undefined> {
  const valor = (await banco.config.get('ultimoLimite'))?.valor as Partial<UltimoLimite> | undefined;
  return valor && { limitePct: valor.limitePct ?? '', limiteReferencia: valor.limiteReferencia ?? '' };
}

// --- Importação ---

export type Conflito = 'substituir' | 'manter-ambos';

// Falha, dizendo qual, se trocar o estudo local perderia algo: o que um app mais novo gravou, ou as emissões de outro tipo.
export function conferirSubstituicao(local: Estudo, doArquivo: Estudo): void {
  recusarMaisNovo(local);
  if (local.modulo !== doArquivo.modulo) {
    throw new Error(`O estudo “${local.nome}” deste aparelho é de outro tipo e não pode ser substituído pelo do arquivo.`);
  }
}

// A conferência acima garante que as duas listas são do mesmo tipo.
const comEmissoesLocais = <E extends Estudo>(e: E, local: Estudo): E =>
  ({ ...e, emissoes: juntarEmissoes<E['emissoes'][number]>(e.emissoes, local.emissoes) });

// Devolve quantos não entraram por já estarem no aparelho, idênticos.
async function gravarEstudos(doArquivo: Estudo[], conflito: Conflito): Promise<number> {
  const estudos = doArquivo.map(semRascunhosSoltos);
  const locais = await banco.estudos.bulkGet(estudos.map((e) => e.id));
  const gravar = estudos.flatMap((e, i) => {
    const local = locais[i];
    if (!local) return [e];
    if (conflito === 'substituir') {
      conferirSubstituicao(local, e);
      return [comEmissoesLocais(e, local)];
    }
    if (canonico(local) === canonico(e)) return [];
    return [{ ...e, id: crypto.randomUUID(), nome: `${e.nome} (cópia)` }];
  });
  await banco.estudos.bulkPut(gravar);
  return estudos.length - gravar.length;
}

async function gravarCabos(doArquivo: Cabo[], conflito: Conflito): Promise<void> {
  // Chave repetida dentro do arquivo: vale o último, como um só cabo.
  const cabos = [...new Map(doArquivo.map((c) => [chaveCabo(c), c])).values()];
  const locais = await banco.cabos.toArray();
  const ids = new Set(locais.map((c) => c.id));
  const porChave = new Map(locais.map((c) => [chaveCabo(c), c.id]));
  if (conflito === 'manter-ambos') {
    // Só fica de fora o que já existe pela chave. Se só o id coincide, é outro cabo: entra com id novo.
    await banco.cabos.bulkPut(cabos
      .filter((c) => !porChave.has(chaveCabo(c)))
      .map((c) => (ids.has(c.id) ? { ...c, id: crypto.randomUUID() } : c)));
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

// Um backup guardado em arquivo conta como último backup, se for mais novo que o registrado e não for do futuro.
// Com um estudo ilegível no aparelho, o arquivo não o tem: o lembrete continua valendo.
async function registrarBackupImportado(criadoEm: string): Promise<void> {
  if (!(await banco.estudos.toArray()).every(legivel)) return;
  const agora = Date.now();
  const criado = Date.parse(criadoEm);
  const anterior = Date.parse(((await banco.config.get('ultimoBackup'))?.valor as string | undefined) ?? '');
  // Um registro no futuro (relógio errado) vale como nenhum.
  if (criado <= agora && !(anterior >= criado && anterior <= agora)) {
    await banco.config.put({ chave: 'ultimoBackup', valor: criadoEm });
  }
}

async function gravarPerfilImportado(doArquivo: Perfil, conflito: Conflito): Promise<void> {
  // Um perfil todo vazio não apaga nem ocupa o lugar de um perfil de verdade.
  const { responsavel, registro, logotipo } = doArquivo;
  if (!responsavel && !registro && logotipo === null) return;
  const local = await lerPerfil();
  if (conflito === 'substituir' || (!local.responsavel && !local.registro && local.logotipo === null)) {
    await banco.config.put({ chave: 'perfil', valor: doArquivo });
  }
}

// Recebe o que lerArquivo devolveu. Nada local é excluído; se algo falhar, nada muda.
// `faltaEdicao`: há no aparelho uma edição que não está no arquivo nem no banco; o lembrete de backup continua valendo.
export async function importar(c: Conteudo, conflito: Conflito, faltaEdicao = false): Promise<{ ignorados: number }> {
  return banco.transaction('rw', banco.estudos, banco.cabos, banco.config, async () => {
    if (c.tipo === 'estudo') return { ignorados: await gravarEstudos([c.estudo], conflito) };
    const ignorados = await gravarEstudos(c.estudos, conflito);
    await gravarCabos(c.cabos, conflito);
    await gravarPerfilImportado(c.perfil, conflito);
    if (c.ultimoLimite && (conflito === 'substituir' || !(await banco.config.get('ultimoLimite')))) {
      await banco.config.put({ chave: 'ultimoLimite', valor: c.ultimoLimite });
    }
    const descricoes = c.descricoesMetodos;
    if (descricoes && Object.keys(descricoes).length > 0
      && (conflito === 'substituir' || !(await lerDescricoes()))) {
      await banco.config.put({ chave: 'descricoesMetodos', valor: descricoes });
    }
    if (!faltaEdicao) await registrarBackupImportado(c.criadoEm);
    return { ignorados };
  });
}
