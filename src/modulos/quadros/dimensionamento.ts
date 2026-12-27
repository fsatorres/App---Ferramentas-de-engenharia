// Dimensionamento de um circuito: seção, disjuntor, neutro e condutor de proteção (NBR 5410:2004).
import { paraCampo, parComparado } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';
import type { Instalacao } from '../ampacidade/calculo';
import { calcular, TOLERANCIA, type CasoDeCarga, type Resultado, type SomaDasCargas } from '../queda-tensao/calculo';
import { avisoDaTemperatura, parDeAmpacidade } from '../queda-tensao/formato';

export const DISJUNTORES = [10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400, 500, 630, 800];

export type Pedido = {
  uso: 'iluminacao' | 'forca';
  sistema: 'mono' | 'bi' | 'tri';
  tensao: number;
  ib: number;
  fp: number;
  natureza: 'indutiva' | 'capacitiva';
  comNeutro: boolean;
  comprimento: number;
  condutoresPorFase: number;
  tempCondutor: number;
  familia: Cabo[]; // mesma origem, material, isolação e arranjo; várias seções
  instalacao: Instalacao; // com `circuitos` já contado
  secao: number | null; // null = automática
  disjuntor: number | null; // null = automático
  disjuntores: number[];
  limiteQuedaPct: number | null; // null: a meta do alimentador ainda não se sabe
  limiteRigido: boolean; // o limite do circuito; a meta do alimentador (false) só avisa
  // Num dos dois trechos de um circuito com transformador: o limite é a parte dele na queda do circuito. Passar da parte não
  // recusa nem dá pendência aqui, só `atende: false`: quem reprova, e diz por quê, é o conjunto.
  doConjunto?: true;
  tetoQuedaPct?: number; // no alimentador: a automática fica abaixo dele, se alguma seção o permite
  neutroReduzido: boolean; // o usuário confirmou as três condições de 6.2.6.2.6
  casosDeCarga?: CasoDeCarga[]; // com neutro, em duas ou três fases: a queda é a do pior caso, na pior fase
  soma?: SomaDasCargas; // no alimentador ligado a um transformador: a queda não fica abaixo da somada carga a carga
  semMeta?: string; // por que não sobra meta, quando não é só pela queda até a origem do trecho
  secoesEspalhadas?: boolean; // no eletroduto, fora de três tamanhos consecutivos (6.2.5.5.5)
};

export type Criterio = 'secao-minima' | 'ampacidade' | 'protecao' | 'queda';

export type Dimensionado = {
  secao: number;
  criterio: Criterio | 'fixada';
  in: number;
  iz: number;
  calculo: Resultado;
  neutro: number | null;
  terra: number;
  atende: boolean;
  pendencias: string[];
  avisos: string[];
  sugestao?: { secao: number; in: number }; // quando algo fixado não atende
  menorQuedaPct?: number; // no alimentador que chega ao teto, ou no trecho que passa da parte dele: a menor queda que uma seção com capacidade daria
};

// Vale para todo resultado: a tela e o relatório o dizem uma vez, fora de `avisos`.
export const DA_PROTECAO = 'Supõe o condutor de proteção no mesmo cabo ou eletroduto das fases; fora dele, a NBR 5410 (6.4.3.1.4) pede no mínimo, '
  + 'em cobre, 2,5 mm² com proteção mecânica ou 4 mm² sem ela, e 16 mm² em alumínio.';
export const AVISO_DIMENSIONAMENTO =
  `Não verifica curto-circuito, capacidade de interrupção, seletividade nem proteção contra choques. ${DA_PROTECAO}`;
export const avisoDoDimensionamento = (comCurto: boolean) => (comCurto ? 'Não verifica seletividade, coordenação de retaguarda nem proteção '
  + `contra choques. Barramento e DPS precisam suportar a Ik do quadro: o app não verifica. ${DA_PROTECAO}` : AVISO_DIMENSIONAMENTO);

export const SERIE = [
  0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400, 500, 630, 800, 1000,
];
// Tabela 48: neutro reduzido, pela seção de fase.
const TABELA_48: Record<number, number> = {
  35: 25, 50: 25, 70: 35, 95: 50, 120: 70, 150: 70, 185: 95, 240: 120, 300: 150, 400: 185,
};

const comercial = (minima: number) => SERIE.find((s) => s >= minima) ?? minima;

// Tabela 47.
export function secaoMinimaDoUso(uso: Pedido['uso'], material: Cabo['material']): number {
  if (material === 'aluminio') return 16;
  return uso === 'iluminacao' ? 1.5 : 2.5;
}

// Tabela 58, para o mesmo metal da fase.
export function secaoDoTerra(fase: number): number {
  if (fase <= 16) return comercial(fase);
  return fase <= 35 ? 16 : comercial(fase / 2);
}

export function secaoDoNeutro(
  fase: number, p: Pick<Pedido, 'sistema' | 'comNeutro' | 'neutroReduzido'>,
): number | null {
  if (!p.comNeutro) return null;
  const igual = comercial(fase);
  return p.neutroReduzido && p.sistema === 'tri' ? TABELA_48[igual] ?? igual : igual;
}

// Neutro carregado por harmônicas contraria as condições da redução.
const neutroCarregado = (p: Pedido) => p.instalacao.condutoresCarregados === 4;
const neutroUsado = (p: Pedido, fase: number) => secaoDoNeutro(fase, { ...p, neutroReduzido: p.neutroReduzido && !neutroCarregado(p) });

const positivo = (v: number) => Number.isFinite(v) && v > 0;
const cabe = (corrente: number, limite: number) => corrente <= limite * (1 + TOLERANCIA);
const mm2 = (secao: number) => `${paraCampo(secao)} mm²`;
const disjuntorDe = (corrente: number) => `disjuntor de ${paraCampo(corrente)} A`;

type Avaliacao = { calculo: Resultado; iz: number; avisos: string[] } | { motivos: string[] };
type Secao = { secao: number; avaliar: () => Avaliacao };
type Aceita = Extract<Avaliacao, { iz: number }>;
type Escolha = { ok: true; indice: number } | { ok: false; pendencias: string[] };

const temLimite = (p: Pedido): p is Pedido & { limiteQuedaPct: number } => p.limiteQuedaPct !== null && p.limiteQuedaPct > 0;

// Sem limite a cumprir, nada do que depende dele vale.
const semLimite = (r: Resultado): Resultado => ({
  ...r,
  atende: false,
  atendeQueda: false,
  comprimentoMax: null,
  passos: r.passos.filter((passo) => passo.titulo !== 'Comprimento máximo').map((passo) => {
    if (passo.titulo !== 'Queda percentual') return passo;
    const { limite: _limite, comparacao: _comparacao, ...resto } = passo;
    return resto;
  }),
});

// Entre cabos da mesma seção vale o de maior queda, porque o resultado só diz a seção.
function avaliarSecao(p: Pedido, cabos: Cabo[]): Avaliacao {
  let pior: Aceita | undefined;
  for (const cabo of cabos) {
    const entrada = {
      sistema: p.sistema, tensao: p.tensao, carga: { tipo: 'corrente' as const, a: p.ib }, fp: p.fp, natureza: p.natureza,
      comprimento: p.comprimento, cabo, condutoresPorFase: p.condutoresPorFase, tempCondutor: p.tempCondutor,
      // `calcular` recusa um limite que não seja positivo: vai um qualquer, e `semLimite` tira o que sai dele.
      limitePct: temLimite(p) ? p.limiteQuedaPct : 1,
      limiteReferencia: '', instalacao: p.instalacao,
    };
    const neutro = neutroUsado(p, cabo.secao);
    const saida = calcular(entrada, {
      secoesEspalhadas: p.secoesEspalhadas,
      calculados: true, // Ib, FP e limite saem das cargas e da árvore
      ...(p.casosDeCarga && neutro !== null && {
        desequilibrio: { casos: p.casosDeCarga, neutro: Math.max(1, cabo.secao / neutro) },
      }),
      ...(p.soma && { soma: p.soma }),
    });
    if (!saida.ok) return { motivos: saida.erros.map((e) => e.mensagem) };
    const calculo = temLimite(p) ? saida.resultado : semLimite(saida.resultado);
    if (!calculo.ampacidade) return { motivos: ['Informe a instalação.'] };
    if (!pior || Math.abs(calculo.quedaPct) > Math.abs(pior.calculo.quedaPct)) {
      // Aqui a queda decide a seção: avisa-se com qualquer temperatura abaixo da classe.
      const { classe } = p.instalacao;
      const avisos = [...calculo.ampacidade.avisos, ...(p.tempCondutor < classe ? [avisoDaTemperatura(classe, p.tempCondutor)] : [])];
      pior = { calculo, iz: calculo.ampacidade.iz, avisos };
    }
  }
  return pior ?? { motivos: [] };
}

// Em ordem crescente; cada seção só é calculada se for consultada, e uma vez.
function secoesDaFamilia(p: Pedido): Secao[] {
  const porSecao = new Map<number, Cabo[]>();
  for (const cabo of p.familia) {
    if (positivo(cabo.secao)) porSecao.set(cabo.secao, [...(porSecao.get(cabo.secao) ?? []), cabo]);
  }
  return [...porSecao].sort(([a], [b]) => a - b).map(([secao, cabos]) => {
    let guardada: Avaliacao | undefined;
    return { secao, avaliar: () => (guardada ??= avaliarSecao(p, cabos)) };
  });
}

const consumido = (p: Pedido) => p.semMeta ?? `a queda até a origem dele já consome ${p.limiteRigido ? 'todo o limite' : 'toda a meta'}.`;

// Queda (ou elevação) e limite, com casas que não contradizem a comparação.
function textoDaQueda(p: Pedido, { calculo }: Aceita) {
  const par = parComparado(Math.abs(calculo.quedaPct), p.limiteQuedaPct ?? 100, TOLERANCIA);
  return { nome: calculo.quedaV < 0 ? 'elevação' : 'queda', valor: `${par.a}%`, limite: `${par.b}%` };
}

// O motivo comum a todas as seções; o que muda de uma para outra é a seção fora das tabelas.
function motivoComum(recusadas: string[][]): string[] {
  const comuns = recusadas[0].filter((m) => recusadas.every((motivos) => motivos.includes(m)));
  return comuns.length ? comuns : ['Nenhuma seção desta família está nas tabelas de capacidade da norma.'];
}

// Menor seção que cumpre os critérios com o disjuntor dado.
function escolherSecao(p: Pedido, secoes: Secao[], minima: number, corrente: number): Escolha {
  const recusadas: string[][] = [];
  let acimaDoTeto: number | undefined; // a menor que cumpre tudo, menos o teto de queda ou a parte no conjunto
  let maior: { secao: number; a: Aceita } | undefined;
  let maiorComCapacidade: typeof maior;
  for (const [indice, { secao, avaliar }] of secoes.entries()) {
    if (secao < minima) continue;
    const a = avaliar();
    if ('motivos' in a) {
      recusadas.push(a.motivos);
      continue;
    }
    maior = { secao, a };
    if (!cabe(p.ib, a.iz) || !cabe(corrente, a.iz)) continue;
    maiorComCapacidade = maior;
    if (p.limiteRigido) {
      if (a.calculo.atendeQueda) return { ok: true, indice };
      if (p.doConjunto) acimaDoTeto ??= indice;
    } else if (a.calculo.tensaoCarga > 0) {
      if (a.calculo.quedaPct < (p.tetoQuedaPct ?? Infinity)) return { ok: true, indice };
      acimaDoTeto ??= indice;
    }
  }
  if (acimaDoTeto !== undefined) return { ok: true, indice: acimaDoTeto };

  const recusar = (...pendencias: string[]): Escolha => ({ ok: false, pendencias });
  if (maiorComCapacidade) {
    if (p.limiteRigido && !temLimite(p)) return recusar(`Não sobra queda de tensão para este trecho: ${consumido(p)}`);
    const { nome, valor, limite } = textoDaQueda(p, maiorComCapacidade.a);
    // O alimentador só é recusado quando nem sobra tensão na carga.
    return recusar(`Nenhuma seção desta família ${p.limiteRigido ? `cumpre o limite de queda de tensão de ${limite}`
      : 'evita uma queda de tensão igual ou maior que a tensão da rede'}: a de ${mm2(maiorComCapacidade.secao)} dá ${nome} de ${valor}.`);
  }
  if (maior) {
    const { a: { iz }, secao } = maior;
    // Com o disjuntor fixado abaixo da corrente, é a corrente que não cabe.
    const daCorrente = p.ib > corrente;
    const par = parDeAmpacidade(daCorrente ? p.ib : corrente, iz);
    return recusar(`Nenhuma seção desta família tem capacidade para ${daCorrente ? `a corrente de ${par.corrente}` : `o ${disjuntorDe(corrente)}`}: `
      + `a de ${mm2(secao)} conduz ${par.capacidade}.`);
  }
  if (recusadas.length) return recusar(...motivoComum(recusadas));
  return recusar(`Esta família não tem seção a partir da mínima de ${mm2(minima)}.`);
}

// O primeiro critério que a seção imediatamente menor não cumpre; as que estão fora das tabelas não contam.
function criterioDaSecao(p: Pedido, secoes: Secao[], indice: number, minima: number, corrente: number): Criterio {
  for (let i = indice - 1; i >= 0 && secoes[i].secao >= minima; i--) {
    const a = secoes[i].avaliar();
    if ('motivos' in a) continue;
    if (!cabe(p.ib, a.iz)) return 'ampacidade';
    return cabe(corrente, a.iz) ? 'queda' : 'protecao';
  }
  return 'secao-minima';
}

function disjuntorAutomatico(p: Pedido): number | string {
  const validos = p.disjuntores.filter(positivo);
  if (!validos.length) return 'Informe os disjuntores disponíveis.';
  const servem = validos.filter((d) => cabe(p.ib, d));
  if (servem.length) return Math.min(...servem);
  const maior = Math.max(...validos);
  return `Nenhum disjuntor da lista atende à corrente de ${parDeAmpacidade(p.ib, maior).corrente}: o maior é de ${paraCampo(maior)} A.`;
}

// Combinações que contariam menos condutores que os do circuito, com capacidade maior que a real.
function errosDosCondutores({ sistema, comNeutro, instalacao: { condutoresCarregados: carregados } }: Pedido): string[] {
  if (sistema === 'mono') return comNeutro ? [] : ['Um circuito de uma fase precisa do neutro.'];
  if (carregados >= 3) return [];
  if (sistema === 'tri') return [`Um circuito trifásico tem pelo menos 3 condutores carregados: a instalação informa ${carregados}.`];
  return comNeutro ? [`Duas fases com neutro têm 3 condutores carregados: a instalação informa ${carregados}.`] : [];
}

export function dimensionar(p: Pedido): { ok: true; resultado: Dimensionado } | { ok: false; pendencias: string[] } {
  const recusar = (...pendencias: string[]) => ({ ok: false as const, pendencias });
  if (!positivo(p.ib)) return recusar('Informe a carga: a corrente de projeto precisa ser maior que zero.');
  if (p.disjuntor !== null && !positivo(p.disjuntor)) return recusar('Informe a corrente do disjuntor, maior que zero.');
  const dosCondutores = errosDosCondutores(p);
  if (dosCondutores.length) return recusar(...dosCondutores);
  const secoes = secoesDaFamilia(p);
  if (!secoes.length) return recusar('Escolha um cabo do catálogo: não há seções desta família.');

  const { material } = p.familia[0];
  const minima = secaoMinimaDoUso(p.uso, material);
  const automatico = disjuntorAutomatico(p);
  // A solução toda automática, que é também a sugestão quando algo fixado não atende.
  const sugerir = () => {
    if (typeof automatico === 'string') return recusar(automatico);
    const escolha = escolherSecao(p, secoes, minima, automatico);
    return escolha.ok ? { ...escolha, in: automatico } : escolha;
  };

  const corrente = p.disjuntor ?? automatico;
  if (typeof corrente === 'string') return recusar(corrente);
  let indice: number;
  if (p.secao !== null) {
    indice = secoes.findIndex((s) => s.secao === p.secao);
    if (indice < 0) return recusar(`A seção de ${mm2(p.secao)} não existe nesta família de cabos.`);
  } else {
    let escolha = escolherSecao(p, secoes, minima, corrente);
    // Nenhuma seção serve ao disjuntor fixado: fica a automática, com a pendência.
    if (!escolha.ok && p.disjuntor !== null) {
      const sugerida = sugerir();
      if (sugerida.ok) escolha = sugerida;
    }
    if (!escolha.ok) return escolha;
    indice = escolha.indice;
  }

  const { secao, avaliar } = secoes[indice];
  const a = avaliar();
  if ('motivos' in a) return recusar(...a.motivos);

  const pendencias: string[] = [];
  const avisos = [...a.avisos];
  if (secao < minima) {
    pendencias.push(`Seção de ${mm2(secao)} menor que a mínima de ${mm2(minima)} para circuitos de `
      + `${p.uso === 'forca' ? 'força' : 'iluminação'} em ${material === 'cobre' ? 'cobre' : 'alumínio'}.`);
  }
  if (!cabe(p.ib, a.iz)) {
    const par = parDeAmpacidade(p.ib, a.iz);
    pendencias.push(`Corrente de ${par.corrente} maior que a capacidade do cabo, ${par.capacidade}.`);
  }
  if (!cabe(p.ib, corrente)) {
    pendencias.push(`Corrente de ${parDeAmpacidade(p.ib, corrente).corrente} maior que o ${disjuntorDe(corrente)}.`);
  }
  if (!cabe(corrente, a.iz)) {
    pendencias.push(`Disjuntor de ${paraCampo(corrente)} A maior que a capacidade do cabo, ${parDeAmpacidade(corrente, a.iz).capacidade}.`);
  }
  const conduz = (s: Secao) => {
    const x = s.avaliar();
    return s.secao >= minima && 'iz' in x && cabe(p.ib, x.iz) && cabe(corrente, x.iz) ? x : undefined;
  };
  const passaDaParte = p.doConjunto === true && !a.calculo.atendeQueda;
  if (!a.calculo.atendeQueda && !passaDaParte) {
    const { nome, valor, limite } = textoDaQueda(p, a);
    const texto = `${nome === 'queda' ? 'Queda' : 'Elevação'} de tensão de ${valor}`;
    const recusada = p.limiteRigido || a.calculo.tensaoCarga <= 0;
    if (p.limiteQuedaPct === null) {
      if (recusada) pendencias.push(`${texto} neste trecho, igual ou maior que a tensão da rede.`);
    } else if (!temLimite(p)) (recusada ? pendencias : avisos).push(`${texto} neste trecho: ${consumido(p)}`);
    else if (recusada) pendencias.push(`${texto} acima do limite de ${limite}.`);
    else {
      const cumpre = secoes.find((s) => conduz(s)?.calculo.atendeQueda);
      avisos.push(`${texto} acima da meta de ${limite}: ${cumpre ? `a seção de ${mm2(cumpre.secao)} a cumpriria` : 'nenhuma seção desta família a cumpre'}.`);
    }
  }

  // Só vale para a seção que atende à corrente e à proteção.
  const noTeto = !pendencias.length && !p.limiteRigido && a.calculo.quedaPct >= (p.tetoQuedaPct ?? Infinity);
  const menorQuedaPct = noTeto || passaDaParte
    ? Math.min(...(passaDaParte ? [a.calculo.quedaPct] : []), ...secoes.flatMap((s) => conduz(s)?.calculo.quedaPct ?? [])) : undefined;

  const neutro = neutroUsado(p, secao);
  if (neutroCarregado(p) && secaoDoNeutro(secao, p) !== neutro) {
    avisos.push('Neutro não reduzido: com 4 condutores carregados, ele fica igual à fase.');
  }
  if (p.condutoresPorFase > 1) {
    avisos.push(`Com ${p.condutoresPorFase} condutores por fase, ${neutro === null ? 'o condutor de proteção é' : 'o neutro e o condutor de proteção são'} por conjunto.`);
  }
  if (material === 'aluminio') avisos.push('O condutor de proteção indicado também é de alumínio, como as fases.');

  const atende = pendencias.length === 0 && !passaDaParte;
  const sugerida = atende ? undefined : sugerir();
  // No conjunto, `sugerir` devolve também a que passa da parte: essa não resolve.
  const resolve = (i: number) => {
    const x = secoes[i].avaliar();
    return !p.doConjunto || ('iz' in x && x.calculo.atendeQueda);
  };
  return {
    ok: true,
    resultado: {
      secao, in: corrente, iz: a.iz, calculo: a.calculo, neutro, terra: secaoDoTerra(secao), atende, pendencias, avisos,
      criterio: p.secao === null ? criterioDaSecao(p, secoes, indice, minima, corrente) : 'fixada',
      ...(menorQuedaPct !== undefined && { menorQuedaPct }),
      ...(sugerida?.ok && resolve(sugerida.indice) && { sugestao: { secao: secoes[sugerida.indice].secao, in: sugerida.in } }),
    },
  };
}
