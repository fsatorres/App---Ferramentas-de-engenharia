import { lerNumero, paraCampo } from '../nucleo/numeros';
import type { Cabo } from '../nucleo/tipos';

export type ErroCsv = { linha: number; mensagem: string };
export type ResultadoCsv = { ok: true; cabos: Cabo[] } | { ok: false; erros: ErroCsv[] };

const COLUNAS = [
  'nome', 'origem', 'material', 'isolacao', 'arranjo',
  'secao_mm2', 'r_ohm_km', 'temp_ref_c', 'x_ohm_km', 'fonte',
] as const;
type Coluna = (typeof COLUNAS)[number];

const MATERIAIS: Record<string, Cabo['material']> = { cobre: 'cobre', aluminio: 'aluminio', 'alumínio': 'aluminio' };

// Identifica o mesmo cabo entre importações.
export function chaveCabo(c: Cabo): string {
  const textos = [c.origem, c.material, c.isolacao, c.arranjo].map((t) => t.trim().toLowerCase());
  return JSON.stringify([...textos, c.secao]);
}

type Registro = { linha: number; campos: string[]; erro?: string };

function separar(texto: string): Registro[] {
  // Um campo (entre aspas ou não) seguido do que o encerra: ";", fim de linha ou fim do texto.
  const campo = /("[^"]*(?:""[^"]*)*"(?!"))?([^;\r\n]*(?:\r(?!\n)[^;\r\n]*)*)(;|\r?\n|$)/y;
  const registros: Registro[] = [];
  let atual: Registro = { linha: 1, campos: [] };
  let linha = 1;

  for (;;) {
    const inicio = campo.lastIndex;
    const [tudo, aspas, resto, fim] = campo.exec(texto)!;
    if (aspas === undefined) {
      if (texto[inicio] === '"') atual.erro = 'aspas não fechadas';
      atual.campos.push(resto);
    } else {
      if (resto !== '') atual.erro = 'há texto depois do fechamento das aspas';
      atual.campos.push(aspas.slice(1, -1).replaceAll('""', '"') + resto);
    }
    linha += tudo.split('\n').length - 1;

    if (fim === ';') continue;
    if (atual.erro || atual.campos.some((c) => c.trim() !== '')) registros.push(atual);
    if (fim === '') return registros;
    atual = { linha, campos: [] };
  }
}

function mensagemNumero(coluna: Coluna, texto: string): string {
  if (texto === '') return `coluna ${coluna}: preenchimento obrigatório`;
  if (/^-?\d+\.\d{3}$/.test(texto)) {
    const inteiro = paraCampo(Number(texto.replace('.', '')));
    return `coluna ${coluna}: "${texto}" é ambíguo; escreva ${inteiro} ou ${paraCampo(Number(texto))}`;
  }
  return `coluna ${coluna}: "${texto}" não é um número válido`;
}

function lerLinha(valor: (coluna: Coluna) => string, recusar: (mensagem: string) => void): Cabo {
  const textoDe = (coluna: Coluna) => {
    const t = valor(coluna);
    if (t === '') recusar(`coluna ${coluna}: preenchimento obrigatório`);
    return t;
  };
  const numeroDe = (coluna: Coluna, aceita: (n: number) => boolean, exigencia: string) => {
    const t = valor(coluna);
    const n = lerNumero(t);
    if (n === null) recusar(mensagemNumero(coluna, t));
    else if (!aceita(n)) recusar(`coluna ${coluna}: "${t}" deve ser ${exigencia}`);
    return n ?? 0;
  };
  const materialDe = () => {
    const t = textoDe('material');
    const material = MATERIAIS[t.toLowerCase()];
    if (t !== '' && !material) recusar(`coluna material: "${t}" não é cobre nem alumínio`);
    return material;
  };

  // A ordem das propriedades é a das colunas, e portanto a das mensagens.
  return {
    id: crypto.randomUUID(),
    nome: textoDe('nome'),
    origem: textoDe('origem'),
    material: materialDe(),
    isolacao: textoDe('isolacao'),
    arranjo: textoDe('arranjo'),
    secao: numeroDe('secao_mm2', (n) => n > 0, 'maior que zero'),
    r: numeroDe('r_ohm_km', (n) => n > 0, 'maior que zero'),
    tempRef: numeroDe('temp_ref_c', () => true, ''),
    x: numeroDe('x_ohm_km', (n) => n >= 0, 'zero ou maior'),
    fonte: textoDe('fonte'),
  };
}

const falha = (linha: number, mensagem: string): ResultadoCsv => ({ ok: false, erros: [{ linha, mensagem }] });

// O Excel em português grava o CSV comum em Windows-1252; o "CSV UTF-8" é a outra opção.
export function decodificarCsv(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const corrompido = (r: Registro) => r.campos.some((c) => c.includes('\uFFFD'));
const AVISO_CORROMPIDO = 'há caracteres corrompidos; salve o arquivo como "CSV UTF-8" e importe de novo';

export function lerCsv(texto: string): ResultadoCsv {
  const [cabecalho, ...linhas] = separar(texto.replace(/^\uFEFF/, ''));
  if (!cabecalho) return falha(1, 'arquivo vazio');
  if (corrompido(cabecalho)) return falha(cabecalho.linha, AVISO_CORROMPIDO);
  if (cabecalho.erro) return falha(cabecalho.linha, cabecalho.erro);

  const nomes = cabecalho.campos.map((n) => n.trim().toLowerCase());
  const errosCabecalho = COLUNAS.flatMap((coluna) => {
    const vezes = nomes.filter((n) => n === coluna).length;
    if (vezes === 1) return [];
    const mensagem = vezes
      ? `coluna repetida no cabeçalho: ${coluna}`
      : `coluna obrigatória ausente: ${coluna} (o separador é ";")`;
    return [{ linha: cabecalho.linha, mensagem }];
  });
  if (errosCabecalho.length) return { ok: false, erros: errosCabecalho };
  if (!linhas.length) return falha(cabecalho.linha, 'o arquivo só tem o cabeçalho, sem nenhum cabo');

  const cabos: Cabo[] = [];
  const erros: ErroCsv[] = [];
  const vistos = new Map<string, number>();
  for (const registro of linhas) {
    const { linha, campos, erro } = registro;
    const antes = erros.length;
    const recusar = (mensagem: string) => erros.push({ linha, mensagem });
    if (corrompido(registro)) {
      recusar(AVISO_CORROMPIDO);
      continue;
    }
    if (erro) {
      recusar(erro);
      continue;
    }
    if (campos.slice(nomes.length).some((c) => c.trim() !== '')) {
      recusar('há mais valores que colunas no cabeçalho');
      continue;
    }

    const cabo = lerLinha((coluna) => {
      const t = (campos[nomes.indexOf(coluna)] ?? '').trim();
      return t.replace(/^'(?='*[=+\-@])/, ''); // desfaz a proteção de gerarCsv
    }, recusar);
    if (erros.length > antes) continue;

    const chave = chaveCabo(cabo);
    const primeira = vistos.get(chave);
    if (primeira !== undefined) {
      recusar(`linhas ${primeira} e ${linha} descrevem o mesmo cabo (origem, material, isolação, arranjo e seção)`);
    } else {
      vistos.set(chave, linha);
      cabos.push(cabo);
    }
  }
  return erros.length ? { ok: false, erros } : { ok: true, cabos };
}

function escrever(texto: string): string {
  // O apóstrofo impede que a planilha execute o texto como fórmula.
  const seguro = /^'*[=+\-@]/.test(texto) ? `'${texto}` : texto;
  return /[;"\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

export function gerarCsv(cabos: Cabo[]): string {
  const linhas = cabos.map((c) =>
    [
      escrever(c.nome), escrever(c.origem), c.material, escrever(c.isolacao), escrever(c.arranjo),
      paraCampo(c.secao), paraCampo(c.r), paraCampo(c.tempRef), paraCampo(c.x), escrever(c.fonte),
    ].join(';'),
  );
  return `\uFEFF${[COLUNAS.join(';'), ...linhas].join('\r\n')}\r\n`;
}
