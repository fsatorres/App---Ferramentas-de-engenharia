// A sugestão de fases de um quadro: antes e depois, e só muda com a confirmação.
import { useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { alvosDoTrafo } from '../../modulos/quadros/projeto';
import { circuitoComTrafoIncompleto, proporFases, trafoIncompleto, type Proposta } from '../../modulos/quadros/fases';
import type { ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { tensaoDoBarramento } from '../../modulos/quadros/resumo';
import { formatar } from '../../nucleo/numeros';
import { Dialogo } from '../Dialogo';
import { aplicarFases } from './edicao';
import { nomeDoCircuito, nomeDoQuadro, textoDasFases } from './rotulos';
import type { Editar } from './useProjeto';

export function Fases({ estudo, resultado, quadroId, editar }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; quadroId: string; editar: Editar;
}) {
  const { projeto, rascunhos } = estudo;
  const [aberta, definirAberta] = useState<{ proposta: Proposta | null }>();
  const trafo = projeto.quadros.find((q) => q.id === quadroId)?.transformador;
  const porTerminar = projeto.circuitos.some((c) => c.quadroId === quadroId
    && [c.id, ...alvosDoTrafo(c.id), ...c.cargas.map((x) => x.id)].some((id) => rascunhos[id]));
  const incompleto = trafoIncompleto(projeto, quadroId);
  const daCarga = circuitoComTrafoIncompleto(projeto, quadroId);
  const motivo = porTerminar ? 'Para sugerir fases, termine os campos em aberto dos circuitos deste quadro.'
    : incompleto ? `Complete ou corrija os dados do transformador do quadro ${nomeDoQuadro(incompleto)} antes de sugerir fases.`
      : daCarga ? `Complete ou corrija os dados do transformador do ${nomeDoCircuito(daCarga).replace('Circuito', 'circuito')} antes de sugerir fases.`
      : resultado.quadros[quadroId].ib > 0 ? ''
        : 'Para sugerir fases é preciso ter a corrente do quadro: veja as pendências.';
  const proposta = aberta?.proposta;
  const muda = Boolean(proposta?.mudancas.length);

  return (
    <>
      <div className="botoes">
        <button type="button" disabled={Boolean(motivo)}
          onClick={() => definirAberta({ proposta: proporFases(projeto, quadroId) })}>Sugerir fases</button>
        {motivo && <span className="ajuda">{motivo}</span>}
      </div>
      {aberta && (
        <Dialogo titulo="Sugestão de fases" larga aoCancelar={() => definirAberta(undefined)}
          acoes={muda ? [{
            texto: 'Aplicar',
            aoEscolher: () => {
              definirAberta(undefined);
              editar(aplicarFases(Object.fromEntries(proposta!.mudancas.map((m) => [m.circuito.id, m.para]))));
            },
          }] : []}>
          <div className="fases">
            {trafo && <p className="ajuda">Correntes depois do transformador ({tensaoDoBarramento(projeto, quadroId, rascunhos)}).</p>}
            {!proposta && <p>Há circuito sem fases válidas: escolha as fases antes.</p>}
            {proposta && !muda && <p>A distribuição atual fica como está: não há troca que a melhore.</p>}
            {proposta && muda && (
              <div className="rolagem">
                <table aria-label="Circuitos que mudam">
                  <thead>
                    <tr><th scope="col">Nº</th><th scope="col">Nome</th><th scope="col">De</th><th scope="col">Para</th></tr>
                  </thead>
                  <tbody>
                    {proposta.mudancas.map((m) => (
                      <tr key={m.circuito.id}>
                        <td>{m.circuito.numero}</td><td>{m.circuito.nome}</td>
                        <td>{textoDasFases(m.de)}</td><td>{textoDasFases(m.para)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {proposta && (
              <div className="rolagem">
                <table aria-label="Correntes por fase">
                  <thead>
                    <tr>{['', 'A (A)', 'B (A)', 'C (A)', 'Desequilíbrio'].map((c) => <th key={c} scope="col">{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {([['Antes', proposta.antes], ...(muda ? [['Depois', proposta.depois] as const] : [])] as const)
                      .map(([quando, x]) => (
                        <tr key={quando}>
                          <th scope="row">{quando}</th>
                          {(['A', 'B', 'C'] as const).map((f) => <td key={f}>{formatar(x.correntePorFase[f], 1)}</td>)}
                          <td>{formatar(x.desequilibrioPct, 1)}%</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
            {muda && (
              <p className="aviso">
                Ao aplicar, as seções e os disjuntores automáticos e as quedas são recalculados. Os fixados ficam como
                estão e podem passar a não atender.
              </p>
            )}
          </div>
        </Dialogo>
      )}
    </>
  );
}
