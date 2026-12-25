import { computado, dado } from '../../nucleo/numeros';
import type { Cabo, Erro, Passo } from '../../nucleo/tipos';
import { METODOS, type Referencia, type TipoCabo } from './metodos';
import {
  CIRCUITOS_DA_NORMA, TABELA_36, TABELA_37, TABELA_38, TABELA_39, TABELA_40, TABELA_41, TABELA_42, TABELA_44, TABELA_45,
} from './tabelas';

export type Agrupamento =
  | 'feixe' | 'camada-parede' | 'camada-teto' | 'bandeja-perfurada' | 'leito'
  | 'eletrodutos-enterrados' | 'diretamente-enterrados';

export type Instalacao = {
  metodo: string;
  tipoCabo: TipoCabo;
  classe: 70 | 90;
  condutoresCarregados: 2 | 3 | 4;
  disposicao?: 'trifolio' | 'plano' | 'horizontal' | 'vertical'; // só nos métodos F (3 condutores) e G
  agrupamento: Agrupamento;
  circuitos: number;
  paralelosConferidos?: boolean; // o usuário confirmou menos circuitos que condutores por fase
  distancia?: 'nula' | 'diametro' | '0,125' | '0,25' | '0,5' | '1,0'; // só nos dois agrupamentos enterrados
  temperatura: number; // do ar ou, no método D, do solo
  resistividadeSolo?: number; // só no método D
};

export type ResultadoAmpacidade = {
  referencia: Referencia;
  iTabela: number;
  fatores: { simbolo: string; nome: string; valor: number; tabela: string }[];
  iz: number;
  avisos: string[];
  passos: Passo[];
};

type CaboDaTabela = { material: 'cobre' | 'aluminio'; secao: number };
type Fator = { simbolo: string; nome: string; valor: number; tabela: string; detalhe: string; aviso?: string };

export const NORMA = 'ABNT NBR 5410:2004';
// No lugar da tabela quando não há fator a consultar.
const SEM_AGRUPAMENTO = '1 circuito, sem agrupamento';
const GUIA = 'Guia Prysmian BT Rev. 9';
const DISTANCIAS_44 = ['nula', 'diametro', '0,125', '0,25', '0,5'];
const DISTANCIAS_45 = ['nula', '0,25', '0,5', '1,0'];
const LINHA_42 = { feixe: 1, 'camada-parede': 2, 'camada-teto': 3, 'bandeja-perfurada': 4, leito: 5 } as const;

const referenciaDe = (metodo: string, tipo: TipoCabo) => METODOS.find((m) => m.id === metodo)?.referencia[tipo];

// Pelo método, e não só pela referência: métodos com a mesma referência admitem arranjos diferentes.
const AGRUPAMENTOS: Record<string, Agrupamento[]> = {
  '11': ['feixe', 'camada-parede'],
  '11A': ['feixe', 'camada-teto'],
  '11B': ['feixe', 'camada-teto'],
  '12': ['feixe', 'camada-parede'],
  '13': ['feixe', 'bandeja-perfurada'],
  '14': ['feixe', 'leito'],
  '16': ['feixe', 'leito'],
  '61': ['feixe', 'eletrodutos-enterrados'],
  '61A': ['feixe', 'eletrodutos-enterrados'],
  '63': ['diretamente-enterrados'],
};

export function agrupamentosDoMetodo(metodo: string, tipo: TipoCabo): Agrupamento[] {
  return referenciaDe(metodo, tipo) ? [...(AGRUPAMENTOS[metodo] ?? ['feixe'])] : [];
}

export function classeDaIsolacao(isolacao: string): 70 | 90 | null {
  const nome = isolacao.trim().toUpperCase();
  if (nome === 'PVC' || nome === 'LSHF/A') return 70;
  return nome === 'EPR' || nome === 'HEPR' || nome === 'XLPE' ? 90 : null;
}

export function sugerirTipo(cabo: Pick<Cabo, 'origem' | 'arranjo'>): TipoCabo | null {
  const arranjo = cabo.arranjo.trim().toLowerCase();
  if (arranjo.startsWith('cabo bipolar') || arranjo.startsWith('cabo tripolar')) return 'multipolar';
  const origem = cabo.origem.trim().toLowerCase();
  if (['superastic', 'afumex green', 'corfio bwf', 'corfitox'].some((nome) => origem.includes(nome))) return 'isolado';
  return origem.startsWith('prysmian') || origem.startsWith('corfio') ? 'unipolar' : null;
}

// A tabela do guia já diz a fonte; a da norma, não. Sem agrupamento, não há tabela a citar.
export const doGuia = (tabela: string) => tabela.startsWith(GUIA);
export const citar = (tabela: string) => (doGuia(tabela) || tabela === SEM_AGRUPAMENTO ? tabela : `${NORMA}, ${tabela}`);

// Coluna da linha da tabela (0 é a primeira depois da seção); null se a disposição não serve.
function coluna(referencia: Referencia, i: Instalacao): number | null {
  const dois = i.condutoresCarregados === 2;
  switch (referencia) {
    case 'E': return dois ? 0 : 1;
    case 'F':
      if (dois) return 2;
      return i.disposicao === 'trifolio' ? 3 : i.disposicao === 'plano' ? 4 : null;
    case 'G': return i.disposicao === 'horizontal' ? 5 : i.disposicao === 'vertical' ? 6 : null;
    default: return ['A1', 'A2', 'B1', 'B2', 'C', 'D'].indexOf(referencia) * 2 + (dois ? 0 : 1);
  }
}

// A tabela de onde sai a capacidade, antes dos fatores.
export const numeroDaTabela = (referencia: Referencia, classe: 70 | 90) =>
  ['E', 'F', 'G'].includes(referencia) ? (classe === 70 ? 38 : 39) : (classe === 70 ? 36 : 37);
const TABELAS = { 36: TABELA_36, 37: TABELA_37, 38: TABELA_38, 39: TABELA_39 };

// Sem interpolar: entre duas linhas vale a mais desfavorável. Cada função devolve null fora da tabela.
function fatorTemperatura(classe: 70 | 90, temperatura: number, solo: boolean): Fator | null {
  const linha = TABELA_40[solo ? 'solo' : 'ar'][classe].find(([t]) => t >= temperatura);
  if (!Number.isFinite(temperatura) || !linha) return null;
  const [t, valor] = linha;
  const informada = t === temperatura ? '' : ` (informada: ${dado(temperatura, 0)} °C)`;
  return {
    simbolo: 'ft', nome: 'Fator de temperatura', valor, tabela: 'Tabela 40',
    detalhe: `${classe === 70 ? 'isolação de 70 °C' : 'isolação de 90 °C'}, ${solo ? 'solo' : 'ambiente'} a ${t} °C${informada}`,
  };
}

function fatorSolo(resistividade: number | undefined, metodo: string): Fator | null {
  if (resistividade === undefined || !(resistividade > 0)) return null;
  const linha = TABELA_41.find(([r]) => r >= resistividade);
  if (!linha) return null;
  const base = { simbolo: 'fs', nome: 'Fator de resistividade do solo' };
  const informada = `resistividade informada de ${dado(resistividade, 1)} K·m/W`;
  // A Tabela 41 é para eletrodutos; no cabo direto no solo, acima da referência o guia reduz mais.
  if (metodo === '63' && resistividade > 2.5) {
    return {
      ...base, valor: 0.9, tabela: `${GUIA}, tabela 12`, detalhe: `cabo diretamente enterrado, ${informada}`,
      aviso: `Resistividade do solo acima de 2,5 K·m/W em cabo diretamente enterrado: adotado o fator 0,90 do ${GUIA} (IEC 60364-5-52:2009), menor que o da Tabela 41 da norma, que é para eletrodutos.`,
    };
  }
  return { ...base, valor: linha[1], tabela: 'Tabela 41', detalhe: `coluna de ${dado(linha[0], 0)} K·m/W, ${informada}` };
}

function fatorAgrupamento(i: Instalacao): Fator | Erro {
  const base = { simbolo: 'fa', nome: 'Fator de agrupamento' };
  const n = i.circuitos;
  const circuitos = `${n} ${n === 1 ? 'circuito' : 'circuitos'}`;
  if (i.agrupamento !== 'eletrodutos-enterrados' && i.agrupamento !== 'diretamente-enterrados') {
    // A linha 1 da Tabela 42 vai dos métodos de referência A a F: no G só se admite 1 circuito.
    if (referenciaDe(i.metodo, i.tipoCabo) === 'G') return { ...base, valor: 1, tabela: SEM_AGRUPAMENTO, detalhe: circuitos };
    // Fixado no teto ou logo abaixo dele, um só circuito já tem o fator da camada no teto.
    const noTeto = n === 1 && (i.metodo === '11A' || i.metodo === '11B');
    const numero = noTeto ? 3 : LINHA_42[i.agrupamento];
    const linha = TABELA_42[numero];
    return { ...base, valor: linha[Math.min(n, linha.length) - 1], tabela: `Tabela 42, linha ${numero}`, detalhe: circuitos };
  }

  const direto = i.agrupamento === 'diretamente-enterrados';
  const multipolar = i.tipoCabo === 'multipolar';
  const norma = direto ? 'Tabela 44' : 'Tabela 45';
  if (n === 1) return { ...base, valor: 1, tabela: SEM_AGRUPAMENTO, detalhe: circuitos };
  const tabela = direto ? TABELA_44 : TABELA_45[multipolar ? 'multipolar' : 'unipolar'];
  const linha = tabela.find(([quantos]) => quantos >= n);
  if (!linha) return { campo: 'circuitos', mensagem: `Em linhas enterradas, a tabela vai até ${tabela.at(-1)![0]} circuitos.` };
  const distancias = direto ? DISTANCIAS_44 : DISTANCIAS_45;
  const posicao = distancias.indexOf(i.distancia ?? '');
  if (posicao < 0) {
    const onde = direto ? 'cabos' : 'eletrodutos';
    return { campo: 'distancia', mensagem: `Escolha a distância entre ${onde}: nula, ${distancias.slice(1).map((d) => (d === 'diametro' ? 'um diâmetro' : `${d} m`)).join(', ')}.` };
  }
  const distancia = i.distancia === 'nula' ? 'distância nula'
    : i.distancia === 'diametro' ? 'distância de um diâmetro' : `distância de ${i.distancia} m`;
  const linhaUsada = linha[0] === n ? '' : ` (linha de ${linha[0]})`;
  const suposto = direto ? '' : `, um ${multipolar ? 'cabo multipolar' : 'condutor'} por eletroduto`;
  const fator = { ...base, valor: linha[posicao + 1], detalhe: `${circuitos}${linhaUsada}, ${distancia}${suposto}` };
  if (n <= CIRCUITOS_DA_NORMA) return { ...fator, tabela: norma };
  // Acrescentar um circuito nunca aumenta a capacidade: o teto é o valor da norma para 6 circuitos.
  const teto = tabela.find(([quantos]) => quantos === CIRCUITOS_DA_NORMA)![posicao + 1];
  if (fator.valor > teto) {
    return {
      ...fator,
      valor: teto,
      tabela: norma,
      detalhe: `${circuitos}, ${distancia}${suposto}: valor para ${CIRCUITOS_DA_NORMA} circuitos`,
      aviso: `A ${norma} da ${NORMA} vai até ${CIRCUITOS_DA_NORMA} circuitos, e o ${GUIA} (IEC 60364-5-52:2009) dá, para ${circuitos}, um fator maior que o dela: adotado o valor da norma para ${CIRCUITOS_DA_NORMA} circuitos.`,
    };
  }
  const numeroNoGuia = direto ? 15 : multipolar ? 16 : 17;
  return {
    ...fator,
    tabela: `${GUIA}, tabela ${numeroNoGuia}`,
    aviso: `A ${norma} da ${NORMA} vai até ${CIRCUITOS_DA_NORMA} circuitos: o fator de agrupamento de ${circuitos} é do ${GUIA} (IEC 60364-5-52:2009).`,
  };
}

// Cada conjunto em paralelo conta como um circuito; ter menos só vale com os conjuntos separados.
export const paralelosPorFase = (circuitos: number, condutoresPorFase: number) =>
  `${circuitos} ${circuitos === 1 ? 'circuito' : 'circuitos'} para ${condutoresPorFase} condutores por fase`;
export const avisoDosParalelos = (circuitos: number, condutoresPorFase: number) =>
  `Há ${condutoresPorFase} condutores por fase e ${circuitos} ${circuitos === 1 ? 'circuito informado' : 'circuitos informados'}: `
  + 'no mesmo grupo, cada conjunto em paralelo conta como um circuito, e a capacidade é menor. '
  + 'O cálculo supõe que há conjuntos fora do grupo, separados.';

const ITEM_ESPALHADAS = 'item 6.2.5.5.5';
// 6.2.5.5.5: com seções fora de três tamanhos consecutivos, 1/√n no lugar de um fator de tabela maior.
function comSecoesEspalhadas(fator: Fator, n: number): Fator {
  const valor = 1 / Math.sqrt(n);
  if (fator.valor <= valor) return fator;
  return {
    simbolo: fator.simbolo, nome: fator.nome, valor, tabela: ITEM_ESPALHADAS,
    detalhe: `1/√${n}, para ${n} circuitos com seções fora de três tamanhos consecutivos`,
  };
}

export function calcularAmpacidade(
  i: Instalacao, cabo: CaboDaTabela, condutoresPorFase: number, secoesEspalhadas = false,
): { ok: true; resultado: ResultadoAmpacidade } | { ok: false; erros: Erro[] } {
  const erros: Erro[] = [];
  const recusar = (campo: string, mensagem: string) => { erros.push({ campo, mensagem }); };

  const metodo = METODOS.find((m) => m.id === i.metodo);
  const referencia = metodo?.referencia[i.tipoCabo];
  if (!metodo) recusar('metodo', 'Escolha o método de instalação da Tabela 33.');
  else if (!referencia) {
    recusar('tipoCabo', `O método ${metodo.numero} não prevê ${i.tipoCabo === 'isolado' ? 'condutor isolado' : `cabo ${i.tipoCabo}`}.`);
  }
  const classeValida = i.classe === 70 || i.classe === 90;
  if (!classeValida) recusar('classe', 'Escolha a classe da isolação: 70 °C ou 90 °C.');
  const carregadosValidos = [2, 3, 4].includes(i.condutoresCarregados);
  if (!carregadosValidos) recusar('condutoresCarregados', 'Escolha 2, 3 ou 4 condutores carregados.');
  if (!Number.isInteger(condutoresPorFase) || condutoresPorFase < 1) {
    recusar('condutoresPorFase', 'Use um número inteiro de condutores por fase, a partir de 1.');
  } else if (referencia === 'G' && condutoresPorFase > 1) {
    recusar('condutoresPorFase', 'No método G, a norma não dá fator de agrupamento: use 1 condutor por fase.');
  }

  const circuitosValidos = Number.isInteger(i.circuitos) && i.circuitos >= 1;
  if (!circuitosValidos) recusar('circuitos', 'Informe o número de circuitos agrupados, um inteiro a partir de 1.');

  let iTabela: number | undefined;
  let agrupamento: Fator | undefined;
  if (referencia) {
    if (!agrupamentosDoMetodo(i.metodo, i.tipoCabo).includes(i.agrupamento)) {
      recusar('agrupamento', 'Esse agrupamento não vale para o método e o tipo de cabo escolhidos.');
    } else if (referencia === 'G' && circuitosValidos && i.circuitos > 1) {
      recusar('circuitos', 'No método G, a norma não dá fator de agrupamento: informe 1 circuito.');
    } else if (circuitosValidos) {
      const saida = fatorAgrupamento(i);
      if ('campo' in saida) erros.push(saida);
      else agrupamento = secoesEspalhadas ? comSecoesEspalhadas(saida, i.circuitos) : saida;
    }
    if (classeValida && carregadosValidos) {
      const numero = numeroDaTabela(referencia, i.classe);
      const linha = TABELAS[numero][cabo.material].find(([secao]) => secao === cabo.secao);
      const posicao = coluna(referencia, i);
      if (!linha) {
        const material = cabo.material === 'cobre' ? 'cobre' : 'alumínio';
        recusar('secao', `A Tabela ${numero} não traz a seção de ${dado(cabo.secao, 0)} mm² em ${material}.`);
      }
      if (posicao === null) {
        recusar('disposicao', referencia === 'F'
          ? 'Escolha a disposição dos três cabos: trifólio ou plano.'
          : 'Escolha a disposição dos cabos espaçados: horizontal ou vertical.');
      }
      if (linha && posicao !== null) iTabela = linha[posicao + 1];
    }
  }

  const noSolo = referencia === 'D';
  let temperatura: Fator | null = null;
  if (classeValida) {
    temperatura = fatorTemperatura(i.classe, i.temperatura, noSolo);
    if (!temperatura) {
      const maxima = TABELA_40[noSolo ? 'solo' : 'ar'][i.classe].at(-1)![0];
      recusar('temperatura', `Informe a temperatura, até ${maxima} °C para a isolação de ${i.classe} °C.`);
    }
  }
  const solo = noSolo ? fatorSolo(i.resistividadeSolo, i.metodo) : null;
  if (noSolo && !solo) {
    recusar('resistividadeSolo', 'Informe a resistividade térmica do solo, maior que zero e até 3 K·m/W.');
  }

  if (erros.length > 0 || !metodo || !referencia || iTabela === undefined || !temperatura || !agrupamento) {
    return { ok: false, erros };
  }

  const aplicados: Fator[] = [temperatura, agrupamento];
  if (solo) aplicados.push(solo);
  if (i.condutoresCarregados === 4) {
    aplicados.push({
      simbolo: 'fn', nome: 'Fator de 4 condutores carregados', valor: 0.86, tabela: 'item 6.2.5.6.1',
      detalhe: 'neutro carregado, sobre a coluna de 3 condutores',
    });
  }

  const n = condutoresPorFase;
  const iz = aplicados.reduce((total, f) => total * f.valor, iTabela) * n;
  const avisos = aplicados.flatMap((f) => f.aviso ?? []);
  if (i.circuitos < n) avisos.push(avisoDosParalelos(i.circuitos, n));
  if (referencia === 'G' && i.condutoresCarregados === 2) {
    avisos.push('No método G, a norma só traz a coluna de 3 condutores carregados: usada também para 2.');
  }

  // O único fator que é conta, 1/√n, sai sem as casas todas; os demais são das tabelas.
  const escrito = (f: Fator) => (f.tabela === ITEM_ESPALHADAS ? computado(f.valor) : dado(f.valor, 2));
  const passos: Passo[] = aplicados.filter((f) => f.valor !== 1).map((f) => ({
    titulo: f.nome,
    formula: f.simbolo,
    substituicao: `${f.simbolo} = ${escrito(f)}`,
    valor: f.valor,
    unidade: '',
    referencia: `${citar(f.tabela)}: ${f.detalhe}`,
  }));

  const carregados = i.condutoresCarregados === 2 && referencia !== 'G' ? 2 : 3;
  const tabelas = aplicados.map((f) => f.tabela);
  passos.push({
    titulo: 'Capacidade de condução corrigida',
    formula: ['Iz = Itab', ...aplicados.map((f) => f.simbolo), ...(n > 1 ? ['n'] : [])].join(' · '),
    substituicao: [`Iz = ${dado(iTabela, 0)}`, ...aplicados.map(escrito), ...(n > 1 ? [String(n)] : [])].join(' · '),
    valor: iz,
    unidade: 'A',
    referencia: [
      `${NORMA}: Tabela 33 (método ${metodo.numero}, referência ${referencia})`,
      `Tabela ${numeroDaTabela(referencia, i.classe)} (${carregados} condutores carregados)`,
      ...tabelas.filter((t) => !doGuia(t)),
      ...tabelas.filter(doGuia),
    ].join('; '),
  });

  return {
    ok: true,
    resultado: {
      referencia, iTabela, iz, avisos, passos,
      fatores: aplicados.map(({ simbolo, nome, valor, tabela }) => ({ simbolo, nome, valor, tabela })),
    },
  };
}
