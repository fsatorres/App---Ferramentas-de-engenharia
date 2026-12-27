import { alvoDoGeral, alvosDoTrafo, atualizarCurto, novoProjeto, semParticularesSoltos } from '../modulos/quadros/projeto';
import type { Cabo } from '../nucleo/tipos';
import { versaoApp } from '../nucleo/versao';
import { banco } from './banco';
import { estudo, explicar, problemaNoEstudo } from './modulos';
import type { DescricoesMetodos, Estudo, EstudoQuadros, EstudoQueda, Perfil } from './tipos';
import { conferir, perfil, problemaNoPerfil, ValorInvalido } from './validacao';

const PRAZO_BACKUP = 30 * 24 * 60 * 60 * 1000; // ms

function dadosComuns(nome: string) {
  const agora = new Date().toISOString();
  return {
    id: crypto.randomUUID(), nome, cliente: '', local: '', responsavel: '', registro: '', art: '', revisao: '00',
    criadoEm: agora, alteradoEm: agora, versaoApp, textos: { objetivo: '', conclusao: '' }, emissoes: [],
  };
}

export const novoEstudo = (): EstudoQueda => ({
  ...dadosComuns('Novo estudo'),
  modulo: 'queda-tensao',
  cenarios: [{ id: crypto.randomUUID(), nome: 'Cenário 1', entrada: null, rascunho: {} }],
});

export const novoEstudoQuadros = (cabos: Cabo[]): EstudoQuadros => ({
  ...dadosComuns('Novo projeto de quadros'), modulo: 'quadros', projeto: novoProjeto(cabos), rascunhos: {},
});

export class EstudoMaisNovo extends Error {
  readonly problema?: string; // o valor que este app não aceita, se não é só um campo a mais: de um app mais novo, ou um dano
  constructor(nome: string, problema?: string) {
    super(`O estudo “${nome}” foi gravado por uma versão mais nova do app${problema ? ` ou está danificado: ${problema}. Ele` : ' e'} `
      + 'não pode ser aberto nem alterado nesta. '
      + 'Nada foi gravado: feche todas as janelas do app e abra-o de novo para atualizar.');
    this.problema = problema;
  }
}

// Outra janela gravou o estudo depois de esta o ler: gravar aqui apagaria o que ela fez.
export class EstudoMudado extends Error {
  constructor(nome: string) {
    super(`O estudo “${nome}” foi alterado em outra janela do app depois de aberto nesta. Para não apagar o que foi feito lá, `
      + 'nada foi gravado por cima.');
  }
}

// O mesmo conteúdo, em qualquer ordem de chaves.
export const canonico = (valor: unknown) => JSON.stringify(valor, (_, v: unknown) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);

// Um campo ou uma opção que este app não conhece: regravar o estudo os perderia sem aviso.
export function recusarMaisNovo(guardado: Estudo | undefined): void {
  if (!guardado) return;
  let problema: string | undefined;
  try {
    if (canonico(estudo(guardado, '')) === canonico(guardado)) return;
  } catch (erro) {
    if (!(erro instanceof ValorInvalido)) throw erro;
    problema = explicar(guardado, erro);
  }
  throw new EstudoMaisNovo(nomeGravado(guardado), problema);
}

export function legivel(guardado: Estudo): boolean {
  try {
    recusarMaisNovo(guardado);
    return true;
  } catch (erro) {
    if (erro instanceof EstudoMaisNovo) return false;
    throw erro;
  }
}

// O registro ilegível pode ter justamente o nome danificado.
export const nomeGravado = ({ nome }: { nome: unknown }) => (typeof nome === 'string' ? nome : 'Estudo sem nome legível');

// Texto por terminar de um transformador ou de um disjuntor geral que já não há, e dados próprios de um disjuntor que não existe
// mais, não querem dizer nada: não são gravados nem entregues.
export function semSoltos<E extends Estudo>(e: E): E {
  if (e.modulo !== 'quadros') return e;
  const soltos = [
    ...[...e.projeto.quadros, ...e.projeto.circuitos].flatMap((x) => (x.transformador ? [] : alvosDoTrafo(x.id))),
    ...e.projeto.quadros.filter((q) => q.geral === null).map((q) => alvoDoGeral(q.id)),
  ].filter((alvo) => Object.hasOwn(e.rascunhos, alvo));
  const projeto = semParticularesSoltos(e.projeto);
  return soltos.length || projeto !== e.projeto
    ? { ...e, projeto, rascunhos: Object.fromEntries(Object.entries(e.rascunhos).filter(([alvo]) => !soltos.includes(alvo))) } : e;
}

// Um campo a mais faria este mesmo app recusar o estudo depois, como de uma versão mais nova: não é gravado.
export function semSobras<E extends Estudo>(e: E, lido = estudo(e, '')): E {
  const limpo = semSoltos(lido);
  return canonico(limpo) === canonico(e) ? e : limpo as E;
}

// Só grava o que poderia voltar de um arquivo: um registro ruim impediria o backup de todos.
// Nenhuma edição se perde: número por terminar fica em `rascunho`, com `entrada` null.
// `vistas`: as marcas do que quem grava já leu ou gravou. Se o estudo do banco não é nenhum deles, falha sem gravar.
export async function salvarEstudo<E extends Estudo>(e: E, vistas?: string[]): Promise<E> {
  const copia = { ...structuredClone(e), alteradoEm: new Date().toISOString(), versaoApp };
  const lido = conferir<Estudo>(estudo, copia, (caminho, motivo) => `Não foi possível salvar. ${problemaNoEstudo(copia, caminho, motivo)}`);
  const salvo = semSobras(copia, lido);
  await banco.transaction('rw', banco.estudos, async () => {
    // A gravação é pedida já, porque a página pode estar fechando; um erro aqui desfaz a transação.
    const [guardado] = await Promise.all([banco.estudos.get(salvo.id), banco.estudos.put(salvo)]);
    recusarMaisNovo(guardado);
    if (vistas && guardado && mudouPorFora(guardado, e, vistas)) throw new EstudoMudado(e.nome);
  });
  return salvo;
}

// Se já houver um estudo com este id, fica o que está lá.
export async function salvarSeNovo(e: Estudo): Promise<void> {
  await banco.transaction('rw', banco.estudos, async () => {
    if (!(await banco.estudos.get(e.id))) await salvarEstudo(e);
  });
}

// O estudo, fora o que cada gravação carimba.
const semCarimbo = (e: Estudo) => canonico({ ...e, alteradoEm: '', versaoApp: '' });
export const mesmoConteudo = (a: Estudo, b: Estudo) => semCarimbo(a) === semCarimbo(b);

// Resumo de 106 bits do conteúdo. Pelo conteúdo, e não pela data: duas gravações podem cair no mesmo milissegundo.
export function marcaDe(e: Estudo): string {
  const texto = semCarimbo(e);
  const resumo = (semente: number) => {
    let a = 0xdeadbeef ^ semente;
    let b = 0x41c6ce57 ^ semente;
    for (let i = 0; i < texto.length; i++) {
      const c = texto.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return `${resumo(0)}-${resumo(1)}`;
}

function mudouPorFora(guardado: Estudo, novo: Estudo, vistas: string[]): boolean {
  const aberto = comoSeAbre(guardado); // é a marca dele que a tela anota
  if ([guardado, aberto].some((x) => mesmoConteudo(x, novo))) return false;
  // Sem nada anotado, vale a data que o estudo trouxe do banco.
  return vistas.length ? ![guardado, aberto].some((x) => vistas.includes(marcaDe(x))) : guardado.alteradoEm !== novo.alteradoEm;
}

export async function listarEstudos(): Promise<Estudo[]> {
  const estudos = await banco.estudos.toArray();
  // Uma data ilegível vai para o fim.
  const alterado = (e: Estudo) => Date.parse(e.alteradoEm) || 0;
  return estudos.sort((a, b) => alterado(b) - alterado(a));
}

// O estudo guardado, ou a edição por gravar, como este app o abre: num projeto da 0.7.0, os circuitos com dados próprios do
// curto-circuito já marcados; até a 0.7.1, a fonte vazia já automática. O banco e os arquivos ficam como estão até a próxima gravação.
export function comoSeAbre(guardado: Estudo): Estudo {
  if (guardado.modulo !== 'quadros') return guardado;
  const projeto = atualizarCurto(guardado.projeto, guardado.rascunhos);
  return projeto === guardado.projeto ? guardado : { ...guardado, projeto };
}

export async function abrirEstudo(id: string): Promise<Estudo | undefined> {
  const guardado = await banco.estudos.get(id);
  recusarMaisNovo(guardado);
  return guardado && comoSeAbre(guardado);
}

// O registro pode ser ilegível: só a data interessa.
export async function gravadoDepoisDe(id: string, quando: string): Promise<boolean> {
  return Date.parse((await banco.estudos.get(id))?.alteradoEm ?? '') > Date.parse(quando);
}

export async function excluirEstudo(id: string): Promise<void> {
  await banco.estudos.delete(id);
}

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
  // Uma data no futuro (relógio errado) calaria o lembrete: vale como nenhum backup. A ilegível também: vale como antiga.
  const desde = ultimo && Date.parse(ultimo) <= agora.getTime() ? Date.parse(ultimo) : Math.min(...estudos.map((e) => Date.parse(e.criadoEm) || 0));
  return agora.getTime() - desde > PRAZO_BACKUP;
}
