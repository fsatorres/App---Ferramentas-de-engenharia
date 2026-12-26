import {
  MathFraction, MathFunction, MathRadical, MathRoundBrackets, MathRun, MathSubScript, MathSuperScript, type MathComponent,
} from 'docx';

// Converte a notação linear dos passos (= + - · / ² parênteses √ cos sen) em equação nativa do Word.
// A barra vira fração; os parênteses que ela torna desnecessários saem.

// Nomes de funções e índices vão em letra reta, como manda a notação.
const reto = (text: string) => new MathRun({ text, style: 'plain' });

// 0: átomo, grupo ou fração; 2: produto; 3: soma. `dentro` é o conteúdo de um grupo entre parênteses.
type No = { c: MathComponent[]; nivel: 0 | 1 | 2 | 3; dentro?: No };

const TOKEN = /\s*(\d+(?:\.\d{3})*(?:,\d+)?|\p{L}+%?|[=+\-·/()√²])/uy;
const NUMERO = /^\d/;
const NOME = /^\p{L}/u;
const FUNCOES = new Set(['cos', 'sen', 'sin', 'tan', 'log', 'ln']);
// Uma letra (com Δ ou não) seguida de minúsculas: o resto é índice (Rref, θref, Lmax, Vc).
const INDICE = /^(Δ?\p{Lu}|Δ?[a-zθ])([a-z]+)(%?)$/u;

function separar(texto: string): string[] {
  const tokens: string[] = [];
  let posicao = 0;
  const fim = texto.trimEnd().length;
  while (posicao < fim) {
    TOKEN.lastIndex = posicao;
    const achado = TOKEN.exec(texto);
    if (!achado) throw new Error('símbolo desconhecido');
    tokens.push(achado[1]);
    posicao = TOKEN.lastIndex;
  }
  return tokens;
}

function analisar(tokens: string[]): MathComponent[] {
  let i = 0;
  const ver = () => tokens[i];
  const ler = () => {
    if (i >= tokens.length) throw new Error('fim inesperado');
    return tokens[i++];
  };

  function fator(): No {
    const base = simples();
    if (ver() !== '²') return base;
    ler();
    return { c: [new MathSuperScript({ children: base.c, superScript: [new MathRun('2')] })], nivel: 0 };
  }

  function simples(): No {
    const t = ler();
    if (t === '(') {
      const dentro = soma();
      if (ler() !== ')') throw new Error('parênteses sem fechar');
      return { c: [new MathRoundBrackets({ children: dentro.c })], nivel: 0, dentro };
    }
    if (t === '√') return { c: [new MathRadical({ children: fator().c })], nivel: 0 };
    if (t === '-') {
      const numero = ler();
      if (!NUMERO.test(numero)) throw new Error('sinal sem número');
      return { c: [new MathRun(`-${numero}`)], nivel: 0 };
    }
    if (NUMERO.test(t)) return { c: [new MathRun(t)], nivel: 0 };
    if (!NOME.test(t)) throw new Error('operador fora de lugar');
    if (FUNCOES.has(t)) return { c: [new MathFunction({ name: [reto(t)], children: fator().c })], nivel: 0 };
    const partes = INDICE.exec(t);
    if (!partes) return { c: [new MathRun(t)], nivel: 0 };
    const [, base, indice, resto] = partes;
    const sub = new MathSubScript({ children: [new MathRun(base)], subScript: [reto(indice)] });
    return { c: resto ? [sub, new MathRun(resto)] : [sub], nivel: 0 };
  }

  function termo(): No {
    let atual = fator();
    while (ver() === '·' || ver() === '/') {
      const operador = ler();
      const outro = fator();
      if (operador === '·') {
        atual = { c: [...atual.c, new MathRun('·'), ...outro.c], nivel: 2 };
      } else {
        const numerador = atual.dentro?.nivel === 3 ? atual.dentro.c : atual.c;
        const denominador = outro.dentro && outro.dentro.nivel > 0 ? outro.dentro.c : outro.c;
        atual = { c: [new MathFraction({ numerator: numerador, denominator: denominador })], nivel: 1 };
      }
    }
    return atual;
  }

  function soma(): No {
    let atual = termo();
    while (ver() === '+' || ver() === '-') {
      const operador = ler();
      atual = { c: [...atual.c, new MathRun(operador), ...termo().c], nivel: 3 };
    }
    return atual;
  }

  const componentes = soma().c;
  while (ver() === '=') componentes.push(new MathRun(ler()), ...soma().c);
  if (i < tokens.length) throw new Error('sobrou texto');
  return componentes;
}

// O que não for entendido sai inteiro, como texto matemático: nada se perde.
export function equacao(texto: string): MathComponent[] {
  try {
    return analisar(separar(texto));
  } catch {
    return [new MathRun(texto)];
  }
}
