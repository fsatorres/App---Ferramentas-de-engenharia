import type { Entrada } from '../modulos/queda-tensao/calculo';
import type { Cabo } from '../nucleo/tipos';

export type Cenario = {
  id: string;
  nome: string;
  entrada: Entrada | null; // leva uma cópia do cabo
  rascunho: Record<string, string> | null; // texto dos campos enquanto a entrada é null
};

export type Perfil = {
  responsavel: string;
  registro: string;
  logotipo: string | null; // PNG ou JPEG em data URL
};

export type Emissao = {
  revisao: string;
  data: string;
  descricao: string;
  versaoApp: string;
  // Limite e situação não existem nas emissões gravadas por versões anteriores; Iz, só com instalação.
  resultados: { cenarioId: string; quedaPct: number; limitePct?: number; atende?: boolean; iz?: number }[];
};

// Texto dos campos, como o usuário escreveu.
export type UltimoLimite = { limitePct: string; limiteReferencia: string };

export type Estudo = {
  id: string;
  modulo: 'queda-tensao';
  nome: string;
  cliente: string;
  local: string;
  responsavel: string;
  registro: string;
  art: string;
  revisao: string;
  criadoEm: string;
  alteradoEm: string;
  versaoApp: string;
  cenarios: Cenario[];
  textos: { objetivo: string; conclusao: string };
  emissoes: Emissao[];
};

// Número da Tabela 33 → descrição importada pelo usuário.
export type DescricoesMetodos = Record<string, string>;

// A versão 2 leva instalação ou descrições: um app que só lê a 1 pede atualização em vez de descartá-las.
type Cabecalho = { formato: 'ferramentas-eng'; versao: 1 | 2 };
export type ArquivoEstudo = Cabecalho & { tipo: 'estudo'; estudo: Estudo };
export type ArquivoBackup = Cabecalho & {
  tipo: 'backup';
  criadoEm: string;
  estudos: Estudo[];
  cabos: Cabo[];
  perfil: Perfil;
  ultimoLimite?: UltimoLimite;
  descricoesMetodos?: DescricoesMetodos;
};
export type Conteudo = ArquivoEstudo | ArquivoBackup;
