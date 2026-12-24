import { chaveCabo } from '../catalogo/csv';
import type { Entrada, Sistema } from '../modulos/queda-tensao/calculo';
import type { Cabo } from '../nucleo/tipos';
import { banco } from './banco';
import { lerPerfil } from './estudos';
import type { Cenario, Conteudo, Emissao, Estudo, Perfil } from './tipos';

const FORMATO = 'ferramentas-eng';
const VERSAO = 1;

// --- Leitura: cada leitor confere um valor e devolve um novo, só com os campos conhecidos. ---

type Leitor<T> = (valor: unknown, caminho: string) => T;

class Danificado extends Error {}

function recusar(caminho: string): never {
  throw new Danificado(`O arquivo está danificado: valor inválido em "${caminho}".`);
}

const texto: Leitor<string> = (v, c) => (typeof v === 'string' ? v : recusar(c));
const numero: Leitor<number> = (v, c) => (typeof v === 'number' && Number.isFinite(v) ? v : recusar(c));
const id: Leitor<string> = (v, c) => texto(v, c) || recusar(c);
const data: Leitor<string> = (v, c) => (Number.isNaN(Date.parse(texto(v, c))) ? recusar(c) : (v as string));

const um = <T extends string>(...opcoes: T[]): Leitor<T> => (v, c) =>
  opcoes.includes(v as T) ? (v as T) : recusar(c);

const ouNulo = <T>(ler: Leitor<T>): Leitor<T | null> => (v, c) => (v === null ? null : ler(v, c));

const registro: Leitor<Record<string, unknown>> = (v, c) =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : recusar(c);

const objeto = <T>(campos: { [K in keyof T]-?: Leitor<T[K]> }): Leitor<T> => (v, c) => {
  const origem = registro(v, c);
  return Object.fromEntries(
    Object.entries<Leitor<unknown>>(campos).map(([nome, ler]) => [nome, ler(origem[nome], c ? `${c}.${nome}` : nome)]),
  ) as T;
};

const lista = <T>(ler: Leitor<T>, min = 0, max = Infinity): Leitor<T[]> => (v, c) =>
  Array.isArray(v) && v.length >= min && v.length <= max ? v.map((item, i) => ler(item, `${c}[${i}]`)) : recusar(c);

const comIdsUnicos = <T extends { id: string }>(ler: Leitor<T[]>): Leitor<T[]> => (v, c) => {
  const itens = ler(v, c);
  const vistos = new Set<string>();
  itens.forEach((item, i) => {
    if (vistos.has(item.id)) recusar(`${c}[${i}].id`);
    vistos.add(item.id);
  });
  return itens;
};

const textos: Leitor<Record<string, string>> = (v, c) =>
  Object.fromEntries(Object.entries(registro(v, c)).map(([nome, valor]) => [nome, texto(valor, `${c}.${nome}`)]));

const cabo = objeto<Cabo>({
  id, nome: texto, origem: texto, material: um('cobre', 'aluminio'), isolacao: texto, arranjo: texto,
  secao: numero, r: numero, tempRef: numero, x: numero, fonte: texto,
});

const carga: Leitor<Entrada['carga']> = (v, c) =>
  um('corrente', 'potencia')(registro(v, c).tipo, `${c}.tipo`) === 'corrente'
    ? objeto<Extract<Entrada['carga'], { tipo: 'corrente' }>>({ tipo: um('corrente'), a: numero })(v, c)
    : objeto<Extract<Entrada['carga'], { tipo: 'potencia' }>>({
      tipo: um('potencia'), w: numero, rendimento: numero,
    })(v, c);

const entrada = objeto<Entrada>({
  sistema: um<Sistema>('cc', 'mono', 'bi', 'tri'), tensao: numero, carga, fp: numero,
  natureza: um('indutiva', 'capacitiva'), comprimento: numero, cabo, condutoresPorFase: numero,
  tempCondutor: numero, limitePct: numero, limiteReferencia: texto,
});

const cenario = objeto<Cenario>({ id, nome: texto, entrada: ouNulo(entrada), rascunho: ouNulo(textos) });

const emissao = objeto<Emissao>({
  revisao: texto, data: texto, descricao: texto, versaoApp: texto,
  resultados: lista(objeto<Emissao['resultados'][number]>({ cenarioId: id, quedaPct: numero })),
});

const estudo = objeto<Estudo>({
  id, modulo: um('queda-tensao'), nome: texto, cliente: texto, local: texto, responsavel: texto,
  registro: texto, art: texto, revisao: texto, criadoEm: data, alteradoEm: data, versaoApp: texto,
  cenarios: comIdsUnicos(lista(cenario, 1, 4)),
  textos: objeto<Estudo['textos']>({ objetivo: texto, conclusao: texto }),
  emissoes: lista(emissao),
});

const logotipo: Leitor<string> = (v, c) =>
  /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(texto(v, c)) ? (v as string) : recusar(c);

const perfil = objeto<Perfil>({ responsavel: texto, registro: texto, logotipo: ouNulo(logotipo) });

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
    if (erro instanceof Danificado) return falha(erro.message);
    throw erro;
  }
}

// --- Escrita ---

// Nunca entrega um arquivo que depois seria recusado (um NaN, por exemplo, vira null no JSON).
function gerar(conteudo: Conteudo): string {
  const json = JSON.stringify(conteudo);
  const lido = lerArquivo(json);
  if (!lido.ok) throw new Error(`O arquivo não foi gerado. ${lido.mensagem}`);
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

async function importarEstudos(estudos: Estudo[], conflito: Conflito): Promise<void> {
  const existentes = new Set(await banco.estudos.toCollection().primaryKeys());
  await banco.estudos.bulkPut(estudos.map((e) =>
    conflito === 'manter-ambos' && existentes.has(e.id)
      ? { ...e, id: crypto.randomUUID(), nome: `${e.nome} (cópia)` }
      : e,
  ));
}

async function importarCabos(doArquivo: Cabo[], conflito: Conflito): Promise<void> {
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
      await importarEstudos([c.estudo], conflito);
      return;
    }
    await importarEstudos(c.estudos, conflito);
    await importarCabos(c.cabos, conflito);
    if (conflito === 'substituir' || !(await banco.config.get('perfil'))) {
      await banco.config.put({ chave: 'perfil', valor: c.perfil });
    }
  });
}
