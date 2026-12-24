const RESERVADOS = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

// Parte de um nome de arquivo válida no Windows e no celular; vazia se não sobrar nada.
export function nomeSeguro(texto: string, maximo = 80): string {
  const limpo = [...texto.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-')]
    .filter((c) => !/^\p{Surrogate}$/u.test(c)).slice(0, maximo).join('')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  return RESERVADOS.test(limpo) ? `_${limpo}` : limpo;
}
