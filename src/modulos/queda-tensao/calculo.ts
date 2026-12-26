import { familiaDoCabo } from '../../nucleo/cabos';
import { calculado, computado, dado, parComparado } from '../../nucleo/numeros';
import type { Cabo, Erro, Passo } from '../../nucleo/tipos';
import {
  calcularAmpacidade, classeDaIsolacao, paralelosPorFase, type Instalacao, type ResultadoAmpacidade,
} from '../ampacidade/calculo';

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
  instalacao?: Instalacao; // sem ela, só se verifica a queda
};

// Correntes que podem ocorrer juntas nas três fases, com o mesmo FP; `nome` diz qual: "com a demanda".
export type CasoDeCarga = { nome: string; correntes: Record<'A' | 'B' | 'C', number>; fp: number };
// A queda somada carga a carga, com o ângulo de cada uma, na tensão mais prejudicada: r · ativa + x · reativa, em V com
// r e x em Ω. `faseNeutro`: a tensão é a de fase; senão, entre fases, ou de uma fase posta na base da de linha.
export type SomaDasCargas = {
  // `neutro`: como em `desequilibrio`; 0, sem ele.
  pior: (z: { r: number; x: number }, neutro: number) =>
    { nome: string; ativa: number; reativa: number; fases: string; sequencia: string; faseNeutro: boolean };
  semNeutro?: true; // o trecho não leva neutro: vale só a soma
};
// O que só o projeto de quadros informa; não faz parte da entrada gravada.
export type Complemento = {
  secoesEspalhadas?: boolean; // no mesmo eletroduto, fora de três tamanhos consecutivos (6.2.5.5.5)
  // Trifásico com neutro e correntes diferentes, ou duas fases com neutro (tensão entre fases, terceira corrente zero): vale o pior caso. `neutro` é a seção da fase dividida pela do neutro.
  desequilibrio?: { casos: CasoDeCarga[]; neutro: number };
  soma?: SomaDasCargas; // só em trifásico
  calculados?: boolean; // corrente, FP e limite vêm de contas: saem sem as casas todas
};

export type Resultado = {
  corrente: number;
  rCorrigido: number; // por condutor
  // Com `desequilibrio`, `quedaV` e `tensaoCarga` são da pior fase, entre fase e neutro.
  quedaV: number;
  quedaPct: number;
  tensaoCarga: number;
  atende: boolean; // todos os critérios verificados
  atendeQueda: boolean;
  faseNeutro?: true; // `quedaV` e `tensaoCarga` são entre fase e neutro
  ampacidade?: ResultadoAmpacidade & { atende: boolean };
  comprimentoMax: number | null;
  passos: Passo[];
};

// Coeficiente de variação da resistência a 20 °C, em 1/°C.
export const ALFA = { cobre: 0.00393, aluminio: 0.00403 };
// Folga relativa para que a queda igual ao limite não reprove por ruído de ponto flutuante.
export const TOLERANCIA = 1e-9;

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

const atendeAmpacidade = (corrente: number, iz: number) => corrente <= iz * (1 + TOLERANCIA);

// Os campos recusados pela ampacidade são os da instalação; o número de condutores por fase é da entrada.
function errosDaInstalacao(erros: Erro[], daEntrada: Erro[]): Erro[] {
  const ja = new Set(daEntrada.map((e) => e.campo));
  return erros
    // A entrada já apontou a seção ou os condutores por fase: não se repete.
    .filter(({ campo }) => !((campo === 'secao' || campo === 'condutoresPorFase') && ja.has(campo)))
    .map(({ campo, mensagem }) => ({
      campo: campo === 'condutoresPorFase' ? campo : `instalacao.${campo}`, mensagem,
    }));
}

// A comparação com a corrente vai no passo de Iz, para a tela só apresentar os passos.
function compararComCorrente(passo: Passo, corrente: number): Passo {
  if (passo.unidade !== 'A') return passo;
  const iz = passo.valor;
  const atende = atendeAmpacidade(corrente, iz);
  const par = parComparado(corrente, iz, TOLERANCIA);
  return {
    ...passo,
    limite: corrente,
    casas: par.casas,
    comparacao: `Corrente de projeto de ${par.a} A `
      + `${atende ? 'menor ou igual à' : 'maior que a'} capacidade Iz: ${atende ? 'atende' : 'não atende'}.`,
  };
}

// Escolhas que dariam uma capacidade maior que a real. As do lado seguro passam. `aceita`: o cálculo não a recusou.
function incoerencias(e: Entrada, aceita: boolean): Erro[] {
  const i = e.instalacao;
  if (!i) return [];
  const erros: Erro[] = [];
  if (e.sistema === 'tri' && i.condutoresCarregados === 2) {
    erros.push({
      campo: 'instalacao.condutoresCarregados',
      mensagem: 'Um circuito trifásico tem pelo menos 3 condutores carregados: escolha 3 ou 4.',
    });
  }
  if (i.classe === 90 && classeDaIsolacao(e.cabo.isolacao) === 70) {
    erros.push({
      campo: 'instalacao.classe',
      mensagem: `A isolação ${e.cabo.isolacao.trim()} é de 70 °C: não use a capacidade da classe de 90 °C.`,
    });
  }
  if (aceita && i.circuitos < e.condutoresPorFase && !i.paralelosConferidos) {
    erros.push({
      campo: 'instalacao.circuitos',
      mensagem: `Circuitos agrupados: ${paralelosPorFase(i.circuitos, e.condutoresPorFase)}. `
        + 'Confira e escolha “Conferi”, ou digite outro número.',
    });
  }
  return erros;
}

type Desequilibrada = { quedaV: number; textos: () => { formula: string; substituicao: string; referencia: string } };

// Queda no pior caso e na pior fase, com o retorno pelo neutro. Para a fase a, com I em relação à tensão dela e o mesmo FP nas três:
//   In = Ia + Ib + Ic (soma vetorial) = [Ia - (Ib + Ic)/2 ∓ j·(√3/2)·(Ib - Ic)]·(cos φ - j·sen φ)
//   ΔVa = Re{(R + jX)·(Ia + k·In)} = z·[Ia + k·(Ia - (Ib + Ic)/2)] ± w·k·(√3/2)·(Ib - Ic)
// com z = R·cos φ + X·sen φ, w = X·cos φ - R·sen φ e k = Sfase/Sneutro (a impedância do neutro em relação à da fase).
// O sinal depende da sequência das fases, que não se conhece: vale o maior, com |w|·|Ib - Ic|.
// Como saem os números da substituição: os de conta e, à parte, os que seriam digitados.
type Escrita = { conta: (v: number, casas: number) => string; entrada: (v: number, casas: number) => string };
const escrita = (calculados?: boolean): Escrita => (calculados
  ? { conta: computado, entrada: computado } : { conta: calculado, entrada: dado });

function quedaDesequilibrada(
  e: Entrada, r: number, { casos, neutro: k }: NonNullable<Complemento['desequilibrio']>, conta: Escrita['conta'],
): Desequilibrada | undefined {
  let pior: Desequilibrada | undefined;
  for (const caso of casos) {
    for (const fase of ['A', 'B', 'C'] as const) {
      const q = quedaNaFase(e, r, caso, fase, k, conta);
      // No empate, a menos de ruído, fica o primeiro caso.
      if (!pior || q.quedaV > pior.quedaV * (1 + TOLERANCIA)) pior = q;
    }
  }
  return pior;
}

function quedaNaFase(
  e: Entrada, r: number, { nome, correntes, fp: cos }: CasoDeCarga, fase: 'A' | 'B' | 'C', k: number, conta: Escrita['conta'],
): Desequilibrada {
  const n = e.condutoresPorFase;
  const sen = (e.natureza === 'capacitiva' ? -1 : 1) * Math.sqrt(1 - cos * cos);
  const z = (r * cos + e.cabo.x * sen) / n;
  const w = Math.abs(r * sen - e.cabo.x * cos) / n;
  const outras = (['A', 'B', 'C'] as const).filter((f) => f !== fase);
  const [b, c] = correntes[outras[0]] >= correntes[outras[1]] ? outras : [outras[1], outras[0]];
  const [ia, ib, ic] = [correntes[fase], correntes[b], correntes[c]];
  const quedaV = (e.comprimento / 1000) * (z * (ia + k * (ia - (ib + ic) / 2)) + w * k * (Math.sqrt(3) / 2) * (ib - ic));

  // Só o caso que fica é escrito.
  const textos = () => {
    const divisor = n > 1 ? ` / ${n}` : '';
    const reativa = r * sen >= e.cabo.x * cos;
    const igual = k === 1;
    const expressao = (l: string, [vr, vx, vc, vs]: string[], [a, b1, c1]: string[], razao: string) =>
      `(${l} / 1000) · ((${vr} · ${vc} + ${vx} · ${vs}) · (${igual ? `2 · ${a} - (${b1} + ${c1}) / 2` : `${a} + ${razao} · (${a} - (${b1} + ${c1}) / 2)`})`
      + ` + (${reativa ? `${vr} · ${vs} - ${vx} · ${vc}` : `${vx} · ${vc} - ${vr} · ${vs}`})${igual ? '' : ` · ${razao}`} · √3 / 2 · (${b1} - ${c1}))`;
    return {
      formula: `ΔV = ${expressao('L', [...(n > 1 ? ['R / n', 'X / n'] : ['R', 'X']), 'cos φ', 'sen φ'], [`I${fase}`, `I${b}`, `I${c}`], '(Sfase / Sneutro)')}`,
      substituicao: `ΔV = ${expressao(
        dado(e.comprimento, 2),
        [`${conta(r, 4)}${divisor}`, `${dado(e.cabo.x, 4)}${divisor}`, conta(cos, 3), conta(sen, 4)],
        [ia, ib, ic].map((i) => conta(i, 2)), conta(k, 2),
      )}`,
      referencia: `Fase ${fase}, a mais desfavorável, ${nome}; retorno pelo neutro e o mesmo fator de potência nas fases`,
    };
  };
  return { quedaV, textos };
}

function quedaSomada(e: Entrada, r: number, { soma, desequilibrio }: Complemento, conta: Escrita['conta']) {
  const n = e.condutoresPorFase;
  const { nome, ativa, reativa, fases, sequencia, faseNeutro } = soma!.pior({ r: r / n, x: e.cabo.x / n }, soma!.semNeutro ? 0 : desequilibrio?.neutro ?? 1);
  const divisor = n > 1 ? ' / n' : '';
  const tensao = faseNeutro ? `entre a fase ${fases} e o neutro` : fases.includes('-') ? `entre as fases ${fases}` : `da fase ${fases}, vezes √3`;
  return {
    quedaV: (e.comprimento / 1000) * (r / n * ativa + e.cabo.x / n * reativa), faseNeutro,
    textos: () => ({
      formula: `ΔV = (L / 1000) · (R${divisor} · Ia + X${divisor} · Ir)`,
      substituicao: `ΔV = (${dado(e.comprimento, 2)} / 1000) · (${conta(r, 4)}${n > 1 ? ` / ${n}` : ''} · ${conta(ativa, 2)} + ${dado(e.cabo.x, 4)}${n > 1 ? ` / ${n}` : ''} · ${conta(reativa, 2)})`,
      referencia: `Tensão ${tensao}, a mais prejudicada, ${nome}, na sequência de fases ${sequencia}. Ia e Ir: soma, carga a carga, das partes da corrente em fase e em quadratura com `
        + `essa tensão${faseNeutro ? ', com o retorno pelo neutro' : ''}; a carga que a elevaria ${faseNeutro ? 'só conta no neutro' : 'fica de fora'}`,
    }),
  };
}

export function calcular(e: Entrada, complemento: Complemento = {}): { ok: true; resultado: Resultado } | { ok: false; erros: Erro[] } {
  const erros = validar(e);
  const saida = e.instalacao && calcularAmpacidade(e.instalacao, e.cabo, e.condutoresPorFase, complemento.secoesEspalhadas);
  const daInstalacao = [...incoerencias(e, Boolean(saida?.ok)), ...(saida && !saida.ok ? errosDaInstalacao(saida.erros, erros) : [])];
  if (erros.length > 0 || daInstalacao.length > 0) return { ok: false, erros: [...erros, ...daInstalacao] };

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
  const equilibradaV = (tri ? Math.sqrt(3) : 2) * corrente * (e.comprimento / 1000) * (rCorrigido / n * cos + x / n * sen);
  // A desequilibrada se compara com a tensão de fase; nunca vale menos que a da corrente de projeto nas três fases.
  const { conta, entrada } = escrita(complemento.calculados);
  const porFase = (tri || e.sistema === 'bi') && complemento.desequilibrio ? quedaDesequilibrada(e, rCorrigido, complemento.desequilibrio, conta) : undefined;
  const naLinha = (x: { quedaV: number; faseNeutro: boolean }) => x.quedaV * (x.faseNeutro ? Math.sqrt(3) : 1);
  const desequilibrada = porFase && porFase.quedaV * Math.sqrt(3) > equilibradaV * (1 + TOLERANCIA) ? { ...porFase, faseNeutro: true } : undefined;
  const daSoma = tri && complemento.soma ? quedaSomada(e, rCorrigido, complemento, conta) : undefined;
  const outra = desequilibrada ? naLinha(desequilibrada) : equilibradaV;
  // No empate com a conta de sempre, fica ela, que é a mais simples de conferir.
  const usaSoma = daSoma && (naLinha(daSoma) > outra * (1 + TOLERANCIA) || (complemento.soma!.semNeutro && naLinha(daSoma) < outra * (1 - TOLERANCIA)));
  const escolhida = usaSoma ? daSoma : desequilibrada;
  const textos = escolhida?.textos();
  const quedaV = escolhida?.quedaV ?? equilibradaV;
  const pior = escolhida?.faseNeutro;
  const tensao = pior ? e.tensao / Math.sqrt(3) : e.tensao;
  const tensaoNum = `${dado(e.tensao, 2)}${pior ? ' / √3' : ''}`;
  const quedaPct = quedaV / tensao * 100;
  const tensaoCarga = tensao - quedaV;
  const atendeQueda = tensaoCarga > 0 && Math.abs(quedaPct) <= e.limitePct * (1 + TOLERANCIA);
  const ampacidade = saida?.ok ? {
    ...saida.resultado,
    passos: saida.resultado.passos.map((p) => compararComCorrente(p, corrente)),
    atende: atendeAmpacidade(corrente, saida.resultado.iz),
  } : undefined;
  const atende = atendeQueda && (ampacidade?.atende ?? true);
  const comprimentoMax = quedaV > 0 ? e.comprimento * e.limitePct / quedaPct : null;

  const fator = tri ? '√3' : '2';
  const porCondutor = n > 1 ? ' / n' : '';
  const divisor = n > 1 ? ` / ${n}` : '';
  const impedancia = cc ? `R${porCondutor}` : `(R${porCondutor} · cos φ + X${porCondutor} · sen φ)`;
  const impedanciaNum = cc
    ? `${conta(rCorrigido, 4)}${divisor}`
    : `(${conta(rCorrigido, 4)}${divisor} · ${entrada(cos, 3)} + ${dado(x, 4)}${divisor} · ${conta(sen, 4)})`;
  const correnteNum = e.carga.tipo === 'corrente' ? entrada(corrente, 2) : conta(corrente, 2);
  const referencia = e.limiteReferencia.trim() || undefined;

  // A corrente sai com as casas com que é comparada à capacidade.
  const casas = ampacidade && { casas: parComparado(corrente, ampacidade.iz, TOLERANCIA).casas };
  const passos: Passo[] = [...(passoCorrente ? [{ ...passoCorrente, ...casas }] : []), ...(ampacidade?.passos ?? [])];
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
      formula: textos?.formula ?? `ΔV = ${fator} · I · (L / 1000) · ${impedancia}`,
      substituicao: textos?.substituicao ?? `ΔV = ${fator} · ${correnteNum} · (${dado(e.comprimento, 2)} / 1000) · ${impedanciaNum}`,
      valor: quedaV,
      unidade: 'V',
      ...(textos && { referencia: textos.referencia }),
    },
    {
      titulo: 'Queda percentual',
      formula: `ΔV% = ΔV / ${pior ? '(V / √3)' : 'V'} · 100`,
      substituicao: `ΔV% = ${conta(quedaV, 2)} / ${pior ? `(${tensaoNum})` : tensaoNum} · 100`,
      valor: quedaPct,
      unidade: '%',
      limite: e.limitePct,
      referencia,
    },
    {
      titulo: 'Tensão na carga',
      formula: `Vc = V${pior ? ' / √3' : ''} - ΔV`,
      substituicao: `Vc = ${tensaoNum} - ${conta(quedaV, 2)}`,
      valor: tensaoCarga,
      unidade: 'V',
    },
  );
  if (comprimentoMax !== null) {
    passos.push({
      titulo: 'Comprimento máximo',
      formula: 'Lmax = L · ΔVlim% / ΔV%',
      substituicao: `Lmax = ${dado(e.comprimento, 2)} · ${entrada(e.limitePct, 2)} / ${conta(quedaPct, 4)}`,
      valor: comprimentoMax,
      unidade: 'm',
      paraBaixo: true,
      referencia,
    });
  }

  return {
    ok: true,
    resultado: {
      corrente, rCorrigido, quedaV, quedaPct, tensaoCarga, atende, atendeQueda, comprimentoMax, passos,
      ...(pior && { faseNeutro: true as const }),
      ...(ampacidade && { ampacidade }),
    },
  };
}

// O que se deduz de um catálogo fica guardado com a lista dele, que nunca é alterada: outra lista, outra dedução.
type DoCatalogo = { familias: Map<string, Cabo[]>; achadas: Map<string, SecaoMinima | undefined> };
const catalogos = new WeakMap<Cabo[], DoCatalogo>();

function doCatalogo(catalogo: Cabo[]): DoCatalogo {
  const guardado = catalogos.get(catalogo);
  if (guardado) return guardado;
  const familias = new Map<string, Cabo[]>();
  for (const cabo of catalogo) {
    const chave = familiaDoCabo(cabo);
    const familia = familias.get(chave);
    if (familia) familia.push(cabo);
    else familias.set(chave, [cabo]);
  }
  for (const familia of familias.values()) {
    familia.sort((a, b) => a.secao - b.secao || b.r - a.r || b.x - a.x
      || a.tempRef - b.tempRef || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  const novo: DoCatalogo = { familias, achadas: new Map() };
  catalogos.set(catalogo, novo);
  return novo;
}

// Da menor para a maior seção. Entre cabos da mesma seção a ordem não vem do catálogo: primeiro o do
// próprio cenário, depois o de maior resistência e reatância (o mais desfavorável).
function candidatos(e: Entrada, catalogo: Cabo[]): Cabo[] {
  const familia = doCatalogo(catalogo).familias.get(familiaDoCabo(e.cabo)) ?? [];
  const proprio = familia.find((c) => c.id === e.cabo.id);
  if (!proprio) return familia;
  const outros = familia.filter((c) => c !== proprio);
  const lugar = outros.findIndex((c) => c.secao >= proprio.secao);
  return lugar < 0 ? [...outros, proprio] : [...outros.slice(0, lugar), proprio, ...outros.slice(lugar)];
}

// Sem a origem não há como dizer a família.
const daFamilia = (e: Entrada, catalogo: Cabo[]) => (e.cabo.origem.trim() === '' ? [] : candidatos(e, catalogo));

// A mesma regra na tela e no relatório; `undefined` quando o catálogo não tem a família do cabo.
export function menorSecaoDaFamilia(e: Entrada, catalogo: Cabo[]): Cabo | null | undefined {
  const familia = daFamilia(e, catalogo);
  return familia.length ? primeiraPelaQueda(e, familia) : undefined;
}

// Menor seção que atende somente ao critério de queda de tensão.
export function menorSecao(e: Entrada, catalogo: Cabo[]): Cabo | null {
  return primeiraPelaQueda(e, candidatos(e, catalogo));
}

function primeiraPelaQueda(e: Entrada, emOrdem: Cabo[]): Cabo | null {
  return emOrdem.find((cabo) => {
    // Sem a instalação: uma seção fora das tabelas de ampacidade ainda tem queda de tensão.
    const saida = calcular({ ...e, cabo, instalacao: undefined });
    return saida.ok && saida.resultado.atendeQueda;
  }) ?? null;
}

export type SecaoMinima = {
  cabo: Cabo | null; // menor seção que atende a todos os critérios verificados
  porQueda: Cabo | null;
  porAmpacidade: Cabo | null; // null também quando não há instalação
  // Qual das duas seções é a encontrada; sem a seção de um critério, o que falta.
  criterio: 'queda' | 'ampacidade' | 'ambos';
};

// A tela e o rascunho do relatório perguntam pela mesma entrada, em objetos diferentes; quatro cenários cabem com folga.
const MAXIMO_GUARDADO = 32;

// Só faz sentido com uma entrada que `calcular` aceita: com a instalação recusada, nenhuma seção
// passa pela ampacidade e o critério sai como `ampacidade`.
export function secaoMinima(e: Entrada, catalogo: Cabo[]): SecaoMinima | undefined {
  const { achadas } = doCatalogo(catalogo);
  const chave = JSON.stringify(e);
  if (achadas.has(chave)) return achadas.get(chave);
  const achada = procurarSecaoMinima(e, catalogo);
  if (achadas.size >= MAXIMO_GUARDADO) achadas.delete(achadas.keys().next().value!);
  achadas.set(chave, achada);
  return achada;
}

function procurarSecaoMinima(e: Entrada, catalogo: Cabo[]): SecaoMinima | undefined {
  const familia = daFamilia(e, catalogo);
  if (!familia.length) return undefined;
  const porQueda = primeiraPelaQueda(e, familia);
  if (!e.instalacao) return { cabo: porQueda, porQueda, porAmpacidade: null, criterio: 'queda' };

  const avaliados = familia.map((cabo) => ({ cabo, saida: calcular({ ...e, cabo }) }));
  const primeiro = (teste: (r: Resultado) => boolean) =>
    avaliados.find(({ saida }) => saida.ok && teste(saida.resultado))?.cabo ?? null;
  const cabo = primeiro((r) => r.atende);
  const porAmpacidade = primeiro((r) => r.ampacidade?.atende === true);
  if (!porAmpacidade) return { cabo, porQueda, porAmpacidade, criterio: 'ampacidade' };
  if (!porQueda) return { cabo, porQueda, porAmpacidade, criterio: 'queda' };
  const daQueda = cabo?.secao === porQueda.secao;
  const daAmpacidade = cabo?.secao === porAmpacidade.secao;
  const criterio = daQueda === daAmpacidade ? 'ambos' : daQueda ? 'queda' : 'ampacidade';
  return { cabo, porQueda, porAmpacidade, criterio };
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
