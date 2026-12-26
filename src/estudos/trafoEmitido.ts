// O que a emissão guarda de cada transformador e do trecho depois dele, com ou sem o diagrama no relatório.
import type { ResultadoProjeto, ResultadoTrafo } from '../modulos/quadros/calculo';
import { alvoDoSecundario, alvoDoTrafo, type Projeto, type Transformador, type Trecho } from '../modulos/quadros/projeto';
import type { Rascunhos } from '../modulos/quadros/rascunhos';

type Instalacao = Trecho['instalacao'];
type PodemFaltar = 'temperatura' | 'resistividadeSolo' | 'disposicao' | 'distancia';
// null: por terminar, automático ou, na instalação, não se aplica.
export type SecundarioEmitido = Omit<Trecho, 'instalacao' | 'secao' | 'disjuntor' | 'condutoresPorFase' | 'tempCondutor'>
  & Omit<Instalacao, PodemFaltar> & { [K in PodemFaltar]: NonNullable<Instalacao[K]> | null }
  & { secaoFixada: number | null; disjuntorFixado: number | null; condutoresPorFase: number | null; tempCondutor: number | null };

export type TrafoEmitido = Omit<Transformador, 'secundario'>
  & Pick<ResultadoTrafo, 'carregamentoPct' | 'quedaPct' | 'quedaAcumuladaPct' | 'perdas'> // 0 no que não foi calculado
  & { quadroId: string; atende: boolean; secundario: SecundarioEmitido };

// Os números que a emissão aceita em branco; a classe da isolação, por exemplo, não é um deles.
const PODEM_FICAR_EM_BRANCO = new Set([
  'tensaoLinha', 'tensaoFase', 'potencia', 'impedancia', 'perdasVazio', 'perdasTotais', 'comprimento', 'circuitosInformados', 'temperatura',
  'resistividadeSolo', 'distancia', 'condutoresPorFase', 'tempCondutor',
]);

// Aparado, em ordem fixa, e em branco o número por terminar: o último valor válido não é o que a tela mostrava.
const escritos = <T extends object>(dados: T, porTerminar: Record<string, string> = {}) => Object.fromEntries(Object.entries(dados).sort()
  .map(([campo, v]: [string, unknown]) =>
    [campo, typeof v === 'number' && PODEM_FICAR_EM_BRANCO.has(campo) && Object.hasOwn(porTerminar, campo) ? null : typeof v === 'string' ? v.trim() : v ?? null])) as T;

function doSecundario({ instalacao, secao, disjuntor, ...resto }: Trecho, porTerminar?: Record<string, string>): SecundarioEmitido {
  const { resistividadeSolo = null, disposicao = null, distancia = null, ...daInstalacao } = instalacao;
  return escritos<SecundarioEmitido>({
    ...resto, ...daInstalacao, resistividadeSolo, disposicao, distancia, secaoFixada: secao, disjuntorFixado: disjuntor,
  }, porTerminar);
}

export const trafosDe = (p: Projeto, rascunhos: Rascunhos, r: ResultadoProjeto): TrafoEmitido[] => p.quadros.flatMap((q) => {
  if (!q.transformador) return [];
  const { secundario, ...placa } = q.transformador;
  const { carregamentoPct, quedaPct, quedaAcumuladaPct, perdas, pendencias } = r.quadros[q.id].trafo!;
  return [{
    quadroId: q.id, ...escritos(placa, rascunhos[alvoDoTrafo(q.id)]),
    carregamentoPct, quedaPct, quedaAcumuladaPct, perdas, atende: carregamentoPct > 0 && pendencias.length === 0,
    secundario: doSecundario(secundario, rascunhos[alvoDoSecundario(q.id)]),
  }];
});
