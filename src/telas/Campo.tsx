import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

// `aoConferir` põe o botão que dispensa o aviso.
export type TextoDoAviso = { texto: string; nome: string; aoConferir?: () => void };
type Base = { rotulo: string; unidade?: string; erro?: string; ajuda?: string; aviso?: TextoDoAviso };

// O botão some ao ser usado: o foco vai para o elemento `alvo`, de que o aviso fala.
export function Aviso({ aviso: { texto, nome, aoConferir }, id, alvo }: { aviso: TextoDoAviso; id?: string; alvo: string }) {
  return (
    <div className="aviso" role="status">
      <span id={id}>{texto}</span>
      {aoConferir && (
        <button type="button" aria-label={`Conferi: ${nome}`}
          onClick={() => { aoConferir(); document.getElementById(alvo)?.focus(); }}>
          Conferi
        </button>
      )}
    </div>
  );
}

// Rótulo, unidade ao lado e erro junto ao campo, anunciado pelo leitor de tela.
function Moldura({ rotulo, unidade, erro, ajuda, aviso, id, children }: Base & { id: string; children: ReactNode }) {
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <div className="controle">
        {children}
        {unidade && <span className="unidade" id={`${id}-u`}>{unidade}</span>}
      </div>
      {ajuda && <span className="ajuda" id={`${id}-a`}>{ajuda}</span>}
      <span className="erro" id={`${id}-e`} aria-live="polite">{erro}</span>
      {aviso && <Aviso aviso={aviso} id={`${id}-n`} alvo={id} />}
    </div>
  );
}

const descricao = (id: string, { unidade, erro, ajuda, aviso }: Base) =>
  [erro && `${id}-e`, aviso && `${id}-n`, unidade && `${id}-u`, ajuda && `${id}-a`].filter(Boolean).join(' ') || undefined;

type Entrada = Base & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  valor: string;
  aoMudar: (valor: string) => void;
  numerico?: boolean;
};

export function Campo({ rotulo, unidade, erro, ajuda, aviso, valor, aoMudar, numerico, ...resto }: Entrada) {
  const id = useId();
  const base = { rotulo, unidade, erro, ajuda, aviso };
  return (
    <Moldura {...base} id={id}>
      <input
        id={id} type="text" inputMode={numerico ? 'decimal' : undefined} autoComplete="off"
        value={valor} onChange={(e) => aoMudar(e.target.value)}
        aria-invalid={erro ? true : undefined} aria-describedby={descricao(id, base)} {...resto}
      />
    </Moldura>
  );
}

// Uma opção, [valor, texto], ou um grupo delas.
export type Opcao = [string, string] | { grupo: string; opcoes: [string, string][] };

export const listaDeOpcoes = (opcoes: Opcao[]) => opcoes.map((o) => (Array.isArray(o)
  ? <option key={o[0]} value={o[0]}>{o[1]}</option>
  : <optgroup key={o.grupo} label={o.grupo}>{listaDeOpcoes(o.opcoes)}</optgroup>));

type Lista = Base & {
  valor: string;
  aoMudar: (valor: string) => void;
  opcoes: Opcao[];
  disabled?: boolean;
};

// `nome`: o nome acessível, quando o rótulo visível se repete em várias listas.
export function Selecao({ rotulo, unidade, erro, ajuda, aviso, valor, aoMudar, opcoes, disabled, title, nome }: Lista & { title?: string; nome?: string }) {
  const id = useId();
  const base = { rotulo, unidade, erro, ajuda, aviso };
  return (
    <Moldura {...base} id={id}>
      <select
        id={id} value={valor} disabled={disabled} title={title} aria-label={nome} onChange={(e) => aoMudar(e.target.value)}
        aria-invalid={erro ? true : undefined} aria-describedby={descricao(id, base)}
      >
        {listaDeOpcoes(opcoes)}
      </select>
    </Moldura>
  );
}

// Botão que abre o seletor de arquivo; o rótulo é o que o leitor de tela anuncia.
export function Arquivo({ rotulo, aceita, aoEscolher }: {
  rotulo: string; aceita: string; aoEscolher: (arquivo: File) => void;
}) {
  return (
    <label className="botao arquivo">
      {rotulo}
      <input
        type="file" accept={aceita}
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          e.target.value = ''; // o mesmo arquivo pode ser escolhido de novo
          if (arquivo) aoEscolher(arquivo);
        }}
      />
    </label>
  );
}
