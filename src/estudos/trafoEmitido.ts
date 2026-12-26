// O que a emissão guarda de cada transformador e do trecho depois dele, com ou sem o diagrama no relatório.
import { demandaNoTrafo, type ResultadoProjeto, type ResultadoTrafo } from '../modulos/quadros/calculo';
import {
  alvoDoSecundario, alvoDoTrafo, donoDaTensao, tensoesDaEntrada, tensoesDoQuadro, type Projeto, type TrafoDaCarga, type Transformador, type Trecho,
} from '../modulos/quadros/projeto';
import { DO_PROJETO, type Rascunhos } from '../modulos/quadros/rascunhos';
import { cargasPorTerminar, potenciaDoCircuito, quedaAcimaDoTotal, quedaReprovaOCircuito } from '../modulos/quadros/resumo';
import { entradaDoTrafo } from '../modulos/quadros/trafoDoCircuito';
import type { Tensoes } from '../modulos/quadros/transformador';

type Instalacao = Trecho['instalacao'];
type PodemFaltar = 'temperatura' | 'resistividadeSolo' | 'disposicao' | 'distancia';
// null: por terminar, automático ou, na instalação, não se aplica.
export type SecundarioEmitido = Omit<Trecho, 'instalacao' | 'secao' | 'disjuntor' | 'condutoresPorFase' | 'tempCondutor'>
  & Omit<Instalacao, PodemFaltar> & { [K in PodemFaltar]: NonNullable<Instalacao[K]> | null }
  & { secaoFixada: number | null; disjuntorFixado: number | null; condutoresPorFase: number | null; tempCondutor: number | null };

type DaConta = Pick<ResultadoTrafo, 'carregamentoPct' | 'quedaPct' | 'quedaAcumuladaPct' | 'perdas'> // 0 no que não foi calculado
  & { atende: boolean; secundario: SecundarioEmitido };
export type TrafoEmitido = Omit<Transformador, 'secundario'> & DaConta & { quadroId: string }
  // Ausentes nas revisões de antes deles, que não os comparam.
  & { demandaKva?: number; tensaoFaseNoPrimario?: number | null };

// O de um circuito. `atende` é falso também quando a queda reprova o circuito, que é um conjunto só.
export type TrafoDaCargaEmitido = Omit<TrafoDaCarga, 'secundario'> & DaConta & {
  circuitoId: string;
  cargaKva: number; // 0: sem carga ligada, ou com alguma incompleta
  tensaoNoPrimario: Tensoes | null; // no monofásico, uma só; null: por terminar ou inválida
};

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
  const { trafo, demanda, perdasAbaixo } = r.quadros[q.id];
  const { carregamentoPct, quedaPct, quedaAcumuladaPct, perdas, pendencias } = trafo!;
  // Como a tela e o Word: a queda até a saída acima do total reprova, mesmo sem pendência nele.
  const atende = carregamentoPct > 0 && pendencias.length === 0 && !quedaAcimaDoTotal(p, trafo!);
  // A tensão do primário é a do projeto ou a do secundário do transformador acima.
  const acima = q.paiId === null ? null : donoDaTensao(p, q.paiId);
  const porTerminar = rascunhos[acima ? alvoDoTrafo(acima.id) : DO_PROJETO]?.tensaoFase !== undefined;
  return [{
    quadroId: q.id, ...escritos(placa, rascunhos[alvoDoTrafo(q.id)]),
    carregamentoPct, quedaPct, quedaAcumuladaPct, perdas, atende,
    demandaKva: carregamentoPct > 0 && demanda ? demandaNoTrafo(q, demanda, perdasAbaixo) : 0,
    tensaoFaseNoPrimario: porTerminar ? null : tensoesDaEntrada(p, q.id)?.fase ?? null,
    secundario: doSecundario(secundario, rascunhos[alvoDoSecundario(q.id)]),
  }];
});

export function trafosDosCircuitosDe(p: Projeto, rascunhos: Rascunhos, r: ResultadoProjeto): TrafoDaCargaEmitido[] {
  const semValor = cargasPorTerminar(rascunhos);
  return p.circuitos.flatMap((c) => {
    if (!c.transformador) return [];
    const { secundario, ...placa } = c.transformador;
    const doCircuito = r.circuitos[c.id];
    const { carregamentoPct, quedaPct, quedaAcumuladaPct, perdas, pendencias } = doCircuito.trafo!;
    const potencia = potenciaDoCircuito(c, semValor);
    const dono = donoDaTensao(p, c.quadroId);
    const daRede = rascunhos[dono ? alvoDoTrafo(dono.id) : DO_PROJETO];
    const tensoes = daRede?.tensaoLinha !== undefined || daRede?.tensaoFase !== undefined ? null : tensoesDoQuadro(p, c.quadroId);
    return [{
      circuitoId: c.id, ...escritos(placa, rascunhos[alvoDoTrafo(c.id)]),
      carregamentoPct, quedaPct, quedaAcumuladaPct, perdas,
      atende: carregamentoPct > 0 && pendencias.length === 0 && !quedaReprovaOCircuito(p, doCircuito),
      cargaKva: potencia ? potencia.w / 1000 / potencia.fp : 0,
      tensaoNoPrimario: tensoes && entradaDoTrafo(c, tensoes),
      secundario: doSecundario(secundario, rascunhos[alvoDoSecundario(c.id)]),
    }];
  });
}
