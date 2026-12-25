// As contas do transformador trifásico entre dois quadros. As da placa supõem que `errosDaPlaca` não achou nada.
import { parComparado } from '../../nucleo/numeros';
import type { Erro } from '../../nucleo/tipos';
import { TOLERANCIA } from '../queda-tensao/calculo';
import type { Fase } from './projeto';

export type Tensoes = { linha: number; fase: number }; // V
export type Ligacao = 'triangulo-estrela' | 'estrela-estrela'; // o autotransformador é estrela-estrela
export type Placa = { potencia: number; impedancia: number; perdasVazio: number; perdasTotais: number }; // kVA, %, W, W
export type PorFase = Record<Fase, number>; // A

// Triângulo-estrela: as linhas que alimentam o enrolamento de cada fase do secundário. É uma convenção: as linhas
// de verdade dependem do grupo da ligação (Dyn1, Dyn11...), que troca as linhas entre si, mas não os valores.
const LINHAS: Record<Fase, [Fase, Fase]> = { A: ['A', 'B'], B: ['B', 'C'], C: ['C', 'A'] };

// Corrente do primário de um conjunto de correntes de UM circuito no secundário. `fases`: as do circuito, em
// qualquer ordem. As de vários circuitos se somam linha a linha: sem os ângulos, a soma nunca fica abaixo da real.
export function noPrimario(correnteA: number, fases: Fase[], ligacao: Ligacao, primario: Tensoes, secundario: Tensoes): PorFase {
  const a = primario.linha / secundario.linha;
  const saida: PorFase = { A: 0, B: 0, C: 0 };
  if (ligacao === 'estrela-estrela' || fases.length === 3) {
    for (const f of fases) saida[f] = correnteA / a;
    return saida;
  }
  // Entre duas fases, a linha comum aos dois enrolamentos recebe as duas parcelas: fica com o dobro.
  for (const f of fases) for (const linha of LINHAS[f]) saida[linha] += correnteA / (Math.sqrt(3) * a);
  return saida;
}

export function correnteNominal(potencia: number, t: Tensoes): number {
  return (potencia * 1000) / (Math.sqrt(3) * t.linha);
}

export function resistenciaEReatancia({ potencia, impedancia, perdasVazio, perdasTotais }: Placa): { r: number; x: number } { // %
  const r = ((perdasTotais - perdasVazio) / 1000 / potencia) * 100;
  return { r, x: Math.sqrt(Math.max(0, impedancia ** 2 - r ** 2)) }; // r = Z pode dar um resto negativo
}

// `corrente`: a da fase mais carregada do secundário, em A.
export function perdas(placa: Placa, corrente: number, secundario: Tensoes): { kw: number; kvar: number; carregamento: number } {
  const carregamento = corrente / correnteNominal(placa.potencia, secundario);
  const { x } = resistenciaEReatancia(placa);
  return {
    kw: (placa.perdasVazio + (placa.perdasTotais - placa.perdasVazio) * carregamento ** 2) / 1000,
    kvar: (x / 100) * placa.potencia * carregamento ** 2,
    carregamento,
  };
}

const seno = (fp: number) => Math.sqrt(Math.max(0, 1 - fp ** 2));

// Em % da tensão do secundário, com carga indutiva.
export function quedaInterna(placa: Placa, corrente: number, fp: number, secundario: Tensoes): number {
  const { r, x } = resistenciaEReatancia(placa);
  return (corrente / correnteNominal(placa.potencia, secundario)) * (r * fp + x * seno(fp));
}

// O fator pelo qual as correntes do primário aumentam por causa das perdas, e o FP resultante. Sem carga não há o
// que aumentar: o fator é 1, e as perdas em vazio ficam por conta de quem chama.
export function comPerdas(kva: number, fp: number, p: { kw: number; kvar: number }): { fator: number; fp: number } {
  if (kva === 0) return { fator: 1, fp };
  const kw = kva * fp + p.kw;
  const total = Math.hypot(kw, kva * seno(fp) + p.kvar);
  return { fator: total / kva, fp: kw / total };
}

export function errosDaPlaca(x: { [campo in keyof Placa]: number | null }): Erro[] {
  const { potencia, impedancia, perdasVazio, perdasTotais } = x;
  const erros: Erro[] = [];
  const serve = (v: number | null, minimo: number): v is number => Number.isFinite(v) && v! >= minimo;
  const recusar = (campo: keyof Placa, mensagem: string) => erros.push({ campo, mensagem });

  const temPotencia = serve(potencia, 0) && potencia > 0;
  const temImpedancia = serve(impedancia, 0) && impedancia < 100;
  const temVazio = serve(perdasVazio, 0);
  const temTotais = serve(perdasTotais, 0);
  if (!temPotencia) recusar('potencia', 'Informe a potência do transformador, em kVA, maior que zero.');
  if (!temImpedancia) recusar('impedancia', 'Informe a impedância do transformador, em %, zero ou maior e menor que 100.');
  if (!temVazio) recusar('perdasVazio', 'Informe as perdas em vazio do transformador, em W, zero ou maiores.');
  if (!temTotais) recusar('perdasTotais', 'Informe as perdas totais do transformador, em W, zero ou maiores.');
  if (!temVazio || !temTotais) return erros;
  if (perdasTotais < perdasVazio) {
    recusar('perdasTotais', 'As perdas totais do transformador não podem ser menores que as perdas em vazio.');
  } else if (temPotencia && temImpedancia) {
    const { r } = resistenciaEReatancia({ potencia, impedancia, perdasVazio, perdasTotais });
    if (r > impedancia * (1 + TOLERANCIA)) {
      const par = parComparado(r, impedancia, TOLERANCIA);
      recusar('impedancia', `As perdas do transformador dão uma resistência de ${par.a}%, maior que a impedância de ${par.b}%: confira a potência, a impedância e as perdas.`);
    }
  }
  return erros;
}
