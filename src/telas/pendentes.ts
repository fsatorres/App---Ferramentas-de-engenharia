import { canonico, nomeGravado, semSobras } from '../estudos/estudos';
import { estudo as leitor, explicarEdicao } from '../estudos/modulos';
import type { Estudo } from '../estudos/tipos';
import { ValorInvalido } from '../estudos/validacao';

// Cópia síncrona do que ainda não está no banco. O navegador pode encerrar a página (recarregar,
// fechar, falta de memória no celular) antes de o IndexedDB concluir a gravação.
// É só uma segurança: com o localStorage bloqueado ou cheio, nada aqui pode falhar.
const PREFIXO = 'ferramentas-eng:pendente:';

export type Pendente = {
  id: string;
  nome: string;
  quando: string; // momento da edição
  estudo: Estudo | null; // null: este app não a lê por inteiro
  problema: string; // por que não a lê; vazio quando lê
  naoFinito: boolean; // o valor recusado é um número que não existe: nenhuma versão o lerá
  retida: boolean; // numa abertura anterior, o estudo do banco não pôde ser lido
};

// O JSON trocaria NaN e infinito por null, que é um valor aceito: como texto, o leitor recusa e diz onde.
const semCalar = (_: string, v: unknown) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v);

function escrever(e: Estudo, quando: string, retida: boolean): void {
  localStorage.setItem(PREFIXO + e.id, JSON.stringify({ quando, estudo: e, ...(retida && { retida }) }, semCalar));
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

export function anotarPendente(e: Estudo): void {
  try {
    escrever(gravavel(e), new Date().toISOString(), false);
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
  return lerPendentes().some((p) => p.id === e.id);
}

// Com `quando`, só a edição daquele momento: uma mais nova, até de outra janela, fica.
export function esquecerPendente(id: string, quando?: string): void {
  try {
    if (quando && lerPendentes().some((p) => p.id === id && p.quando !== quando)) return;
    localStorage.removeItem(PREFIXO + id);
  } catch {
    // Armazenamento bloqueado: não há o que apagar.
  }
}

// null: não é uma edição escrita por versão nenhuma do app.
function interpretar(texto: string): Pendente | null {
  let bruto: { quando?: unknown; estudo?: { id?: unknown; modulo?: unknown; nome?: unknown }; retida?: unknown } | null;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return null;
  }
  const { quando, estudo: guardado, retida } = bruto ?? {};
  if (typeof quando !== 'string' || Number.isNaN(Date.parse(quando))) return null;
  if (typeof guardado?.id !== 'string' || !guardado.id || typeof guardado.modulo !== 'string') return null;
  const comum = { id: guardado.id, nome: nomeGravado({ nome: guardado.nome }), quando, naoFinito: false, retida: retida === true };
  try {
    const estudo = leitor(guardado, '');
    if (canonico(estudo) === canonico(guardado)) return { ...comum, estudo, problema: '' };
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
      const pendente = interpretar(localStorage.getItem(chave)!);
      if (pendente) return [pendente];
      localStorage.removeItem(chave); // não é edição: nenhuma versão a leria
      return [];
    });
  } catch {
    return [];
  }
}
