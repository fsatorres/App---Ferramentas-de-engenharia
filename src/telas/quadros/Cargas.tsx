// A tabela das cargas: no detalhe do circuito e na lista a distribuir. Tab segue a linha; Enter, a coluna.
import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { TABELA_12, TABELA_13 } from '../../modulos/quadros/ndu';
import type { Rascunhos } from '../../modulos/quadros/rascunhos';
import { TIPOS_DE_CARGA } from './rotulos';
import { DICAS_DE_CARGA, pedeRendimento, type Carga, type TipoCarga } from '../../modulos/quadros/tiposDeCarga';
import { adicionarCarga, excluirCarga, escreverNaCarga, mudarCarga, novaCarga } from './edicao';
import { CelulaNumero, mensagemDoRascunho, teclar } from './Entradas';
import type { Editar } from './useProjeto';

export const tabelaDoMotor = (tipo: TipoCarga) => (tipo === 'motor-mono' ? TABELA_12 : tipo === 'motor-tri' ? TABELA_13 : null);
export const opcoesDeTipo = Object.entries(TIPOS_DE_CARGA) as [TipoCarga, string][];
// '1/2', '1.1/2' → cv como se escreve em português.
const cvEscrito = (cv: string) => cv.replace('.', ' ');

const AJUDA_DO_RENDIMENTO = 'De 0 a 1, da placa do motor: a potência informada é a do eixo.';
const erroDoRendimento = ({ rendimento, reserva }: Carga) => (reserva || (rendimento != null && rendimento > 0 && rendimento <= 1) ? undefined
  : 'Informe o rendimento, ou 1 se a potência já for a elétrica absorvida.');
const NOMES_DOS_CAMPOS = { quantidade: 'quantidade', potencia: 'potência', fp: 'FP', rendimento: 'rendimento' };

type Numerico = 'quantidade' | 'potencia' | 'fp' | 'rendimento';
const COLUNAS = ['Descrição', 'Tipo', 'Qtd', 'Potência', 'Unidade', 'FP', 'Rendimento', 'Reserva'];

// O que há a corrigir nos campos à vista da linha.
function errosDaCarga(carga: Carga, rascunhos: Record<string, string> = {}): [Numerico, string][] {
  const daTabela = tabelaDoMotor(carga.tipo) !== null && carga.cv !== undefined;
  const campos: Numerico[] = daTabela ? ['quantidade']
    : ['quantidade', 'potencia', 'fp', ...(pedeRendimento(carga) ? ['rendimento' as const] : [])];
  return campos.flatMap((campo): [Numerico, string][] => {
    const erro = mensagemDoRascunho(rascunhos[campo]) ?? (campo === 'rendimento' ? erroDoRendimento(carga) : undefined);
    return erro ? [[campo, erro]] : [];
  });
}

const idDoErro = (carga: Carga, campo: Numerico) => `erro-${campo}-${carga.id}`;

const LinhaDaCarga = memo(function LinhaDaCarga({ carga, rascunhos, rotulo, editar, aoExcluir, nova, destino, children }: {
  carga: Carga; rascunhos: Record<string, string> | undefined; rotulo: string; editar: Editar; nova: boolean; aoExcluir: (id: string) => void;
  destino?: boolean; // a carga a distribuir é alvo de "ir até ela"
  children?: ReactNode;
}) {
  const { id } = carga;
  const tabela = tabelaDoMotor(carga.tipo);
  const daTabela = tabela !== null && carga.cv !== undefined;
  const erros = new Map(errosDaCarga(carga, rascunhos));
  const quem = rotulo.toLowerCase();
  const dele = (nome: string, coluna = nome) => ({ 'aria-label': `${nome}, ${quem}`, 'data-col': coluna });
  const numero = (campo: Numerico, nome: string, coluna = nome) => (
    <CelulaNumero {...dele(nome, coluna)} valor={carga[campo] ?? null} zeroVazio={campo === 'potencia'} rascunho={rascunhos?.[campo]}
      aoEscrever={(t) => editar(escreverNaCarga(id, campo, t))} aria-invalid={erros.has(campo) || undefined}
      aria-describedby={erros.has(campo) ? idDoErro(carga, campo) : undefined} title={erros.get(campo)} />
  );
  return (
    <tr data-carga={id} {...(destino && { id: `a-distribuir-${id}`, 'data-alvo': id, tabIndex: -1 })}>
      <td className="descricao">
        <input type="text" autoComplete="off" autoFocus={nova} {...dele('Descrição')} value={carga.descricao}
          onChange={(e) => editar(mudarCarga(id, { descricao: e.target.value }))} />
      </td>
      <td className="tipo">
        <select {...dele('Tipo')} value={carga.tipo} title={DICAS_DE_CARGA[carga.tipo]}
          onChange={(e) => editar(mudarCarga(id, { tipo: e.target.value as TipoCarga }))}>
          {opcoesDeTipo.map(([v, texto]) => <option key={v} value={v}>{texto}</option>)}
        </select>
      </td>
      <td className="curta">{numero('quantidade', 'Qtd')}</td>
      <td className="potencia">
        <span className="controle">
          {tabela && (
            <select {...dele('Potência do motor', daTabela ? 'Potência' : 'Motor')} value={carga.cv ?? ''}
              onChange={(e) => editar(mudarCarga(id, { cv: e.target.value || undefined }))}>
              <option value="">Fora da tabela: informar</option>
              {/* Do menor para o maior: as chaves inteiras sairiam antes das frações. */}
              {Object.entries(tabela).sort(([, a], [, b]) => a.kva - b.kva)
                .map(([cv]) => <option key={cv} value={cv}>{cvEscrito(cv)} cv</option>)}
            </select>
          )}
          {!daTabela && numero('potencia', 'Potência')}
        </span>
      </td>
      <td className="unidade-da-carga">
        {daTabela ? '–' : (
          <select {...dele('Unidade')} value={carga.unidade}
            onChange={(e) => editar(mudarCarga(id, { unidade: e.target.value as Carga['unidade'] }))}>
            <option value="W">W</option>
            <option value="VA">VA</option>
          </select>
        )}
      </td>
      <td className="curta">{daTabela ? '–' : numero('fp', 'FP')}</td>
      <td className="curta">{pedeRendimento(carga) ? numero('rendimento', 'Rendimento') : '–'}</td>
      <td className="reserva">
        <input type="checkbox" {...dele('Reserva')} title="Aparelho reserva (não entra na demanda)" checked={carga.reserva}
          onChange={(e) => editar(mudarCarga(id, { reserva: e.target.checked }))} />
      </td>
      {children}
      <td>
        <button type="button" className="excluir" aria-label={`Excluir ${quem}`} title={`Excluir ${quem}`}
          onClick={() => aoExcluir(id)}>×</button>
      </td>
    </tr>
  );
});

// A tabela das cargas de um circuito (alvo) ou das ainda a distribuir (alvo null).
export function TabelaDeCargas({ nome, alvo, cargas, rascunhos, editar, adicionar, mover }: {
  nome: string; alvo: string | null; cargas: Carga[]; rascunhos: Rascunhos; editar: Editar; adicionar: string;
  mover?: (carga: Carga, numero: number) => ReactNode;
}) {
  const [nova, definirNova] = useState<string>();
  // Excluída a linha, o foco não pode cair no começo da página: vai à vizinha ou, sem nenhuma, a "Adicionar".
  const tabela = useRef<HTMLTableSectionElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const [vizinha, definirVizinha] = useState<{ id?: string }>();
  useEffect(() => {
    if (!vizinha) return;
    const excluir = vizinha.id && tabela.current?.querySelector<HTMLElement>(`[data-carga="${CSS.escape(vizinha.id)}"] .excluir`);
    (excluir || botao.current)?.focus();
  }, [vizinha]);
  // As linhas são memorizadas: a função não muda, e lê a lista de agora.
  const lista = useRef(cargas);
  lista.current = cargas;
  const aoExcluir = useCallback((id: string) => {
    const i = lista.current.findIndex((c) => c.id === id);
    definirVizinha({ id: (lista.current[i + 1] ?? lista.current[i - 1])?.id });
    editar(excluirCarga(id));
  }, [editar]);
  const rotulo = (i: number) => `${alvo === null ? 'Carga a distribuir' : 'Carga'} ${i + 1}`;
  const erros = cargas.flatMap((c, i) => errosDaCarga(c, rascunhos[c.id]).map(([campo, erro]) => (
    <li key={idDoErro(c, campo)} id={idDoErro(c, campo)}>{`${rotulo(i)}, ${NOMES_DOS_CAMPOS[campo]}: ${erro}`}</li>
  )));
  const dicas = [...new Set([
    ...cargas.flatMap((c) => DICAS_DE_CARGA[c.tipo] ?? []),
    ...(cargas.some(pedeRendimento) ? [`Rendimento: ${AJUDA_DO_RENDIMENTO}`] : []),
    ...(cargas.length ? ['Reserva: aparelho reserva, não entra na demanda.'] : []),
  ])];
  return (
    <>
      {cargas.length > 0 && (
        <div className="rolagem cargas">
          <table aria-label={nome}>
            <thead>
              <tr>
                {COLUNAS.map((c) => <th key={c} scope="col">{c}</th>)}
                {mover && <th scope="col">Circuito</th>}
                <th scope="col">Excluir</th>
              </tr>
            </thead>
            <tbody ref={tabela} onKeyDown={teclar}>
              {cargas.map((c, i) => (
                <LinhaDaCarga key={c.id} carga={c} rascunhos={rascunhos[c.id]} rotulo={rotulo(i)} editar={editar} aoExcluir={aoExcluir}
                  nova={nova === c.id} destino={alvo === null}>
                  {mover && <td className="mover">{mover(c, i + 1)}</td>}
                </LinhaDaCarga>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {erros.length > 0 && <ul className="erro erros-das-cargas">{erros}</ul>}
      {dicas.map((d) => <p className="ajuda" key={d}>{d}</p>)}
      <button type="button" ref={botao} className="ao-inicio" onClick={() => {
        const carga = novaCarga();
        definirNova(carga.id);
        editar(adicionarCarga(alvo, carga));
      }}>{adicionar}</button>
    </>
  );
}
