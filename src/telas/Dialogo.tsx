import { useEffect, useId, useRef, type ReactNode } from 'react';

type Acao = { texto: string; aoEscolher: () => void; perigo?: boolean; desativada?: boolean };

export function Dialogo({ titulo, children, acoes, aoCancelar, larga }: {
  titulo: string; children: ReactNode; acoes: Acao[]; aoCancelar: () => void; larga?: boolean;
}) {
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const cancelar = useRef(aoCancelar);
  cancelar.current = aoCancelar;
  // O foco começa no primeiro campo ou, sem campo, em "Cancelar"; não sai do diálogo e depois volta para onde estava.
  // No documento, para valer mesmo depois de um clique fora.
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const botoes = () => [...caixa.current!.querySelectorAll<HTMLElement>('textarea, input, button:not(:disabled)')];
    const teclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelar.current();
      if (e.key !== 'Tab') return;
      e.preventDefault();
      const itens = botoes();
      const i = itens.indexOf(document.activeElement as HTMLElement);
      const proximo = i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + itens.length) % itens.length;
      itens[proximo].focus();
    };
    (caixa.current!.querySelector('textarea') ?? botoes()[0]).focus();
    document.addEventListener('keydown', teclar);
    return () => {
      document.removeEventListener('keydown', teclar);
      antes?.focus();
    };
  }, []);
  return (
    <div className="fundo">
      <div className={larga ? 'dialogo larga' : 'dialogo'} role="dialog" aria-modal="true" aria-labelledby={id} ref={caixa}>
        <h2 id={id}>{titulo}</h2>
        {children}
        <div className="botoes">
          <button type="button" onClick={aoCancelar}>Cancelar</button>
          {acoes.map((a) => (
            <button key={a.texto} type="button" className={a.perigo ? 'perigo' : 'principal'}
              onClick={a.aoEscolher} disabled={a.desativada}>
              {a.texto}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
