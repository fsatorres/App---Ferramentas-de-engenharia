import type { Passo } from './tipos';

// Sem separador de milhar; o ponto ou a vírgula é o decimal.
const SIMPLES = /^-?\d+([.,]\d+)?$/;
// Milhar com ponto, aceito somente quando há vírgula decimal.
const COM_MILHAR = /^-?[1-9]\d{0,2}(\.\d{3})+,\d+$/;
// "1.250" pode ser 1,25 ou 1250; "0.125" só pode ser decimal.
const AMBIGUO = /^-?(?!0\.)\d+\.\d{3}$/;

export const numeroAmbiguo = (texto: string) => AMBIGUO.test(texto.trim());

export function lerNumero(texto: string): number | null {
  const t = texto.trim();
  if (numeroAmbiguo(t)) return null;

  let normalizado: string;
  if (SIMPLES.test(t)) normalizado = t.replace(',', '.');
  else if (COM_MILHAR.test(t)) normalizado = t.replaceAll('.', '').replace(',', '.');
  else return null;

  const valor = Number(normalizado);
  return Number.isFinite(valor) ? valor : null;
}

// Criar o formatador custa muito mais que usá-lo, e a seção mínima formata os passos de cada cabo da família.
const formatadores = new Map<number, Intl.NumberFormat>();

export function formatar(valor: number, casas: number): string {
  let formatador = formatadores.get(casas);
  if (!formatador) {
    formatador = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: casas,
      maximumFractionDigits: casas,
      signDisplay: 'negative', // evita "-0,00"
    });
    formatadores.set(casas, formatador);
  }
  return formatador.format(valor);
}

// Uma casa para baixo por vez não passa do limite; a folga preserva o valor exato (90 não vira 89,9).
export function formatarAbaixo(valor: number, casas: number): string {
  const escala = 10 ** casas;
  return formatar(Math.floor(valor * escala * (1 + 1e-9)) / escala, casas);
}

// Duas casas, ou mais quando o arredondamento esconderia de que lado do limite o valor está.
export function formatarContraLimite(valor: number, limite: number): string {
  const acima = Math.abs(valor) > limite * (1 + 1e-9);
  let texto = formatar(valor, 2);
  for (let casas = 3; casas <= 12; casas++) {
    if ((Math.abs(Number(texto.replaceAll('.', '').replace(',', '.'))) > limite) === acima) break;
    texto = formatar(valor, casas);
  }
  return texto;
}

const impresso = (v: number, casas: number) => Number(formatar(v, casas).replaceAll('.', '').replace(',', '.'));

// As casas de dois números comparados que se arredondam só para o texto: as de cada um. Quando isso igualaria os lados
// do que não atende, saem as que os separam.
export function casasDoVeredito(a: number, b: number, atende: boolean, casas: (v: number) => number): [number, number] {
  let mais = 0;
  while (!atende && mais < 12 && impresso(a, casas(a) + mais) === impresso(b, casas(b) + mais)) mais++;
  return [casas(a) + mais, casas(b) + mais];
}

// Casas com que dois números comparados se imprimem sem contradizer a comparação entre eles: no mínimo duas.
// Não vale para os iguais dentro da folga, que se imprimem como um só.
export function casasDoPar(a: number, b: number): number {
  let casas = 2;
  while (casas < 12 && Math.sign(impresso(a, casas) - impresso(b, casas)) !== Math.sign(a - b)) casas++;
  return casas;
}

// Dois números comparados, prontos para sair lado a lado: diferentes ganham casas até se distinguirem; os iguais
// dentro da folga da comparação saem como um só.
export function parComparado(a: number, b: number, folga: number): { casas: number; a: string; b: string } {
  if (Math.abs(a - b) <= Math.abs(b) * folga) return { casas: 2, a: formatar(b, 2), b: formatar(b, 2) };
  const casas = casasDoPar(a, b);
  return { casas, a: formatar(a, casas), b: formatar(b, casas) };
}

// Resultado de um passo da memória, igual na tela e no relatório.
export function numeroDoPasso({ valor, unidade, limite, casas, paraBaixo }: Passo): string {
  if (paraBaixo) return formatarAbaixo(valor, 1);
  if (casas !== undefined) return formatar(valor, casas);
  if (limite !== undefined) return formatarContraLimite(valor, limite);
  return formatar(valor, unidade === 'Ω/km' ? 4 : 2);
}

// A unidade como se escreve depois do número: o "%" vai junto.
export const sufixoDaUnidade = (unidade: string) => (unidade === '%' ? unidade : ` ${unidade}`);

// Texto sem perda para campos e CSV: vírgula decimal, sem milhar nem notação científica.
export function paraCampo(valor: number): string {
  const [mantissa, expoente] = String(valor).split('e');
  if (expoente === undefined) return mantissa.replace('.', ',');

  const sinal = mantissa.startsWith('-') ? '-' : '';
  const [inteiro, fracao = ''] = mantissa.slice(sinal.length).split('.');
  const digitos = inteiro + fracao;
  const casaDecimal = inteiro.length + Number(expoente);
  // String() só usa expoente abaixo de 1e-6 ou a partir de 1e21: a vírgula fica fora dos dígitos.
  return casaDecimal <= 0
    ? `${sinal}0,${'0'.repeat(-casaDecimal)}${digitos}`
    : `${sinal}${digitos.padEnd(casaDecimal, '0')}`;
}

// Números das substituições; negativos entre parênteses para não encostar no operador.
// O máximo de 100 casas é o limite do Intl.
function num(valor: number, casas: number): string {
  const texto = formatar(valor, Math.min(casas, 100));
  return texto.startsWith('-') ? `(${texto})` : texto;
}

// Dado de entrada: sem perda, com pelo menos `minimo` casas.
export const dado = (valor: number, minimo: number) =>
  num(valor, Math.max(minimo, paraCampo(valor).split(',')[1]?.length ?? 0));

// Valor intermediário: pelo menos 6 algarismos significativos e `minimo` casas.
export const calculado = (valor: number, minimo: number) =>
  num(valor, valor === 0 ? minimo : Math.max(minimo, 5 - Math.floor(Math.log10(Math.abs(valor)))));

// Valor que veio de conta, mostrado como dado: pelo menos 6 algarismos significativos, sem zeros à direita.
export const computado = (valor: number) =>
  calculado(valor, 0).replace(/(,\d*?)0+(?=\)?$)/, '$1').replace(/,(?=\)?$)/, '');
