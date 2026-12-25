import { useState } from 'react';
import type { EstudoQueda } from '../estudos/tipos';
import * as formato from '../modulos/queda-tensao/formato';
import { paraCampo } from '../nucleo/numeros';
import { Campo, Selecao } from './Campo';
import { avaliar, type Campos } from './campos';
import { Dialogo } from './Dialogo';

type Props = {
  estudo: EstudoQueda;
  cenarioId: string;
  campos: Record<string, Campos>;
  aoEscolher: (id: string) => void;
  aoRenomear: (nome: string) => void;
  aoAdicionar: () => void;
  aoExcluir: () => void;
};

export function SeletorCenario({ estudo, cenarioId, aoEscolher }: Pick<Props, 'estudo' | 'cenarioId' | 'aoEscolher'>) {
  return (
    <Selecao rotulo="Cenário aberto" valor={cenarioId} aoMudar={aoEscolher}
      opcoes={estudo.cenarios.map((c, i): [string, string] => [c.id, formato.nomeDoCenario(estudo.cenarios, i)])} />
  );
}

// Só no notebook: até 4 cenários lado a lado.
export function Cenarios(props: Props) {
  const { estudo, cenarioId, campos, aoEscolher, aoRenomear, aoAdicionar, aoExcluir } = props;
  const [excluindo, definirExcluindo] = useState(false);
  const aberto = estudo.cenarios.find((c) => c.id === cenarioId)!;
  const varios = estudo.cenarios.length > 1;
  const comAmpacidade = estudo.cenarios.some((c) => avaliar(campos[c.id]).resultado?.ampacidade);

  return (
    <section className="cenarios" aria-label="Cenários">
      <h3>Cenários</h3>
      <div className="grade">
        {varios && <SeletorCenario estudo={estudo} cenarioId={cenarioId} aoEscolher={aoEscolher} />}
        <Campo rotulo="Nome do cenário" valor={aberto.nome} aoMudar={aoRenomear} />
      </div>
      <div className="botoes">
        <button type="button" onClick={aoAdicionar} disabled={estudo.cenarios.length >= 4}>Adicionar cenário</button>
        {varios && <button type="button" onClick={() => definirExcluindo(true)}>Excluir cenário</button>}
      </div>
      {varios && (
        <table aria-label="Comparação de cenários">
          <thead>
            <tr><th>Cenário</th><th>Seção</th><th>Comp.</th><th>Queda</th><th>{comAmpacidade ? 'Situação geral' : 'Situação'}</th></tr>
          </thead>
          <tbody>
            {estudo.cenarios.map((c, i) => {
              const { entrada, resultado } = avaliar(campos[c.id]);
              return (
                <tr key={c.id} className={c.id === cenarioId ? 'atual' : undefined}>
                  <th scope="row"><button type="button" className="elo" onClick={() => aoEscolher(c.id)}>
                    {formato.nomeDoCenario(estudo.cenarios, i)}
                  </button></th>
                  <td>{entrada ? `${paraCampo(entrada.cabo.secao)} mm²` : '—'}</td>
                  <td>{entrada ? `${paraCampo(entrada.comprimento)} m` : '—'}</td>
                  <td>{resultado ? formato.quedaPct(resultado, entrada.limitePct) : '—'}</td>
                  <td>{resultado ? formato.situacaoComMotivo(resultado) : 'Incompleto'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {excluindo && (
        <Dialogo titulo="Excluir cenário" aoCancelar={() => definirExcluindo(false)}
          acoes={[{ texto: 'Excluir', perigo: true, aoEscolher: () => { definirExcluindo(false); aoExcluir(); } }]}>
          <p>
            Excluir o {formato.citarCenario(formato.nomeDoCenario(estudo.cenarios, estudo.cenarios.indexOf(aberto)))}?
            {' '}Não há como desfazer.
          </p>
        </Dialogo>
      )}
    </section>
  );
}
