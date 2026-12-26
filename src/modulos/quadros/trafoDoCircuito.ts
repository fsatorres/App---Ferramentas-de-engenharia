// O transformador dentro de um circuito, antes da carga: conferência, contas e a divisão da queda entre os dois trechos.
import { computado, parComparado } from '../../nucleo/numeros';
import type { Erro, Passo } from '../../nucleo/tipos';
import { TOLERANCIA } from '../queda-tensao/calculo';
import { potenciaDaCarga } from './demanda';
import type { Dimensionado } from './dimensionamento';
import { tensoesDoQuadro, type Circuito, type Projeto, type Quadro } from './projeto';
import {
  ativas, cargasDoQuadro, correnteDe, errosDoTrafo, formasDoCircuito, kvaDe, parcelaDoCircuito, passosDaPlaca, SOBRECARGA, somarPerdas,
  type Cargas, type NoTrafo, type Potencia,
} from './rede';
import type { Carga } from './tiposDeCarga';
import {
  correnteNominalDe, fasesValidas, perdasNoCarregamento, resistenciaEReatancia, type Elemento, type Placa, type Tensoes,
} from './transformador';

const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);

// A placa e a ligação dele com as fases e o neutro do circuito. Sem transformador, nada.
export function errosDoTrafoDaCarga({ fases, comNeutro, transformador: trafo }: Circuito): Erro[] {
  if (!trafo) return [];
  const erros = errosDoTrafo(trafo, true);
  const recusar = (campo: string, mensagem: string) => erros.push({ campo, mensagem });
  if (erros.some((e) => e.campo === 'ligacao')) return erros;
  const n = fasesValidas(fases) ? fases.length : 0;
  let combina = true;
  if (trafo.ligacao === 'monofasico') {
    combina = n === 1 || n === 2;
    if (!combina) recusar('fases', 'Transformador monofásico: ligue o circuito a uma fase e neutro ou a duas fases, ou escolha uma ligação trifásica.');
    else if (n === 1 && !comNeutro) recusar('comNeutro', 'O transformador monofásico ligado a uma fase precisa do neutro: ponha o neutro no circuito ou escolha duas fases.');
    else if (n === 2 && comNeutro) recusar('comNeutro', 'O transformador monofásico ligado a duas fases não usa o neutro: tire o neutro do circuito ou escolha uma fase só.');
  } else {
    combina = n === 3;
    if (!combina) recusar('fases', 'Transformador trifásico: ligue o circuito às fases A, B e C, ou escolha a ligação monofásica.');
    if (trafo.ligacao === 'triangulo-estrela' && comNeutro) {
      recusar('comNeutro', 'No triângulo-estrela, o trecho antes do transformador não leva neutro: tire o neutro do circuito.');
    }
  }
  if (combina && trafo.tipo === 'auto' && n === 2 && trafo.comNeutro) {
    recusar('comNeutro', 'O autotransformador monofásico ligado a duas fases não dá neutro à carga: tire o neutro da carga ou use uma fase.');
  } else if (combina && trafo.tipo === 'auto' && n === 1 && !trafo.comNeutro) {
    recusar('comNeutro', 'No autotransformador monofásico ligado a uma fase, um dos dois condutores da carga é o neutro: marque o neutro na carga.');
  } else if (combina && trafo.tipo === 'auto' && trafo.comNeutro && !comNeutro) {
    recusar('comNeutro', 'O neutro do autotransformador é comum aos dois lados: com neutro na carga, o trecho antes dele também precisa do neutro. '
      + 'Ponha-o no circuito ou tire o da carga.');
  }
  return erros;
}

// A soma aritmética das cargas ativas, que é a do carregamento.
function potenciaDasCargas({ cargas }: Circuito, fator: (c: Carga) => number = () => 1): { kw: number; kva: number } {
  const potencias = ativas(cargas).map((c) => ({ ...potenciaDaCarga(c), f: fator(c) }));
  return { kw: soma(potencias.map((x) => x.kw * x.f)), kva: soma(potencias.map((x) => x.kva * x.f)) };
}

const perdasCom = ({ transformador }: Circuito, kva: number): Potencia => {
  const placa = transformador as Placa;
  return perdasNoCarregamento(placa, kva / placa.potencia);
};

// As perdas dos transformadores destes circuitos, com as cargas que um quadro supõe. Já estão em `parcelaDoCircuito`: servem
// aos totais mostrados e à comparação em kVA, e não se somam outra vez à corrente.
export const perdasDosCircuitos = (circuitos: Circuito[], fator?: (c: Carga) => number, vezes = 1): Potencia =>
  somarPerdas(circuitos.filter((c) => c.transformador).map((c) => perdasCom(c, potenciaDasCargas(c, fator).kva * vezes)));

// Os transformadores destes circuitos com as cargas desligadas, vistos do barramento do quadro: só as perdas em vazio, nas
// fases de cada circuito. Supõe conferidos os transformadores, estes e os de quadro no caminho.
export function emVazio(p: Projeto, ordem: Quadro[], quadroId: string, temTriangulo: boolean, circuitos: Circuito[]): { cargas: Cargas; kw: number } {
  const juntos = new Map<string, { c: Circuito; kw: number }>(); // os do mesmo quadro e das mesmas fases, num só
  for (const c of circuitos) {
    const kw = c.transformador ? c.transformador.perdasVazio! / 1000 : 0;
    const chave = JSON.stringify([c.quadroId, [...c.fases].sort()]);
    if (kw > 0) juntos.set(chave, { c, kw: kw + (juntos.get(chave)?.kw ?? 0) });
  }
  const grupos = [...juntos.values()];
  const kwDe = new Map(grupos.map(({ c, kw }) => [c, kw]));
  const parcelaDe = (c: Circuito): Elemento =>
    ({ corrente: correnteDe(tensoesDoQuadro(p, c.quadroId)!, kwDe.get(c)!, c.fases.length), fases: c.fases, atraso: 0 });
  return {
    cargas: cargasDoQuadro({ ...p, circuitos: grupos.map((x) => x.c) }, ordem, quadroId, temTriangulo, parcelaDe), kw: soma(grupos.map((x) => x.kw)),
  };
}

// O que elas acrescentam aos kW e aos kVA das cargas, para o FP de quem os alimenta; por unidade de `vezes`.
export function acrescimoDasPerdas(circuitos: Circuito[], fator: (c: Carga) => number, vezes: number): { kw: number; kva: number } {
  const cada = circuitos.filter((c) => c.transformador).map((c) => {
    const x = potenciaDasCargas(c, fator);
    const perdas = perdasCom(c, x.kva * vezes);
    const kvar = Math.sqrt(Math.max(0, x.kva ** 2 - x.kw ** 2));
    return { kw: perdas.kw / vezes, kva: Math.hypot(x.kw + perdas.kw / vezes, kvar + perdas.kvar / vezes) - x.kva };
  });
  return { kw: soma(cada.map((x) => x.kw)), kva: soma(cada.map((x) => x.kva)) };
}

// A tensão que o primário recebe: no monofásico, uma só, entre os dois condutores.
export const entradaDoTrafo = ({ fases, transformador }: Circuito, quadro: Tensoes): Tensoes => {
  if (transformador!.ligacao !== 'monofasico') return quadro;
  const v = fases.length === 1 ? quadro.fase : quadro.linha;
  return { linha: v, fase: v };
};

export type NoTrafoDaCarga = Pick<NoTrafo, 'carregamento' | 'nominal' | 'perdas' | 'passos'> & {
  queda: { v: number }; // em %
  antes: { ib: number; fp: number }; // do trecho 1, com as perdas
  depois: { ib: number; fp: number }; // do trecho 2
  sobrecarga: string[];
};

// Só as cargas, sem as perdas: o que chega ao trecho 2.
export function depoisDoTrafo(c: Circuito, tensaoDaCarga: Tensoes): { ib: number; fp: number } {
  const { kw, kva } = potenciaDasCargas(c);
  // A soma pode passar de 1 no último algarismo.
  return { ib: correnteDe(tensaoDaCarga, kva, c.transformador!.ligacao === 'monofasico' ? 1 : 3), fp: Math.min(1, kw / kva) };
}

// Supõe cargas ativas e aceitas, e que `errosDoTrafoDaCarga` não achou nada. `quadro`: as tensões do quadro do circuito.
export function passarPelaCarga(p: Projeto, c: Circuito, quadro: Tensoes, tensaoDaCarga: Tensoes): NoTrafoDaCarga {
  const trafo = c.transformador!;
  const placa = trafo as Placa;
  const primario = entradaDoTrafo(c, quadro);
  const nominal = {
    primario: correnteNominalDe(placa.potencia, primario, trafo.ligacao), secundario: correnteNominalDe(placa.potencia, tensaoDaCarga, trafo.ligacao),
  };
  const { kva } = potenciaDasCargas(c);
  const carregamento = kva / placa.potencia;
  const depois = depoisDoTrafo(c, tensaoDaCarga);

  const vista = parcelaDoCircuito(p, c);
  const { corrente: ib, atraso } = ('opcoes' in vista ? vista.opcoes[0][0] : vista) as Elemento;

  const { r, x } = resistenciaEReatancia(placa);
  const quedas = formasDoCircuito(p, c).map((forma) => {
    const [cos, sen] = [Math.cos(forma.atraso), Math.sin(forma.atraso)];
    const parte = kvaDe(quadro, forma.corrente, c.fases.length) / placa.potencia;
    return { v: parte * (r * cos + x * sen), cos, sen, corrente: parte * nominal.secundario };
  });
  const queda = quedas.reduce((a, b) => (b.v > a.v * (1 + TOLERANCIA) ? b : a));
  const passos: Passo[] = [
    ...passosDaPlaca(placa, trafo.ligacao, depois.ib, { primario, secundario: tensaoDaCarga }, nominal, 'I: a de projeto depois do transformador'),
    {
      titulo: 'Queda interna', formula: 'ΔV% = I / In · (R% · cos φ + X% · sen φ)',
      substituicao: `ΔV% = ${computado(queda.corrente)} / ${computado(nominal.secundario)} · (${computado(r)} · ${computado(queda.cos)} + ${computado(x)} · ${computado(queda.sen)})`,
      valor: queda.v, unidade: '%',
    },
  ];
  const par = parComparado(kva, placa.potencia, TOLERANCIA);
  return {
    carregamento, nominal, perdas: perdasCom(c, kva), queda: { v: queda.v }, passos, antes: { ib, fp: Math.cos(atraso) }, depois,
    sobrecarga: kva > placa.potencia * (1 + TOLERANCIA) ? [`${SOBRECARGA}cargas de ${par.a} kVA, acima da potência de ${par.b} kVA.`] : [],
  };
}

// ---- A queda do circuito, dividida entre os dois trechos ----

// Um dos trechos: `resolver` o dimensiona com a parte que lhe cabe, em %, e o deixa assim; null, sem seção.
export type Parte = { comprimento: number | null; fixa: boolean; resolver: (limitePct: number) => Dimensionado | null };

// `livre`: o limite do circuito menos a queda interna. Se há um par de seções que o cumpre, termina num deles; se não, cada
// trecho fica com a seção que a corrente e a proteção pedem, e nenhum cumpre a parte dele.
export function dividirQueda(livre: number, antes: Parte, depois: Parte): void {
  const queda = (d: Dimensionado) => d.calculo.quedaPct;
  if (antes.fixa || depois.fixa) {
    const [fixo, outro] = antes.fixa ? [antes, depois] : [depois, antes];
    const primeiro = fixo.resolver(livre);
    const segundo = outro.resolver(livre - (primeiro ? queda(primeiro) : 0));
    if (primeiro && segundo) fixo.resolver(livre - queda(segundo));
    return;
  }
  const [l1, l2] = [antes.comprimento ?? 0, depois.comprimento ?? 0];
  const proporcional = antes.resolver((livre * l1) / (l1 + l2 || 1));
  const resto = depois.resolver(livre - (proporcional ? queda(proporcional) : 0));
  if (!proporcional) return;
  if (!resto) {
    antes.resolver(livre);
    return;
  }
  if (proporcional.calculo.atendeQueda && resto.calculo.atendeQueda) return;
  // Sem limite a cumprir, sai a menor queda possível.
  const menor = depois.resolver(0)!.menorQuedaPct!;
  const primeiro = antes.resolver(livre - menor)!;
  const segundo = depois.resolver(livre - queda(primeiro))!;
  if (!primeiro.calculo.atendeQueda) antes.resolver(livre - queda(segundo));
}

// O que se conhece dos três: undefined, por calcular.
type Quedas = { antes?: number; interna?: number; depois?: number };
export function reprovacaoDoConjunto(q: Quedas, limitePct: number, { transformador, trecho }: Circuito): string {
  const partes = ([[q.antes, 'antes do transformador'], [q.interna, 'nele'], [q.depois, 'depois dele']] as const).filter(([v]) => v !== undefined);
  const par = parComparado(soma(partes.map(([v]) => v!)), Math.max(0, limitePct), TOLERANCIA);
  const ditas = partes.map(([v, onde]) => `${parComparado(v!, limitePct, TOLERANCIA).a}% ${onde}`);
  const completa = partes.length === 3;
  const fixados = [trecho.secao, transformador!.secundario.secao].filter((s) => s !== null).length;
  return `Queda de tensão do circuito ${completa ? 'de' : 'já em'} ${par.a}%, acima do limite de ${par.b}%: `
    + `${ditas.length > 1 ? `${ditas.slice(0, -1).join(', ')} e ${ditas.at(-1)}` : ditas[0]}.`
    + (!completa || fixados === 2 ? '' : ` ${fixados ? 'Com a seção fixada num trecho, nenhuma do outro' : 'Nenhuma combinação de seções'} cumpre esse limite: `
      + `${fixados ? 'a automática atende' : 'as mostradas atendem'} só à corrente e à proteção. `
      + `Reveja ${fixados ? 'a seção fixada, ' : ''}os comprimentos, a carga, o transformador ou a queda até o quadro.`);
}
