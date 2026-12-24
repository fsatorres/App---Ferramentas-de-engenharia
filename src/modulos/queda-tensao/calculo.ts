import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Cabo, Erro, Passo } from '../../nucleo/tipos';

export type Sistema = 'cc' | 'mono' | 'bi' | 'tri';

export type Entrada = {
  sistema: Sistema;
  tensao: number;
  carga: { tipo: 'corrente'; a: number } | { tipo: 'potencia'; w: number; rendimento: number };
  fp: number;
  natureza: 'indutiva' | 'capacitiva';
  comprimento: number;
  cabo: Cabo;
  condutoresPorFase: number;
  tempCondutor: number;
  limitePct: number;
  limiteReferencia: string;
};

export type Resultado = {
  corrente: number;
  rCorrigido: number; // por condutor
  quedaV: number;
  quedaPct: number;
  tensaoCarga: number;
  atende: boolean;
  comprimentoMax: number | null;
  passos: Passo[];
};

// Coeficiente de variação da resistência a 20 °C, em 1/°C.
export const ALFA = { cobre: 0.00393, aluminio: 0.00403 };
// Folga relativa para que a queda igual ao limite não reprove por ruído de ponto flutuante.
const TOLERANCIA = 1e-9;

const fatorTemperatura = (alfa: number, temperatura: number) => 1 + alfa * (temperatura - 20);

function validar(e: Entrada): Erro[] {
  const erros: Erro[] = [];
  const exigir = (ok: boolean, campo: string, mensagem: string) => {
    if (!ok) erros.push({ campo, mensagem });
  };
  const positivo = (v: number) => Number.isFinite(v) && v > 0;
  const fracao = (v: number) => positivo(v) && v <= 1;
  const temperaturaValida = (t: number) => Number.isFinite(t) && fatorTemperatura(ALFA[e.cabo.material], t) > 0;
  const cc = e.sistema === 'cc';
  const tensaoMax = cc ? 1500 : 1000;

  exigir(positivo(e.tensao) && e.tensao <= tensaoMax, 'tensao',
    `Informe a tensão, maior que zero e até ${tensaoMax} V (baixa tensão).`);
  if (e.carga.tipo === 'corrente') {
    exigir(positivo(e.carga.a), 'carga', 'Informe a corrente, maior que zero.');
  } else {
    exigir(positivo(e.carga.w), 'carga', 'Informe a potência, maior que zero.');
    exigir(fracao(e.carga.rendimento), 'rendimento', 'Informe o rendimento, maior que 0 e no máximo 1.');
  }
  if (!cc) exigir(fracao(e.fp), 'fp', 'Informe o fator de potência, maior que 0 e no máximo 1.');
  exigir(positivo(e.comprimento), 'comprimento', 'Informe o comprimento, maior que zero.');
  exigir(positivo(e.cabo.secao), 'secao', 'Informe a seção do cabo, maior que zero.');
  exigir(positivo(e.cabo.r), 'r', 'Informe a resistência do cabo, maior que zero.');
  if (!cc) exigir(Number.isFinite(e.cabo.x) && e.cabo.x >= 0, 'x', 'Informe a reatância do cabo, zero ou maior.');
  exigir(temperaturaValida(e.cabo.tempRef), 'tempRef',
    'Informe a temperatura de referência da resistência, em °C, com um valor fisicamente possível.');
  exigir(Number.isInteger(e.condutoresPorFase) && e.condutoresPorFase >= 1, 'condutoresPorFase',
    'Use um número inteiro de condutores por fase, a partir de 1.');
  exigir(temperaturaValida(e.tempCondutor), 'tempCondutor',
    'Informe a temperatura do condutor, em °C, com um valor fisicamente possível.');
  exigir(positivo(e.limitePct), 'limitePct', 'Informe o limite de queda, em %, maior que zero.');
  return erros;
}

// Números das substituições; negativos entre parênteses para não encostar no operador.
// O máximo de 100 casas é o limite do Intl.
function num(valor: number, casas: number): string {
  const texto = formatar(valor, Math.min(casas, 100));
  return texto.startsWith('-') ? `(${texto})` : texto;
}

// Dado de entrada: sem perda, com pelo menos `minimo` casas.
const dado = (valor: number, minimo: number) =>
  num(valor, Math.max(minimo, paraCampo(valor).split(',')[1]?.length ?? 0));

// Valor intermediário: pelo menos 6 algarismos significativos e `minimo` casas.
const calculado = (valor: number, minimo: number) =>
  num(valor, valor === 0 ? minimo : Math.max(minimo, 5 - Math.floor(Math.log10(Math.abs(valor)))));

function correnteDeProjeto(e: Entrada): { corrente: number; passo?: Passo } {
  if (e.carga.tipo === 'corrente') return { corrente: e.carga.a };

  const { w, rendimento } = e.carga;
  const cc = e.sistema === 'cc';
  const tri = e.sistema === 'tri';
  const fp = cc ? 1 : e.fp;
  const corrente = w / ((tri ? Math.sqrt(3) : 1) * e.tensao * fp * rendimento);
  const raiz = tri ? '√3 · ' : '';
  return {
    corrente,
    passo: {
      titulo: 'Corrente de projeto',
      formula: `I = P / (${raiz}V${cc ? '' : ' · cos φ'} · η)`,
      substituicao: `I = ${dado(w, 2)} / (${raiz}${dado(e.tensao, 2)}${cc ? '' : ` · ${dado(e.fp, 3)}`} · ${dado(rendimento, 3)})`,
      valor: corrente,
      unidade: 'A',
    },
  };
}

export function calcular(e: Entrada): { ok: true; resultado: Resultado } | { ok: false; erros: Erro[] } {
  const erros = validar(e);
  if (erros.length > 0) return { ok: false, erros };

  const cc = e.sistema === 'cc';
  const tri = e.sistema === 'tri';
  const n = e.condutoresPorFase;
  const { corrente, passo: passoCorrente } = correnteDeProjeto(e);

  const alfa = ALFA[e.cabo.material];
  // A razão entre parênteses devolve o próprio R quando as duas temperaturas são iguais.
  const rCorrigido = e.cabo.r * (fatorTemperatura(alfa, e.tempCondutor) / fatorTemperatura(alfa, e.cabo.tempRef));

  const cos = cc ? 1 : e.fp;
  const sen = cc ? 0 : (e.natureza === 'capacitiva' ? -1 : 1) * Math.sqrt(1 - e.fp * e.fp);
  const x = cc ? 0 : e.cabo.x;
  const quedaV = (tri ? Math.sqrt(3) : 2) * corrente * (e.comprimento / 1000) * (rCorrigido / n * cos + x / n * sen);
  const quedaPct = quedaV / e.tensao * 100;
  const tensaoCarga = e.tensao - quedaV;
  const atende = tensaoCarga > 0 && Math.abs(quedaPct) <= e.limitePct * (1 + TOLERANCIA);
  const comprimentoMax = quedaV > 0 ? e.comprimento * e.limitePct / quedaPct : null;

  const fator = tri ? '√3' : '2';
  const porFase = n > 1 ? ' / n' : '';
  const divisor = n > 1 ? ` / ${n}` : '';
  const impedancia = cc ? `R${porFase}` : `(R${porFase} · cos φ + X${porFase} · sen φ)`;
  const impedanciaNum = cc
    ? `${calculado(rCorrigido, 4)}${divisor}`
    : `(${calculado(rCorrigido, 4)}${divisor} · ${dado(cos, 3)} + ${dado(x, 4)}${divisor} · ${calculado(sen, 4)})`;
  const correnteNum = e.carga.tipo === 'corrente' ? dado(corrente, 2) : calculado(corrente, 2);
  const referencia = e.limiteReferencia.trim() || undefined;

  const passos: Passo[] = passoCorrente ? [passoCorrente] : [];
  passos.push(
    {
      titulo: 'Resistência corrigida',
      formula: 'R = Rref · (1 + α · (θ - 20)) / (1 + α · (θref - 20))',
      substituicao: `R = ${dado(e.cabo.r, 4)} · (1 + ${dado(alfa, 5)} · (${dado(e.tempCondutor, 1)} - 20)) / (1 + ${dado(alfa, 5)} · (${dado(e.cabo.tempRef, 1)} - 20))`,
      valor: rCorrigido,
      unidade: 'Ω/km',
    },
    {
      titulo: 'Queda de tensão',
      formula: `ΔV = ${fator} · I · (L / 1000) · ${impedancia}`,
      substituicao: `ΔV = ${fator} · ${correnteNum} · (${dado(e.comprimento, 2)} / 1000) · ${impedanciaNum}`,
      valor: quedaV,
      unidade: 'V',
    },
    {
      titulo: 'Queda percentual',
      formula: 'ΔV% = ΔV / V · 100',
      substituicao: `ΔV% = ${calculado(quedaV, 2)} / ${dado(e.tensao, 2)} · 100`,
      valor: quedaPct,
      unidade: '%',
      limite: e.limitePct,
      referencia,
    },
    {
      titulo: 'Tensão na carga',
      formula: 'Vc = V - ΔV',
      substituicao: `Vc = ${dado(e.tensao, 2)} - ${calculado(quedaV, 2)}`,
      valor: tensaoCarga,
      unidade: 'V',
    },
  );
  if (comprimentoMax !== null) {
    passos.push({
      titulo: 'Comprimento máximo',
      formula: 'Lmax = L · ΔVlim% / ΔV%',
      substituicao: `Lmax = ${dado(e.comprimento, 2)} · ${dado(e.limitePct, 2)} / ${calculado(quedaPct, 4)}`,
      valor: comprimentoMax,
      unidade: 'm',
      paraBaixo: true,
      referencia,
    });
  }

  return {
    ok: true,
    resultado: { corrente, rCorrigido, quedaV, quedaPct, tensaoCarga, atende, comprimentoMax, passos },
  };
}

const mesmaFamilia = (a: Cabo, b: Cabo) => a.origem === b.origem && a.material === b.material
  && a.isolacao === b.isolacao && a.arranjo === b.arranjo;

// A mesma regra na tela e no relatório; `undefined` quando o catálogo não tem a família do cabo.
export function menorSecaoDaFamilia(e: Entrada, catalogo: Cabo[]): Cabo | null | undefined {
  if (e.cabo.origem === '' || !catalogo.some((c) => mesmaFamilia(c, e.cabo))) return undefined;
  return menorSecao(e, catalogo);
}

// Menor seção que atende somente ao critério de queda de tensão.
export function menorSecao(e: Entrada, catalogo: Cabo[]): Cabo | null {
  const candidatos = catalogo
    .filter((c) => mesmaFamilia(c, e.cabo))
    .sort((a, b) => a.secao - b.secao);
  return candidatos.find((cabo) => {
    const saida = calcular({ ...e, cabo });
    return saida.ok && saida.resultado.atende;
  }) ?? null;
}

export function curva(e: Entrada, pontos = 21): { comprimento: number; quedaPct: number }[] {
  const saida = calcular(e);
  if (!saida.ok || !Number.isInteger(pontos) || pontos < 2) return [];
  // A queda é proporcional ao comprimento.
  return Array.from({ length: pontos }, (_, i) => {
    const fracao = i / (pontos - 1);
    return { comprimento: e.comprimento * fracao, quedaPct: saida.resultado.quedaPct * fracao };
  });
}
