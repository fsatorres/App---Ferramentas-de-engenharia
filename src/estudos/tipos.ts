import type { Projeto } from '../modulos/quadros/projeto';
import type { Entrada } from '../modulos/queda-tensao/calculo';
import type { Cabo } from '../nucleo/tipos';
import type { CurtoEmitido } from './curtoEmitido';
import type { TrafoDaCargaEmitido, TrafoEmitido } from './trafoEmitido';
import type { UnifilarEmitido } from './unifilarEmitido';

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

export type EmissaoQuadros = Omit<Emissao, 'resultados'> & {
  atende: boolean;
  demandaKva: number; // 0 quando não calculada
  unifilar?: UnifilarEmitido; // o que o desenho mostrou, quando o diagrama saiu no relatório
  // Um por quadro (o alimentador), por circuito e por trecho depois do transformador de um deles; seção 0 no que não foi dimensionado.
  resultados: {
    alvoId: string; nome: string; secao: number; in: number; ib: number; iz: number; quedaAcumuladaPct: number; atende: boolean;
  }[];
  // Só com transformador no projeto: os dos quadros e, à parte, os dos circuitos.
  trafos?: TrafoEmitido[];
  trafosDosCircuitos?: TrafoDaCargaEmitido[];
  recomecarNoTransformador?: { motivo: string }; // ausente: a queda somava desde a origem
  curto?: CurtoEmitido; // só com a verificação de curto-circuito ligada
};

// Texto dos campos, como o usuário escreveu.
export type UltimoLimite = { limitePct: string; limiteReferencia: string };

type EstudoBase = {
  id: string;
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
  textos: { objetivo: string; conclusao: string };
};
export type EstudoQueda = EstudoBase & { modulo: 'queda-tensao'; cenarios: Cenario[]; emissoes: Emissao[] };
export type EstudoQuadros = EstudoBase & {
  modulo: 'quadros';
  projeto: Projeto;
  rascunhos: Record<string, Record<string, string>>; // alvoId → campo → texto que ainda não é um número válido
  emissoes: EmissaoQuadros[];
};
export type Estudo = EstudoQueda | EstudoQuadros;

// Número da Tabela 33 → descrição importada pelo usuário.
export type DescricoesMetodos = Record<string, string>;

// A versão 2 leva instalação ou descrições; a 3, projeto de quadros; a 4, fatores de demanda de cada
// quadro; a 5, dados do unifilar; a 6, o disjuntor geral na entrada dos quadros; a 7, transformador entre
// quadros; a 8, transformador dentro de um circuito; a 9, curto-circuito; a 10, os circuitos analisados nele
// e o disparo opcional; a 11, a fonte dele estimada ou de tabela. Um app que só lê as anteriores pede atualização em vez de descartá-los.
export type Versao = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
type Cabecalho = { formato: 'ferramentas-eng'; versao: Versao };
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
