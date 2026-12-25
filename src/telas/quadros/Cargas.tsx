// Os campos de uma carga: no detalhe do circuito e na lista a distribuir.
import { memo, type ReactNode } from 'react';
import { TABELA_12, TABELA_13 } from '../../modulos/quadros/ndu';
import { TIPOS_DE_CARGA } from './rotulos';
import { DICAS_DE_CARGA, pedeRendimento, type Carga, type TipoCarga } from '../../modulos/quadros/tiposDeCarga';
import { Campo, Selecao } from '../Campo';
import { excluirCarga, escreverNaCarga, mudarCarga } from './edicao';
import { CampoNumero, Marca } from './Entradas';
import type { Editar } from './useProjeto';

export const tabelaDoMotor = (tipo: TipoCarga) => (tipo === 'motor-mono' ? TABELA_12 : tipo === 'motor-tri' ? TABELA_13 : null);
export const opcoesDeTipo = Object.entries(TIPOS_DE_CARGA) as [TipoCarga, string][];
// '1/2', '1.1/2' → cv como se escreve em português.
const cvEscrito = (cv: string) => cv.replace('.', ' ');

const AJUDA_DO_RENDIMENTO = 'De 0 a 1, da placa do motor: a potência informada é a do eixo.';
const erroDoRendimento = ({ rendimento, reserva }: Carga) => (reserva || (rendimento != null && rendimento > 0 && rendimento <= 1) ? undefined
  : 'Informe o rendimento, ou 1 se a potência já for a elétrica absorvida.');

export const CamposDaCarga = memo(function CamposDaCarga({ carga, rascunhos, rotulo, editar, children }: {
  carga: Carga; rascunhos: Record<string, string> | undefined; rotulo: string; editar: Editar; children?: ReactNode;
}) {
  const { id } = carga;
  const tabela = tabelaDoMotor(carga.tipo);
  const daTabela = tabela !== null && carga.cv !== undefined;
  const numero = (campo: 'quantidade' | 'potencia' | 'fp' | 'rendimento') => ({
    valor: carga[campo] ?? null, rascunho: rascunhos?.[campo], aoEscrever: (t: string) => editar(escreverNaCarga(id, campo, t)),
  });
  return (
    <fieldset className="carga">
      <legend>{rotulo}</legend>
      <div className="grade">
        <Campo rotulo="Descrição" valor={carga.descricao} aoMudar={(descricao) => editar(mudarCarga(id, { descricao }))} />
        <Selecao rotulo="Tipo" valor={carga.tipo} ajuda={DICAS_DE_CARGA[carga.tipo]} opcoes={opcoesDeTipo}
          aoMudar={(tipo) => editar(mudarCarga(id, { tipo: tipo as TipoCarga }))} />
        {tabela && (
          <Selecao rotulo="Potência do motor" valor={carga.cv ?? ''}
            aoMudar={(cv) => editar(mudarCarga(id, { cv: cv || undefined }))}
            opcoes={[['', 'Fora da tabela: informar'],
              // Do menor para o maior: as chaves inteiras sairiam antes das frações.
              ...Object.entries(tabela).sort(([, a], [, b]) => a.kva - b.kva)
                .map(([cv]): [string, string] => [cv, `${cvEscrito(cv)} cv`])]} />
        )}
        <CampoNumero rotulo="Quantidade" {...numero('quantidade')} />
        {!daTabela && (
          <>
            <CampoNumero rotulo="Potência de cada" zeroVazio {...numero('potencia')} />
            <Selecao rotulo="Unidade" valor={carga.unidade} opcoes={[['W', 'W'], ['VA', 'VA']]}
              aoMudar={(unidade) => editar(mudarCarga(id, { unidade: unidade as Carga['unidade'] }))} />
            <CampoNumero rotulo="Fator de potência" {...numero('fp')} />
            {pedeRendimento(carga) && (
              <CampoNumero rotulo="Rendimento" ajuda={AJUDA_DO_RENDIMENTO} erro={erroDoRendimento(carga)} {...numero('rendimento')} />
            )}
          </>
        )}
      </div>
      <Marca rotulo="Aparelho reserva (não entra na demanda)" marcada={carga.reserva}
        aoMudar={(reserva) => editar(mudarCarga(id, { reserva }))} />
      <div className="botoes">
        {children}
        <button type="button" onClick={() => editar(excluirCarga(id))}>Excluir {rotulo.toLowerCase()}</button>
      </div>
    </fieldset>
  );
});
