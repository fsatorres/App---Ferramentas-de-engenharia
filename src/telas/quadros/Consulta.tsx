// No celular o projeto é só para consulta: demanda, quadros, circuitos e pendências.
import type { EstudoQuadros } from '../../estudos/tipos';
import type { ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import {
  cargasPorTerminar, correnteDe, linhasDosQuadrosAbaixo, potenciaDoCircuito, situacaoDoCircuito, viaDoTrafo,
} from '../../modulos/quadros/resumo';
import { alvoDoGeral, alvoDoSecundario, desdeOSecundario } from '../../modulos/quadros/projeto';
import { formatar, paraCampo } from '../../nucleo/numeros';
import type { EstudoAberto } from '../useEstudoAberto';
import { DadosDoTransformador } from './AbasSobDemanda';
import { nomeDoPrincipal, textoDoCurto, verificacoesDe } from '../../modulos/quadros/curto';
import { ResumoDoCurto } from './CurtoDaLinha';
import { DemandaPorQuadro, Parcelas, RelacaoDeCarga, ResumoDaDemanda } from './Demanda';
import { ArvoreDeQuadros, FatoresDoQuadro, NumerosDoQuadro } from './Quadros';
import { nomeDoCircuito, nomeDoQuadro, textoDasFases } from './rotulos';

export function ConsultaDaDemanda({ estudo, resultado, aoIr, aoAbrir }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; aoIr: (alvoId: string) => void; aoAbrir: (quadroId: string) => void;
}) {
  return (
    <>
      <h3>Demanda da instalação, com todos os quadros</h3>
      <ResumoDaDemanda estudo={estudo} resultado={resultado} aoIr={aoIr} consulta />
      <DemandaPorQuadro estudo={estudo} resultado={resultado} aoAbrir={aoAbrir} />
      <Parcelas estudo={estudo} resultado={resultado} />
      <h3>Relação de carga</h3>
      <RelacaoDeCarga estudo={estudo} resultado={resultado} />
    </>
  );
}

// A Ik no barramento e as verificações do que chega ao quadro.
function CurtoDoQuadro({ estudo, resultado, quadroId }: { estudo: EstudoQuadros; resultado: ResultadoNaTela; quadroId: string }) {
  const quadro = estudo.projeto.quadros.find((q) => q.id === quadroId)!;
  const r = resultado.quadros[quadroId];
  const ik = resultado.curto!.quadros[quadroId];
  const linhas = ([
    [nomeDoPrincipal(quadro) ?? 'Alimentador', quadroId, r.curto], ['Depois do transformador', alvoDoSecundario(quadroId), r.secundario?.curto],
    ['Disjuntor geral', alvoDoGeral(quadroId), r.curtoDoGeral],
  ] as const).flatMap(([titulo, alvo, linha]) => (linha ? [{ titulo, alvo, linha }] : []));
  return (
    <section className="curto-do-trecho" aria-label="Curto-circuito no quadro">
      <h3>Curto-circuito no quadro</h3>
      <p>Curto no quadro: <strong>{textoDoCurto(ik?.maxima ?? null)}</strong>{ik?.tipo && ` (${ik.tipo})`}</p>
      {linhas.map(({ titulo, alvo, linha }) => (
        <div key={titulo} className="cartao">
          <strong>{titulo}</strong>
          <ResumoDoCurto linha={linha} consulta={{ alvo, estudo }} />
        </div>
      ))}
    </section>
  );
}

export function ConsultaDosQuadros({ salvamento, estudo, resultado, quadroId, aoEscolher, aoAbrir, aoIr }: {
  salvamento: EstudoAberto['salvamento'];
  estudo: EstudoQuadros; resultado: ResultadoNaTela; quadroId: string; aoEscolher: (id: string) => void;
  aoAbrir: (id: string) => void; aoIr: (alvoId: string) => void;
}) {
  const { projeto } = estudo;
  const quadro = projeto.quadros.find((q) => q.id === quadroId)!;
  const circuitos = projeto.circuitos.filter((c) => c.quadroId === quadroId);
  const abaixo = linhasDosQuadrosAbaixo(projeto, resultado, quadroId, estudo.rascunhos);
  return (
    <>
      <ArvoreDeQuadros projeto={projeto} rascunhos={estudo.rascunhos} resultado={resultado} escolhido={quadroId} aoEscolher={aoEscolher} />
      <h3 data-titulo-do-quadro="" tabIndex={-1}>Quadro {nomeDoQuadro(quadro)}</h3>
      <NumerosDoQuadro estudo={estudo} resultado={resultado} quadroId={quadroId} aoIr={aoIr} />
      {quadro.transformador && (
        <DadosDoTransformador key={`trafo ${quadroId}`} salvamento={salvamento} dono={quadro} estudo={estudo} resultado={resultado} />
      )}
      {resultado.curto && <CurtoDoQuadro estudo={estudo} resultado={resultado} quadroId={quadroId} />}
      <FatoresDoQuadro key={quadroId} quadro={quadro} estudo={estudo} resultado={resultado} />
      <h3>Circuitos</h3>
      {circuitos.length === 0 && abaixo.length === 0 && <p className="ajuda">Nenhum circuito neste quadro.</p>}
      <ul className="consulta">
        {circuitos.map((c) => {
          const r = resultado.circuitos[c.id];
          const d = r.dimensionado;
          const situacao = situacaoDoCircuito(projeto, r);
          // Com transformador, os números de cada trecho vêm com a tensão dele, e não soltos no alto do cartão.
          const comTrafo = Boolean(c.transformador);
          const potencia = potenciaDoCircuito(c, cargasPorTerminar(estudo.rascunhos));
          const { comprimento, eletroduto } = c.trecho;
          const porTerminar = estudo.rascunhos[c.id]?.comprimento !== undefined;
          // O que o resumo do curto já diz, mais curto, não se repete.
          const doCurto = new Set([r.curto, r.secundario?.curto].flatMap((x) => verificacoesDe(x).map((v) => v.texto)));
          return (
            <li key={c.id} className="cartao" data-alvo={c.id}>
              <div className="cabecalho">
                <strong>{nomeDoCircuito(c)}</strong>
                <span className={`situacao-trecho ${situacao.classe}`}>{situacao.texto}</span>
              </div>
              <span>
                {potencia ? `${formatar(potencia.w, 0)} W, FP ${formatar(potencia.fp, 2)}` : c.cargas.length ? 'potência –' : 'sem carga'}
                {' '}· fases {textoDasFases(c.fases)}
                {!comTrafo && r.ib > 0 && ` · Ib ${correnteDe(r)} A`}
              </span>
              {comTrafo ? (
                <>
                  <span>{viaDoTrafo(projeto, c, estudo.rascunhos)}</span>
                  <DadosDoTransformador salvamento={salvamento} dono={c} estudo={estudo} resultado={resultado} />
                </>
              ) : (
              <span>
                comprimento {comprimento === null || porTerminar ? '–' : paraCampo(comprimento)} m · eletroduto {eletroduto.trim() || '–'}
              </span>
              )}
              {!comTrafo && d && (
                <span>
                  {paraCampo(d.secao)} mm² · disjuntor {paraCampo(d.in)} A · neutro{' '}
                  {d.neutro === null ? '–' : `${paraCampo(d.neutro)} mm²`} · terra {paraCampo(d.terra)} mm² · queda{d.calculo.faseNeutro && ' (fase-neutro)'}{' '}
                  {formatar(r.quedaPct, 2)}%{r.quedaAcumuladaPct ? `, acumulada ${formatar(r.quedaAcumuladaPct, 2)}%${desdeOSecundario(projeto, c.quadroId)}` : ''}
                </span>
              )}
              {!comTrafo && r.pendencias.filter((m) => !doCurto.has(m)).map((m) => <span key={m} className="erro">{m}</span>)}
              {r.curto && <ResumoDoCurto linha={r.curto} consulta={{ alvo: c.id, estudo }} />}
              {r.secundario?.curto && (
                <>
                  <strong>Depois do transformador</strong>
                  <ResumoDoCurto linha={r.secundario.curto} consulta={{ alvo: alvoDoSecundario(c.id), estudo }} />
                </>
              )}
            </li>
          );
        })}
        {abaixo.map((q) => (
          <li key={q.id} className="cartao">
            <div className="cabecalho">
              <strong>Quadro {q.nome}</strong>
              <span className={`situacao-trecho ${q.classe}`}>{[q.situacao, q.onde].filter(Boolean).join(' ')}</span>
            </div>
            {q.motivo && <span className="aviso">{q.motivo}</span>}
            {q.antes && <span className="ajuda">{q.antes}</span>}
            <span>
              {q.potencia ? `${formatar(q.potencia.w, 0)} W, FP ${formatar(q.potencia.fp, 2)}` : 'potência –'} · fases ABC
              {q.ib !== '–' && ` · Ib ${q.ib}`}
            </span>
            <span>comprimento {q.comprimento} m · eletroduto {q.eletroduto || '–'}</span>
            {q.disjuntor !== undefined && (
              <span>
                {q.secao} mm² · disjuntor {paraCampo(q.disjuntor)} A · neutro {q.neutro === '–' ? '–' : `${q.neutro} mm²`} · terra{' '}
                {q.terra} mm² · queda{q.faseNeutro && ' (fase-neutro)'} {q.queda}{q.acumulada !== '–' && `, acumulada ${q.acumulada}${desdeOSecundario(projeto, quadro.id)}`}
              </span>
            )}
            {q.pendencias.map((m) => <span key={m} className="erro">{m}</span>)}
            <button type="button" className="ao-inicio" onClick={() => aoAbrir(q.id)}>Abrir o quadro {q.nome}</button>
          </li>
        ))}
      </ul>
    </>
  );
}
