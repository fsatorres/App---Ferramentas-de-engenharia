// Sem separador de milhar; o ponto ou a vírgula é o decimal.
const SIMPLES = /^-?\d+([.,]\d+)?$/;
// Milhar com ponto, aceito somente quando há vírgula decimal.
const COM_MILHAR = /^-?[1-9]\d{0,2}(\.\d{3})+,\d+$/;
// "1.250" pode ser 1,25 ou 1250.
const AMBIGUO = /^-?\d+\.\d{3}$/;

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
