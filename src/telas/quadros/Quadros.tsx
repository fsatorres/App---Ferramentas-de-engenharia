// A árvore dos quadros, os dados do escolhido, os circuitos dele e o detalhe.
import { useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { fatorDaTabela } from '../../modulos/quadros/calculo';
import { ordemDosQuadros, type Projeto, type Quadro } from '../../modulos/quadros/projeto';
import type { ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { notaADistribuir, situacaoDoQuadro, subarvore } from '../../modulos/quadros/resumo';
import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';
import { Campo, Selecao } from '../Campo';
import { Dialogo } from '../Dialogo';
import { CamposDoAjuste } from './Ajuste';
import { Colar } from './Colar';
import { DadosDoUnifilar } from './DadosDoUnifilar';
import { Parcelas } from './Demanda';
import { DetalheTrecho } from './DetalheTrecho';
import { adicionarQuadro, escreverNumero, excluirQuadro, mudarQuadro } from './edicao';
import { CampoNumero } from './Entradas';
import { Fases } from './Fases';
import { nomeDoQuadro } from './rotulos';
import { TabelaCircuitos } from './TabelaCircuitos';
import type { Editar } from './useProjeto';

export function ArvoreDeQuadros({ projeto, resultado, escolhido, aoEscolher }: {
  projeto: Projeto; resultado: ResultadoNaTela; escolhido: string; aoEscolher: (id: string) => void;
}) {
  const niveis = new Map<string, number>();
  const ordem = ordemDosQuadros(projeto) ?? projeto.quadros;
  for (const q of ordem) niveis.set(q.id, q.paiId === null ? 0 : (niveis.get(q.paiId) ?? 0) + 1);
  const nota = notaADistribuir(projeto);
  return (
    <>
      <ul className="arvore" aria-label="Quadros">
        {ordem.map((q) => {
          const r = resultado.quadros[q.id];
          const d = r.dimensionado;
          const situacao = situacaoDoQuadro(projeto, resultado, q.id);
          return (
            <li key={q.id} style={{ paddingLeft: niveis.get(q.id)! * 18 }}>
              <button type="button" aria-current={q.id === escolhido || undefined} onClick={() => aoEscolher(q.id)}>
                <strong>{niveis.get(q.id) ? '└ ' : ''}{nomeDoQuadro(q)}</strong>{' '}
                <span>{r.demanda ? `${formatar(r.demanda.demandaKva, 1)} kVA` : '– kVA'}</span>{' '}
                <span>disjuntor {d ? `${paraCampo(d.in)} A` : '–'}</span>{' '}
                <span>queda {d && r.quedaAcumuladaPct ? `${formatar(r.quedaAcumuladaPct, 2)}%` : '–'}</span>{' '}
                <span className={`situacao-trecho ${situacao.classe}`}>{situacao.texto}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {nota && <p className="aviso">{nota}</p>}
    </>
  );
}

export function NumerosDoQuadro({ resultado, quadroId }: { resultado: ResultadoNaTela; quadroId: string }) {
  const r = resultado.quadros[quadroId];
  const { correntePorFase: fase, demanda } = r;
  const calculado = r.ib > 0;
  return (
    <dl className="numeros">
      <div><dt>Demanda do quadro</dt><dd>{demanda ? `${formatar(demanda.demandaKva, 2)} kVA` : '–'}</dd></div>
      <div><dt>Corrente do alimentador</dt><dd>{calculado ? `${formatar(r.ib, 2)} A` : '–'}</dd></div>
      <div><dt>Fases A / B / C (A)</dt><dd>{calculado ? `${formatar(fase.A, 1)} / ${formatar(fase.B, 1)} / ${formatar(fase.C, 1)}` : '–'}</dd></div>
      <div><dt>Desequilíbrio</dt><dd>{calculado ? `${formatar(r.desequilibrioPct, 1)}%` : '–'}</dd></div>
    </dl>
  );
}

// Só o que existe entra na frase.
function vaoJunto(circuitos: number, quadros: number): string {
  const plural = (n: number, um: string, varios: string) => (n ? `${n} ${n === 1 ? um : varios}` : '');
  const partes = [
    plural(circuitos, 'circuito', 'circuitos'), plural(quadros, 'quadro abaixo dele', 'quadros abaixo dele'),
  ].filter(Boolean);
  return partes.length ? `${circuitos + quadros === 1 ? 'Vai' : 'Vão'} junto ${partes.join(' e ')}. ` : '';
}

// Os fatores por parcela, só do alimentador deste quadro. Abertos quando há algum alterado.
export function FatoresDoQuadro({ quadro, estudo, resultado, editar }: {
  quadro: Quadro; estudo: EstudoQuadros; resultado: ResultadoNaTela; editar?: Editar;
}) {
  const [aberto, abrir] = useState(Boolean(quadro.ajustes) && !quadro.ajuste);
  return (
    <details open={aberto} onToggle={(e) => abrir(e.currentTarget.open)}>
      <summary>Fatores de demanda por parcela</summary>
      {quadro.ajuste && (
        <p className="ajuda">
          O fator do alimentador, {paraCampo(quadro.ajuste.fator)}, substitui os das parcelas.
          {Object.values(quadro.ajustes ?? {}).some(Boolean) && ' Os alterados aqui ficam guardados e voltam a valer sem ele.'}
        </p>
      )}
      <Parcelas estudo={estudo} resultado={resultado} quadro={quadro} editar={quadro.ajuste ? undefined : editar} />
    </details>
  );
}

function DadosDoQuadro({ quadro, estudo, resultado, editar, aoDetalhar, aoEscolher }: {
  quadro: Quadro; estudo: EstudoQuadros; resultado: ResultadoNaTela; editar: Editar;
  aoDetalhar: (id: string) => void; aoEscolher: (id: string) => void;
}) {
  const { projeto } = estudo;
  const { id } = quadro;
  const [excluindo, definirExcluindo] = useState(false);
  const fora = subarvore(projeto, id);
  const abaixo = fora.quadros.length - 1;
  const { demanda } = resultado.guardado.quadros[id];
  // O fator das tabelas sai das cargas de baixo: com uma por terminar, o gravado não vale.
  const porTerminar = projeto.circuitos.some((c) => fora.circuitos.includes(c.id)
    && c.cargas.some((x) => !x.reserva && Object.keys(estudo.rascunhos[x.id] ?? {}).length > 0));
  const nome = nomeDoQuadro(quadro);

  return (
    <fieldset>
      <legend>Quadro {nome}</legend>
      <div className="grade larga">
        <Campo rotulo="Nome do quadro" valor={quadro.nome} aoMudar={(n) => editar(mudarQuadro(id, { nome: n }))} />
        <Campo rotulo="Local" valor={quadro.local} aoMudar={(local) => editar(mudarQuadro(id, { local }))} />
        <Selecao rotulo="Ligado a" valor={quadro.paiId ?? ''} aoMudar={(pai) => editar(mudarQuadro(id, { paiId: pai || null }))}
          opcoes={[['', 'Origem da instalação'], ...projeto.quadros.filter((q) => !fora.quadros.includes(q.id))
            .map((q): [string, string] => [q.id, nomeDoQuadro(q)])]} />
        <CampoNumero rotulo="Reserva para crescimento" unidade="%" valor={quadro.reservaPct}
          rascunho={estudo.rascunhos[id]?.reservaPct}
          aoEscrever={(t) => editar(escreverNumero(id, 'reservaPct', t, (p, v) => ({
            ...p, quadros: p.quadros.map((q) => (q.id === id ? { ...q, reservaPct: v! } : q)),
          })))} />
      </div>
      {(demanda || quadro.ajuste) && (
        <CamposDoAjuste key={id} alvo={{ quadroId: id }} estudo={estudo} editar={editar}
          daTabela={demanda && !porTerminar ? fatorDaTabela(demanda) : null} nome={nome} />
      )}
      <FatoresDoQuadro quadro={quadro} estudo={estudo} resultado={resultado} editar={editar} />
      <NumerosDoQuadro resultado={resultado} quadroId={id} />
      <Fases estudo={estudo} resultado={resultado} quadroId={id} editar={editar} />
      <DadosDoUnifilar quadro={quadro} estudo={estudo} resultado={resultado} editar={editar} />
      <div className="botoes">
        <button type="button" onClick={() => aoDetalhar(id)}>Alimentador: cabo, proteção e memória</button>
        <button type="button" onClick={() => {
          const novo = crypto.randomUUID();
          editar(adicionarQuadro(id, novo));
          aoEscolher(novo);
        }}>Adicionar quadro abaixo</button>
        <button type="button" disabled={fora.quadros.length === projeto.quadros.length} onClick={() => definirExcluindo(true)}>
          Excluir quadro
        </button>
      </div>
      {excluindo && (
        <Dialogo titulo="Excluir quadro" aoCancelar={() => definirExcluindo(false)}
          acoes={[{
            texto: 'Excluir', perigo: true,
            aoEscolher: () => {
              definirExcluindo(false);
              editar(excluirQuadro(id));
            },
          }]}>
          <p>Excluir o quadro {nome}? {vaoJunto(fora.circuitos.length, abaixo)}Não há como desfazer.</p>
        </Dialogo>
      )}
    </fieldset>
  );
}

export function Quadros({ estudo, resultado, catalogo, editar, quadroId, aoEscolher, detalhado, aoDetalhar }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; catalogo: Cabo[]; editar: Editar;
  quadroId: string; aoEscolher: (id: string) => void; detalhado: string | null; aoDetalhar: (id: string | null) => void;
}) {
  const { projeto } = estudo;
  const quadro = projeto.quadros.find((q) => q.id === quadroId)!;
  // Só o detalhe de um trecho deste quadro.
  const aqui = detalhado === quadroId || projeto.circuitos.some((c) => c.id === detalhado && c.quadroId === quadroId);
  return (
    <>
      <ArvoreDeQuadros projeto={projeto} resultado={resultado} escolhido={quadroId} aoEscolher={aoEscolher} />
      <DadosDoQuadro key={quadroId} quadro={quadro} estudo={estudo} resultado={resultado} editar={editar}
        aoDetalhar={aoDetalhar} aoEscolher={aoEscolher} />
      <h3>Circuitos de {nomeDoQuadro(quadro)}</h3>
      <p className="ajuda">
        Tab segue a linha; Enter vai ao mesmo campo do circuito de baixo. O nome do eletroduto vale para o projeto inteiro.
      </p>
      <TabelaCircuitos key={`tabela ${quadroId}`} estudo={estudo} resultado={resultado} quadroId={quadroId} editar={editar}
        detalhado={detalhado} aoDetalhar={aoDetalhar} />
      <Colar key={`colar ${quadroId}`} estudo={estudo} quadroId={quadroId} editar={editar} />
      {aqui && (
        <DetalheTrecho key={detalhado} alvoId={detalhado!} estudo={estudo} resultado={resultado} catalogo={catalogo} editar={editar}
          aoFechar={() => aoDetalhar(null)} />
      )}
    </>
  );
}
