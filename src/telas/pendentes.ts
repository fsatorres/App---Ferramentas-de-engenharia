import { canonico, comoSeAbre, nomeGravado, semSobras } from '../estudos/estudos';
import { estudo as leitor, explicarEdicao } from '../estudos/modulos';
import type { Estudo } from '../estudos/tipos';
import { ValorInvalido } from '../estudos/validacao';

// Cópia síncrona do que ainda não está no banco. O navegador pode encerrar a página (recarregar,
// fechar, falta de memória no celular) antes de o IndexedDB concluir a gravação.
// É só uma segurança: com o localStorage bloqueado ou cheio, nada aqui pode falhar.
const PREFIXO = 'ferramentas-eng:pendente:';
// Cada janela guarda a sua: uma não apaga nem troca a edição da outra.
const JANELA = crypto.randomUUID();
const propria = (id: string) => `${PREFIXO}${id}:${JANELA}`;
// As deixadas por uma abertura anterior, que esta janela passou a cuidar.
const adotadas = new Map<string, Set<string>>();

export type Pendente = {
  chave: string;
  id: string;
  nome: string;
  quando: string; // momento da edição
  estudo: Estudo | null; // null: este app não a lê por inteiro
  problema: string; // por que não a lê; vazio quando lê
  naoFinito: boolean; // o valor recusado é um número que não existe: nenhuma versão o lerá
  retida: boolean; // numa abertura anterior, o estudo do banco não pôde ser lido
  vistas?: string[]; // marcas do que a janela tinha lido ou gravado; ausente nas de versões antigas do app
};

// O JSON trocaria NaN e infinito por null, que é um valor aceito: como texto, o leitor recusa e diz onde.
const semCalar = (_: string, v: unknown) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v);

// A nova toma o lugar das adotadas do mesmo estudo.
function escrever(e: Estudo, quando: string, retida: boolean, vistas?: string[]): void {
  localStorage.setItem(propria(e.id), JSON.stringify({ quando, estudo: e, ...(retida && { retida }), ...(vistas && { vistas }) }, semCalar));
  adotadas.get(e.id)?.forEach((chave) => localStorage.removeItem(chave));
  adotadas.delete(e.id);
}

const NAO_FINITOS: unknown[] = ['NaN', 'Infinity', '-Infinity'];
const valorEm = (bruto: unknown, caminho: string) => (caminho.match(/[^.[\]]+/g) ?? [])
  .reduce<unknown>((v, nome) => (v as Record<string, unknown> | null | undefined)?.[nome], bruto);

function gravavel(e: Estudo): Estudo {
  try {
    return semSobras(e);
  } catch {
    return e; // um valor recusado: guarda-se como está, e quem grava avisa
  }
}

export function anotarPendente(e: Estudo, vistas?: string[]): void {
  try {
    escrever(gravavel(e), new Date().toISOString(), false, vistas);
  } catch {
    // Sem a cópia nova, a antiga não pode ficar: recuperá-la desfaria edições.
    esquecerPendente(e.id);
  }
}

// Marca que ela esperou por um estudo ilegível. Se não der, continua como estava. Responde se há uma cópia guardada.
export function reterPendente(e: Estudo, quando: string): boolean {
  try {
    escrever(gravavel(e), quando, true);
  } catch {
    // Continua guardada, só sem a marca.
  }
  return pendenteDaqui(e.id) !== undefined;
}

export function adotarPendente({ id, chave }: Pendente): void {
  if (chave !== propria(id)) adotadas.set(id, new Set([...adotadas.get(id) ?? [], chave]));
}

const ehDaqui = ({ id, chave }: Pendente) => chave === propria(id) || !!adotadas.get(id)?.has(chave);
export const pendenteDaqui = (id: string) => lerPendentes().find((p) => p.id === id && ehDaqui(p));

// Só as desta janela. Com `quando`, só a edição daquele momento: uma mais nova fica.
export function esquecerPendente(id: string, quando?: string): void {
  if (quando && lerPendentes().some((p) => p.id === id && ehDaqui(p) && p.quando !== quando)) return;
  for (const chave of [propria(id), ...adotadas.get(id) ?? []]) apagarPendente(chave);
  adotadas.delete(id);
}

export function apagarPendente(chave: string): void {
  try {
    localStorage.removeItem(chave);
  } catch {
    // Armazenamento bloqueado: não há o que apagar.
  }
}

// null: não é uma edição escrita por versão nenhuma do app.
function interpretar(chave: string, texto: string): Pendente | null {
  let bruto: { quando?: unknown; estudo?: { id?: unknown; modulo?: unknown; nome?: unknown }; retida?: unknown; vistas?: unknown } | null;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return null;
  }
  const { quando, estudo: guardado, retida, vistas } = bruto ?? {};
  if (typeof quando !== 'string' || Number.isNaN(Date.parse(quando))) return null;
  if (typeof guardado?.id !== 'string' || !guardado.id || typeof guardado.modulo !== 'string') return null;
  const comum = {
    chave, id: guardado.id, nome: nomeGravado({ nome: guardado.nome }), quando, naoFinito: false, retida: retida === true,
    ...(Array.isArray(vistas) && { vistas: vistas.map(String) }),
  };
  try {
    const estudo = leitor(guardado, '');
    if (canonico(estudo) === canonico(guardado)) return { ...comum, estudo: comoSeAbre(estudo), problema: '' };
    return { ...comum, estudo: null, problema: 'tem dados que só uma versão mais nova conhece' };
  } catch (erro) {
    if (!(erro instanceof ValorInvalido)) throw erro;
    return {
      ...comum, estudo: null, problema: explicarEdicao({ ...guardado, modulo: guardado.modulo }, erro),
      naoFinito: NAO_FINITOS.includes(valorEm(guardado, erro.caminho)),
    };
  }
}

// A ilegível continua guardada: a versão que a escreveu, ou uma mais nova, volta a lê-la.
export function lerPendentes(): Pendente[] {
  try {
    return Object.keys(localStorage).filter((chave) => chave.startsWith(PREFIXO)).flatMap((chave) => {
      const pendente = interpretar(chave, localStorage.getItem(chave)!);
      if (pendente) return [pendente];
      localStorage.removeItem(chave); // não é edição: nenhuma versão a leria
      return [];
    });
  } catch {
    return [];
  }
}
