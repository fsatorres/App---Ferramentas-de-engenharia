const RESERVADOS = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

// Parte de um nome de arquivo válida no Windows e no celular; vazia se não sobrar nada.
export function nomeSeguro(texto: string, maximo = 80): string {
  const limpo = [...texto.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-')]
    .filter((c) => !/^\p{Surrogate}$/u.test(c)).slice(0, maximo).join('')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return RESERVADOS.test(limpo) ? `_${limpo}` : limpo;
}

// Remove o que o XML não aceita; um só caractere destes impede o Word de abrir o arquivo.
const ILEGAIS = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
export const semIlegais = (texto: string) => texto.replace(ILEGAIS, '');

// "00", "00 " e "R00" são a mesma revisão: vale esta grafia para comparar, gravar e mostrar.
export const normalizarRevisao = (revisao: string) =>
  revisao.trim().replace(/\s+/g, ' ').replace(/^r ?(?=\d)/i, '');

// Para comparar o que se escreve à mão: "cenario  3" e "Cenário 3" são o mesmo.
export const semCaixa = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ');

// Repetidos ganham “(2)”, “(3)”…, sem diferenciar maiúsculas, como nos nomes de arquivo do Windows.
export function distinguir(nomes: string[]): string[] {
  const usados = new Set<string>();
  return nomes.map((nome) => {
    let novo = nome;
    for (let n = 2; usados.has(novo.toLowerCase()); n++) novo = `${nome} (${n})`;
    usados.add(novo.toLowerCase());
    return novo;
  });
}
