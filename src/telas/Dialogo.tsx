import { useEffect, useId, useRef, type ReactNode } from 'react';

type Acao = { texto: string; aoEscolher: () => void; perigo?: boolean };

export function Dialogo({ titulo, children, acoes, aoCancelar }: {
  titulo: string; children: ReactNode; acoes: Acao[]; aoCancelar: () => void;
}) {
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);
  // O foco começa no diálogo, em "Cancelar", e volta para onde estava.
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    caixa.current?.querySelector('button')?.focus();
    return () => antes?.focus();
  }, []);
  return (
    <div className="fundo" onKeyDown={(e) => e.key === 'Escape' && aoCancelar()}>
      <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby={id} ref={caixa}>
        <h2 id={id}>{titulo}</h2>
        {children}
        <div className="botoes">
          <button type="button" onClick={aoCancelar}>Cancelar</button>
          {acoes.map((a) => (
            <button key={a.texto} type="button" className={a.perigo ? 'perigo' : 'principal'} onClick={a.aoEscolher}>
              {a.texto}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
