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
  // Limite e situação não existem nas emissões gravadas por versões anteriores.
  resultados: { cenarioId: string; quedaPct: number; limitePct?: number; atende?: boolean }[];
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

type Cabecalho = { formato: 'ferramentas-eng'; versao: 1 };
export type ArquivoEstudo = Cabecalho & { tipo: 'estudo'; estudo: Estudo };
export type ArquivoBackup = Cabecalho & {
  tipo: 'backup';
  criadoEm: string;
  estudos: Estudo[];
  cabos: Cabo[];
  perfil: Perfil;
  ultimoLimite?: UltimoLimite;
};
export type Conteudo = ArquivoEstudo | ArquivoBackup;
