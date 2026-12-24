import { calcular } from '../modulos/queda-tensao/calculo';
import { versaoApp } from '../nucleo/versao';
import { banco } from './banco';
import type { Estudo, Perfil } from './tipos';

const MAX_CENARIOS = 4;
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

export async function salvarEstudo(e: Estudo): Promise<Estudo> {
  if (e.cenarios.length > MAX_CENARIOS) {
    throw new Error(`Um estudo tem no máximo ${MAX_CENARIOS} cenários.`);
  }
  const salvo = { ...structuredClone(e), alteradoEm: new Date().toISOString(), versaoApp };
  await banco.estudos.put(salvo);
  return salvo;
}

export async function listarEstudos(): Promise<Estudo[]> {
  const estudos = await banco.estudos.toArray();
  return estudos.sort((a, b) => Date.parse(b.alteradoEm) - Date.parse(a.alteradoEm));
}

export async function abrirEstudo(id: string): Promise<Estudo | undefined> {
  return banco.estudos.get(id);
}

export async function excluirEstudo(id: string): Promise<void> {
  await banco.estudos.delete(id);
}

export function divergencias(e: Estudo): string[] {
  const ultima = e.emissoes.at(-1);
  if (!ultima) return [];
  return e.cenarios
    .filter(({ id, entrada }) => {
      const emitido = ultima.resultados.find((r) => r.cenarioId === id);
      if (!emitido || !entrada) return false;
      const saida = calcular(entrada);
      return !saida.ok || Math.abs(saida.resultado.quedaPct - emitido.quedaPct) > 1e-9;
    })
    .map((c) => c.id);
}

export async function lerPerfil(): Promise<Perfil> {
  const registro = await banco.config.get('perfil');
  return (registro?.valor as Perfil | undefined) ?? { responsavel: '', registro: '', logotipo: null };
}

export async function salvarPerfil(p: Perfil): Promise<void> {
  await banco.config.put({ chave: 'perfil', valor: p });
}

export async function registrarBackup(quando: Date): Promise<void> {
  await banco.config.put({ chave: 'ultimoBackup', valor: quando.toISOString() });
}

export async function backupPendente(agora: Date): Promise<boolean> {
  const estudos = await banco.estudos.toArray();
  if (estudos.length === 0) return false;
  const ultimo = (await banco.config.get('ultimoBackup'))?.valor as string | undefined;
  const desde = ultimo ? Date.parse(ultimo) : Math.min(...estudos.map((e) => Date.parse(e.criadoEm)));
  return agora.getTime() - desde > PRAZO_BACKUP;
}
