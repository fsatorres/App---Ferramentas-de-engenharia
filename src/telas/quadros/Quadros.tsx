// A árvore dos quadros, os dados do escolhido, os circuitos dele e o detalhe.
import { useCallback, useId, useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { fatorDaTabela } from '../../modulos/quadros/calculo';
import { desdeOSecundario, type Projeto, type Quadro } from '../../modulos/quadros/projeto';
import type { Rascunhos, ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import {
  cargasPorTerminar, casas, correnteDe, instaladaNoQuadro, nomesDosQuadros, notaADistribuir, quadrosPorNivel, situacaoDoQuadro, subarvore,
  tensaoDaEntrada, tensaoDoBarramento, tensoesAoLado,
} from '../../modulos/quadros/resumo';
import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';
import { Campo, Selecao } from '../Campo';
import { Dialogo } from '../Dialogo';
import type { EstudoAberto } from '../useEstudoAberto';
import { CamposDoAjuste } from './Ajuste';
import { DetalheTrecho } from './AbasSobDemanda';
import { Colar } from './Colar';
import { DadosDoUnifilar } from './DadosDoUnifilar';
import { OQueImpede, Parcelas } from './Demanda';
import { adicionarQuadro, AVISO_DO_MOTIVO, escreverNumero, excluirQuadro, levaOMotivo, mudarQuadro } from './edicao';
import { CampoNumero } from './Entradas';
import { Fases } from './Fases';
import { nomeDoQuadro } from './rotulos';
import { TabelaCircuitos } from './TabelaCircuitos';
import type { Editar } from './useProjeto';

export function ArvoreDeQuadros({ projeto, rascunhos, resultado, escolhido, aoEscolher }: {
  projeto: Projeto; rascunhos: Rascunhos; resultado: ResultadoNaTela; escolhido: string; aoEscolher: (id: string) => void;
}) {
  const nota = notaADistribuir(projeto);
  const nomes = nomesDosQuadros(projeto);
  const tensao = tensoesAoLado(projeto, rascunhos);
  return (
    <>
      <ul className="arvore" aria-label="Quadros">
        {quadrosPorNivel(projeto).map(({ quadro: q, nivel }) => {
          const r = resultado.quadros[q.id];
          const d = r.dimensionado;
          // A queda do quadro é a do barramento: com transformador, a do trecho depois dele.
          const chegada = r.secundario ?? r;
          const depois = r.secundario?.dimensionado;
          const situacao = situacaoDoQuadro(projeto, resultado, q.id);
          return (
            <li key={q.id} style={{ paddingLeft: nivel * 18 }}>
              <button type="button" aria-current={q.id === escolhido || undefined} onClick={() => aoEscolher(q.id)}>
                <strong>{nivel ? '└ ' : ''}{nomes.get(q.id)}{tensao(q.id)}</strong>{' '}
                <span>{r.demanda ? `${formatar(r.demanda.demandaKva, 1)} kVA` : '– kVA'}</span>{' '}
                <span>
                  disjuntor {d ? `${paraCampo(d.in)} A` : '–'}
                  {r.secundario && ` antes do transformador, ${depois ? `${paraCampo(depois.in)} A` : '–'} depois`}
                </span>{' '}
                <span>
                  queda {chegada.dimensionado && chegada.quedaAcumuladaPct
                    ? `${formatar(chegada.quedaAcumuladaPct, 2)}%${desdeOSecundario(projeto, q.transformador ? q.id : q.paiId)}` : '–'}
                </span>{' '}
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

// Parada no alto enquanto a página rola: escolher outro quadro, ou voltar ao de cima, sem procurar a árvore.
export function BarraDoQuadro({ projeto, rascunhos, quadroId, aoAbrir, aoVoltar }: {
  projeto: Projeto; rascunhos: Rascunhos; quadroId: string; aoAbrir: (id: string) => void; aoVoltar: (id: string) => void;
}) {
  const id = useId();
  const paiId = projeto.quadros.find((q) => q.id === quadroId)!.paiId;
  const nomes = nomesDosQuadros(projeto);
  const tensao = tensoesAoLado(projeto, rascunhos);
  return (
    <div className={tensao(quadroId) ? 'barra-do-quadro com-tensao' : 'barra-do-quadro'}>
      <label htmlFor={id}>Quadro</label>
      <select id={id} value={quadroId} onChange={(e) => aoAbrir(e.target.value)}>
        {quadrosPorNivel(projeto).map(({ quadro: q, nivel }) => (
          <option key={q.id} value={q.id}>
            {nivel ? `${'\u00a0\u00a0'.repeat(nivel)}└ ` : ''}{nomes.get(q.id)}{tensao(q.id)}
          </option>
        ))}
      </select>
      {paiId && <button type="button" onClick={() => aoVoltar(paiId)}>Voltar para {nomes.get(paiId)}</button>}
    </div>
  );
}

export function NumerosDoQuadro({ estudo, resultado, quadroId, aoIr }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; quadroId: string; aoIr: (alvoId: string) => void;
}) {
  const { projeto, rascunhos } = estudo;
  const { propria, total } = instaladaNoQuadro(projeto, quadroId, cargasPorTerminar(rascunhos));
  const temAbaixo = projeto.quadros.some((q) => q.paiId === quadroId);
  const abaixo = new Set(subarvore(projeto, quadroId).circuitos);
  const kw = (v: number) => (Number.isFinite(v) ? `${formatar(v, 2)} kW` : '–');
  const r = resultado.quadros[quadroId];
  const { correntePorFase: fase, demanda } = r;
  const calculado = r.ib > 0;
  const trafo = projeto.quadros.find((q) => q.id === quadroId)!.transformador;
  const fasesDe = (x: typeof fase | undefined, tem: boolean) => (x && tem ? `${formatar(x.A, 1)} / ${formatar(x.B, 1)} / ${formatar(x.C, 1)}` : '–');
  // Com transformador, cada corrente vai com o lado e a tensão dele: nunca a do primário ao lado das fases do secundário.
  const antes = `antes do transformador (${tensaoDaEntrada(projeto, quadroId, rascunhos)})`;
  const depois = `depois do transformador (${tensaoDoBarramento(projeto, quadroId, rascunhos)})`;
  const noBarramento = (r.secundario?.ib ?? 0) > 0;
  return (
    <>
    <dl className="numeros">
      <div>
        <dt>Carga instalada</dt>
        <dd>{kw(total)}{temAbaixo && Number.isFinite(total - propria) && `, sendo ${kw(total - propria)} dos quadros abaixo`}</dd>
      </div>
      <div><dt>Demanda do quadro</dt><dd>{demanda ? `${formatar(demanda.demandaKva, 2)} kVA` : '–'}</dd></div>
      {trafo ? (
        <>
          <div><dt>Corrente do alimentador {antes}</dt><dd>{calculado ? `${correnteDe(r)} A` : '–'}</dd></div>
          <div><dt>Fases A / B / C (A) {antes}</dt><dd>{fasesDe(r.correntePorFaseNoPrimario, calculado)}</dd></div>
          <div><dt>Corrente {depois}</dt><dd>{noBarramento ? `${casas(r.secundario!.ib)} A` : '–'}</dd></div>
          <div><dt>Fases A / B / C (A) {depois}</dt><dd>{fasesDe(fase, noBarramento)}</dd></div>
          <div><dt>Desequilíbrio {depois}</dt><dd>{noBarramento ? `${formatar(r.desequilibrioPct, 1)}%` : '–'}</dd></div>
        </>
      ) : (
        <>
          <div><dt>Corrente do alimentador</dt><dd>{calculado ? `${correnteDe(r)} A` : '–'}</dd></div>
          <div><dt>Fases A / B / C (A)</dt><dd>{fasesDe(fase, calculado)}</dd></div>
          <div><dt>Desequilíbrio</dt><dd>{calculado ? `${formatar(r.desequilibrioPct, 1)}%` : '–'}</dd></div>
        </>
      )}
    </dl>
    {!demanda && <OQueImpede estudo={estudo} circuitos={projeto.circuitos.filter((c) => abaixo.has(c.id))} aoIr={aoIr} />}
    </>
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

function DadosDoQuadro({ quadro, estudo, resultado, editar, aoDetalhar, aoAbrir, aoIr }: {
  quadro: Quadro; estudo: EstudoQuadros; resultado: ResultadoNaTela; editar: Editar;
  aoDetalhar: (id: string) => void; aoAbrir: (id: string) => void; aoIr: (alvoId: string) => void;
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
    <fieldset data-titulo-do-quadro="" tabIndex={-1}>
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
      <NumerosDoQuadro estudo={estudo} resultado={resultado} quadroId={id} aoIr={aoIr} />
      <Fases estudo={estudo} resultado={resultado} quadroId={id} editar={editar} />
      <DadosDoUnifilar quadro={quadro} estudo={estudo} resultado={resultado} editar={editar} />
      <div className="botoes">
        <button type="button" onClick={() => aoDetalhar(id)}>Alimentador: cabo, proteção e memória</button>
        <button type="button" onClick={() => {
          const novo = crypto.randomUUID();
          editar(adicionarQuadro(id, novo));
          aoAbrir(novo);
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
          <p>Excluir o quadro {nome}? {vaoJunto(fora.circuitos.length, abaixo)}Não há como desfazer.
            {levaOMotivo(projeto, fora.quadros) && AVISO_DO_MOTIVO}
          </p>
        </Dialogo>
      )}
    </fieldset>
  );
}

export function Quadros({ salvamento, estudo, resultado, catalogo, editar, quadroId, aoEscolher, aoAbrir, detalhado, aoDetalhar, aoIr }: {
  aoAbrir: (id: string) => void; // escolhe o quadro e traz o título dele à vista
  aoIr: (alvoId: string) => void;
  salvamento: EstudoAberto['salvamento'];
  estudo: EstudoQuadros; resultado: ResultadoNaTela; catalogo: Cabo[]; editar: Editar;
  quadroId: string; aoEscolher: (id: string) => void; detalhado: string | null; aoDetalhar: (id: string | null) => void;
}) {
  const { projeto } = estudo;
  const quadro = projeto.quadros.find((q) => q.id === quadroId)!;
  // O que mudou sozinho num circuito (transformador marcado ou fases trocadas), dito até a pessoa dispensar.
  const [acerto, definirAcerto] = useState<{ id: string; texto: string } | null>(null);
  const aoAvisar = useCallback((id: string, texto: string | null) => definirAcerto(texto ? { id, texto } : null), []);
  const aviso = acerto && projeto.circuitos.some((c) => c.id === acerto.id && c.quadroId === quadroId) && (
    <p className="aviso" role="status">
      {acerto.texto}
      <button type="button" onClick={() => definirAcerto(null)}>Entendi</button>
    </p>
  );
  const noDetalhe = acerto?.id === detalhado;
  // Só o detalhe de um trecho à vista aqui: o alimentador, um circuito ou o alimentador de um quadro ligado neste.
  const aqui = detalhado === quadroId || projeto.circuitos.some((c) => c.id === detalhado && c.quadroId === quadroId)
    || projeto.quadros.some((q) => q.id === detalhado && q.paiId === quadroId);
  return (
    <>
      <ArvoreDeQuadros projeto={projeto} rascunhos={estudo.rascunhos} resultado={resultado} escolhido={quadroId} aoEscolher={aoEscolher} />
      <DadosDoQuadro key={quadroId} quadro={quadro} estudo={estudo} resultado={resultado} editar={editar}
        aoDetalhar={aoDetalhar} aoAbrir={aoAbrir} aoIr={aoIr} />
      <h3>Circuitos de {nomeDoQuadro(quadro)}</h3>
      <p className="ajuda">
        Tab segue a linha; Enter vai ao mesmo campo do circuito de baixo. O nome do eletroduto vale para o projeto inteiro.
      </p>
      <TabelaCircuitos key={`tabela ${quadroId}`} estudo={estudo} resultado={resultado} quadroId={quadroId} editar={editar}
        detalhado={detalhado} aoDetalhar={aoDetalhar} aoAbrir={aoAbrir} aoAvisar={aoAvisar} />
      {!(aqui && noDetalhe) && aviso}
      <Colar key={`colar ${quadroId}`} estudo={estudo} quadroId={quadroId} editar={editar} salvamento={salvamento} />
      {aqui && (
        <DetalheTrecho key={detalhado} salvamento={salvamento} alvoId={detalhado!} estudo={estudo} resultado={resultado} catalogo={catalogo} editar={editar}
          aoFechar={() => aoDetalhar(null)} aviso={noDetalhe && aviso} aoAvisar={(texto) => aoAvisar(detalhado!, texto)} />
      )}
    </>
  );
}
