import { calcular } from '../modulos/queda-tensao/calculo';
import { versaoApp } from '../nucleo/versao';
import { banco } from './banco';
import type { DescricoesMetodos, Estudo, Perfil } from './tipos';
import { conferir, estudo, perfil, problemaNoEstudo, problemaNoPerfil, ValorInvalido } from './validacao';

const PRAZO_BACKUP = 30 * 24 * 60 * 60 * 1000; // ms

export function novoEstudo(): Estudo {
  const agora = new Date().toISOString();
  return {
    id: crypto.randomUUID(), modulo: 'queda-tensao', nome: 'Novo estudo', cliente: '', local: '',
    responsavel: '', registro: '', art: '', revisao: '00', criadoEm: agora, alteradoEm: agora, versaoApp,
    cenarios: [{ id: crypto.randomUUID(), nome: 'Cenário 1', entrada: null, rascunho: {} }],
    textos: { objetivo: '', conclusao: '' },
    emissoes: [],
  };
}

export class EstudoMaisNovo extends Error {
  constructor(nome: string) {
    super(`O estudo “${nome}” foi gravado por uma versão mais nova do app e não pode ser aberto nem alterado nesta. `
      + 'Nada foi gravado: feche todas as janelas do app e abra-o de novo para atualizar.');
  }
}

// O mesmo conteúdo, em qualquer ordem de chaves.
export const canonico = (valor: unknown) => JSON.stringify(valor, (_, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);

// Um campo ou uma opção que este app não conhece: regravar o estudo os perderia sem aviso.
function recusarMaisNovo(guardado: Estudo | undefined): void {
  if (!guardado) return;
  try {
    if (canonico(estudo(guardado, '')) === canonico(guardado)) return;
  } catch (erro) {
    if (!(erro instanceof ValorInvalido)) throw erro;
  }
  throw new EstudoMaisNovo(guardado.nome);
}

// Só grava o que poderia voltar de um arquivo: um registro ruim impediria o backup de todos.
// Nenhuma edição se perde: número por terminar fica em `rascunho`, com `entrada` null.
export async function salvarEstudo(e: Estudo): Promise<Estudo> {
  const salvo = { ...structuredClone(e), alteradoEm: new Date().toISOString(), versaoApp };
  conferir(estudo, salvo, (caminho) => `Não foi possível salvar. ${problemaNoEstudo(salvo, caminho)}`);
  await banco.transaction('rw', banco.estudos, async () => {
    // A gravação é pedida já, porque a página pode estar fechando; um erro aqui desfaz a transação.
    const [guardado] = await Promise.all([banco.estudos.get(salvo.id), banco.estudos.put(salvo)]);
    recusarMaisNovo(guardado);
  });
  return salvo;
}

export async function listarEstudos(): Promise<Estudo[]> {
  const estudos = await banco.estudos.toArray();
  return estudos.sort((a, b) => Date.parse(b.alteradoEm) - Date.parse(a.alteradoEm));
}

export async function abrirEstudo(id: string): Promise<Estudo | undefined> {
  const guardado = await banco.estudos.get(id);
  recusarMaisNovo(guardado);
  return guardado;
}

export async function excluirEstudo(id: string): Promise<void> {
  await banco.estudos.delete(id);
}

export type Divergencia = {
  cenarioId: string;
  resultado: boolean; // a queda ou a capacidade Iz mudou, ou já não há como calculá-las
  limite: { emitido: number; atual: number } | null;
  situacao: { emitida: boolean; atual: boolean } | null;
};

// O que mudou em cada cenário desde a última emissão.
export function detalharDivergencias(e: Estudo): Divergencia[] {
  const ultima = e.emissoes.at(-1);
  if (!ultima) return [];
  return e.cenarios.flatMap(({ id: cenarioId, entrada }) => {
    const emitido = ultima.resultados.find((r) => r.cenarioId === cenarioId);
    if (!emitido || !entrada) return [];
    const saida = calcular(entrada);
    // Emissão sem Iz (antiga, ou sem instalação) não tem capacidade com que comparar.
    const mudouIz = saida.ok && emitido.iz !== undefined
      && !(Math.abs((saida.resultado.ampacidade?.iz ?? NaN) - emitido.iz) <= 1e-9);
    const resultado = !saida.ok || mudouIz || Math.abs(saida.resultado.quedaPct - emitido.quedaPct) > 1e-9;
    const limite = emitido.limitePct === undefined || emitido.limitePct === entrada.limitePct
      ? null : { emitido: emitido.limitePct, atual: entrada.limitePct };
    const situacao = emitido.atende === undefined || !saida.ok || emitido.atende === saida.resultado.atende
      ? null : { emitida: emitido.atende, atual: saida.resultado.atende };
    return resultado || limite || situacao ? [{ cenarioId, resultado, limite, situacao }] : [];
  });
}

export const divergencias = (e: Estudo): string[] => detalharDivergencias(e).map((d) => d.cenarioId);

export async function lerPerfil(): Promise<Perfil> {
  const registro = await banco.config.get('perfil');
  return (registro?.valor as Perfil | undefined) ?? { responsavel: '', registro: '', logotipo: null };
}

export async function salvarPerfil(p: Perfil): Promise<void> {
  conferir(perfil, p, (caminho) => `Não foi possível salvar o perfil: ${problemaNoPerfil(caminho)}`);
  await banco.config.put({ chave: 'perfil', valor: p });
}

// Descrições da Tabela 33 importadas pelo usuário; uma lista vazia vale como nenhuma.
export async function lerDescricoes(): Promise<DescricoesMetodos | undefined> {
  const valor = (await banco.config.get('descricoesMetodos'))?.valor as DescricoesMetodos | undefined;
  return valor && Object.keys(valor).length > 0 ? valor : undefined;
}

export async function salvarDescricoes(descricoes: DescricoesMetodos): Promise<void> {
  await banco.config.put({ chave: 'descricoesMetodos', valor: descricoes });
}

export async function removerDescricoes(): Promise<void> {
  await banco.config.delete('descricoesMetodos');
}

export async function registrarBackup(quando: Date): Promise<void> {
  await banco.config.put({ chave: 'ultimoBackup', valor: quando.toISOString() });
}

export async function backupPendente(agora: Date): Promise<boolean> {
  const estudos = await banco.estudos.toArray();
  if (estudos.length === 0) return false;
  const ultimo = (await banco.config.get('ultimoBackup'))?.valor as string | undefined;
  // Uma data no futuro (relógio errado) calaria o lembrete: vale como nenhum backup.
  const desde = ultimo && Date.parse(ultimo) <= agora.getTime() ? Date.parse(ultimo) : Math.min(...estudos.map((e) => Date.parse(e.criadoEm)));
  return agora.getTime() - desde > PRAZO_BACKUP;
}
