// Campos numéricos do projeto. Enquanto há foco, vale o que se digita (“1,50” não vira “1,5” no meio); o texto que
// não é um número fica guardado nos rascunhos do estudo e volta a aparecer depois.
import { useState, type InputHTMLAttributes, type KeyboardEvent } from 'react';
import { paraCampo } from '../../nucleo/numeros';
import { Campo } from '../Campo';

export const mensagemDoRascunho = (texto: string | undefined) => {
  if (texto === undefined) return undefined;
  return texto.trim() ? `“${texto}” não é um número claro. Use vírgula nas casas decimais.` : 'Informe o valor.';
};

// Nas tabelas: Enter vai ao mesmo campo da próxima linha que o tem; Shift+Enter, da anterior.
export function teclar(e: KeyboardEvent<HTMLTableSectionElement>) {
  const alvo = e.target as HTMLElement;
  const coluna = alvo.dataset.col;
  if (e.key !== 'Enter' || !coluna) return;
  e.preventDefault();
  const vizinha = (linha: Element | null) => linha && (e.shiftKey ? linha.previousElementSibling : linha.nextElementSibling);
  let proximo: HTMLElement | null = null;
  for (let linha = vizinha(alvo.closest('tr')); linha && !proximo; linha = vizinha(linha)) {
    proximo = linha.querySelector<HTMLElement>(`[data-col="${coluna}"]`);
  }
  proximo?.focus();
  if (proximo instanceof HTMLInputElement) proximo.select();
}

type Numero = {
  valor: number | null;
  rascunho: string | undefined;
  aoEscrever: (texto: string) => void;
  zeroVazio?: boolean; // a potência de uma carga nova, ainda por informar
};

export function useTexto({ valor, rascunho, aoEscrever, zeroVazio }: Numero) {
  const [digitado, definir] = useState<string>();
  const guardado = valor === null || !Number.isFinite(valor) || (zeroVazio && valor === 0) ? '' : paraCampo(valor);
  return {
    valor: digitado ?? rascunho ?? guardado,
    aoMudar: (texto: string) => {
      definir(texto);
      aoEscrever(texto);
    },
    onBlur: () => definir(undefined),
  };
}

export function CampoNumero({ rotulo, unidade, ajuda, erro, ...numero }: Numero & {
  rotulo: string; unidade?: string; ajuda?: string; erro?: string;
}) {
  return (
    <Campo rotulo={rotulo} unidade={unidade} ajuda={ajuda} numerico erro={mensagemDoRascunho(numero.rascunho) ?? erro}
      {...useTexto(numero)} />
  );
}

// Na tabela o rótulo é só para o leitor de tela, e a mensagem vai na dica.
export function CelulaNumero({ valor, rascunho, aoEscrever, zeroVazio, ...resto }:
  Numero & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  const texto = useTexto({ valor, rascunho, aoEscrever, zeroVazio });
  return (
    <input type="text" inputMode="decimal" autoComplete="off" {...resto} value={texto.valor}
      onChange={(e) => texto.aoMudar(e.target.value)} onBlur={texto.onBlur}
      aria-invalid={resto['aria-invalid'] ?? (rascunho !== undefined || undefined)} title={mensagemDoRascunho(rascunho) ?? resto.title} />
  );
}

export function Marca({ rotulo, marcada, aoMudar, ajuda }: {
  rotulo: string; marcada: boolean; aoMudar: (marcada: boolean) => void; ajuda?: string;
}) {
  return (
    <div className="marca">
      <label>
        <input type="checkbox" checked={marcada} onChange={(e) => aoMudar(e.target.checked)} />
        <span>{rotulo}</span>
      </label>
      {ajuda && <span className="ajuda">{ajuda}</span>}
    </div>
  );
}
