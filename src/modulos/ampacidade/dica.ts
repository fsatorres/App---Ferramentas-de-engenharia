// A capacidade de uma seção nos métodos B1, B2 e D, para consulta junto do campo da seção. Sem fatores de correção.
import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';
import { classeDaIsolacao } from './calculo';
import { TABELA_36, TABELA_37 } from './tabelas';

// Colunas das Tabelas 36 e 37 com 2 condutores carregados; a de 3 é a seguinte.
const COLUNAS = [['B1', 5], ['B2', 7], ['D', 11]] as const;

export function dicaDeAmpacidade({ material, classe, isolacao, carregados, secao, paralelos = 1, iz }: {
  material: Cabo['material']; classe: 70 | 90 | null; isolacao: string; carregados: 2 | 3 | 4; secao: number;
  paralelos?: number; iz?: number; // a capacidade no circuito, já com os fatores
}): string {
  const linha = classe && (classe === 70 ? TABELA_36 : TABELA_37)[material].find(([s]) => s === secao);
  if (!linha) return '–';
  const nome = classeDaIsolacao(isolacao) === classe ? isolacao.trim() : `isolação de ${classe} °C`;
  const valores = COLUNAS.map(([metodo, coluna]) => `${metodo} ${paraCampo(linha[coluna + (carregados === 2 ? 0 : 1)])} A`).join(' · ');
  return `${paraCampo(secao)} mm², ${material === 'cobre' ? 'cobre' : 'alumínio'}, ${nome}, `
    + `${carregados} condutores carregados${carregados === 4 ? ' (coluna de 3)' : ''}: ${valores}${paralelos > 1 ? ', por condutor' : ''}. `
    + 'Valores da tabela da norma, sem fatores de correção (30 °C no ar, 20 °C no solo, 1 circuito).'
    + (iz === undefined ? '' : ` Neste circuito, já com os fatores: ${formatar(iz, 2)} A.`);
}
