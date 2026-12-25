// No celular o projeto é só para consulta: demanda, quadros, circuitos e pendências.
import type { EstudoQuadros } from '../../estudos/tipos';
import type { ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { cargasPorTerminar, potenciaDoCircuito, situacaoDoTrecho } from '../../modulos/quadros/resumo';
import { formatar, paraCampo } from '../../nucleo/numeros';
import { Parcelas, RelacaoDeCarga, ResumoDaDemanda } from './Demanda';
import { ArvoreDeQuadros, FatoresDoQuadro, NumerosDoQuadro } from './Quadros';
import { nomeDoCircuito, nomeDoQuadro, textoDasFases } from './rotulos';

export function ConsultaDaDemanda({ estudo, resultado }: { estudo: EstudoQuadros; resultado: ResultadoNaTela }) {
  return (
    <>
      <h3>Demanda</h3>
      <ResumoDaDemanda resultado={resultado} />
      <Parcelas estudo={estudo} resultado={resultado} />
      <h3>Relação de carga</h3>
      <RelacaoDeCarga estudo={estudo} resultado={resultado} />
    </>
  );
}

export function ConsultaDosQuadros({ estudo, resultado, quadroId, aoEscolher }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; quadroId: string; aoEscolher: (id: string) => void;
}) {
  const { projeto } = estudo;
  const quadro = projeto.quadros.find((q) => q.id === quadroId)!;
  const circuitos = projeto.circuitos.filter((c) => c.quadroId === quadroId);
  return (
    <>
      <ArvoreDeQuadros projeto={projeto} resultado={resultado} escolhido={quadroId} aoEscolher={aoEscolher} />
      <h3>Quadro {nomeDoQuadro(quadro)}</h3>
      <NumerosDoQuadro resultado={resultado} quadroId={quadroId} />
      <FatoresDoQuadro key={quadroId} quadro={quadro} estudo={estudo} resultado={resultado} />
      <h3>Circuitos</h3>
      {circuitos.length === 0 && <p className="ajuda">Nenhum circuito neste quadro.</p>}
      <ul className="consulta">
        {circuitos.map((c) => {
          const r = resultado.circuitos[c.id];
          const d = r.dimensionado;
          const situacao = situacaoDoTrecho(projeto, r);
          const potencia = potenciaDoCircuito(c, cargasPorTerminar(estudo.rascunhos));
          const { comprimento, eletroduto } = c.trecho;
          const porTerminar = estudo.rascunhos[c.id]?.comprimento !== undefined;
          return (
            <li key={c.id} className="cartao">
              <div className="cabecalho">
                <strong>{nomeDoCircuito(c)}</strong>
                <span className={`situacao-trecho ${situacao.classe}`}>{situacao.texto}</span>
              </div>
              <span>
                {potencia ? `${formatar(potencia.w, 0)} W, FP ${formatar(potencia.fp, 2)}` : c.cargas.length ? 'potência –' : 'sem carga'}
                {' '}· fases {textoDasFases(c.fases)}
                {d && ` · Ib ${formatar(r.ib, 2)} A`}
              </span>
              <span>
                comprimento {comprimento === null || porTerminar ? '–' : paraCampo(comprimento)} m · eletroduto {eletroduto.trim() || '–'}
              </span>
              {d && (
                <span>
                  {paraCampo(d.secao)} mm² · disjuntor {paraCampo(d.in)} A · neutro{' '}
                  {d.neutro === null ? '–' : `${paraCampo(d.neutro)} mm²`} · terra {paraCampo(d.terra)} mm² · queda{d.calculo.faseNeutro && ' (fase-neutro)'}{' '}
                  {formatar(r.quedaPct, 2)}%{r.quedaAcumuladaPct ? `, acumulada ${formatar(r.quedaAcumuladaPct, 2)}%` : ''}
                </span>
              )}
              {r.pendencias.map((m) => <span key={m} className="erro">{m}</span>)}
            </li>
          );
        })}
      </ul>
    </>
  );
}
