import type { Passo } from './tipos';

// Sem separador de milhar; o ponto ou a vírgula é o decimal.
const SIMPLES = /^-?\d+([.,]\d+)?$/;
// Milhar com ponto, aceito somente quando há vírgula decimal.
const COM_MILHAR = /^-?[1-9]\d{0,2}(\.\d{3})+,\d+$/;
// "1.250" pode ser 1,25 ou 1250; "0.125" só pode ser decimal.
const AMBIGUO = /^-?(?!0\.)\d+\.\d{3}$/;

export function lerNumero(texto: string): number | null {
  const t = texto.trim();
  if (AMBIGUO.test(t)) return null;

  let normalizado: string;
  if (SIMPLES.test(t)) normalizado = t.replace(',', '.');
  else if (COM_MILHAR.test(t)) normalizado = t.replaceAll('.', '').replace(',', '.');
  else return null;

  const valor = Number(normalizado);
  return Number.isFinite(valor) ? valor : null;
}

export function formatar(valor: number, casas: number): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
    signDisplay: 'negative', // evita "-0,00"
  }).format(valor);
}

// Resultado de um passo da memória, igual na tela e no relatório.
export const numeroDoPasso = ({ valor, unidade }: Pick<Passo, 'valor' | 'unidade'>) =>
  formatar(valor, unidade === 'Ω/km' ? 4 : 2);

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
