import { useState } from 'react';
import type { Cabo } from '../nucleo/tipos';
import { Campo, Selecao } from './Campo';
import { avaliar, PADROES, trocaDeSistema, type Campos } from './campos';
import { FormularioInstalacao } from './FormularioInstalacao';
import { SeletorCabo } from './SeletorCabo';
import type { Meta } from './useEstudoAberto';
import type { EstudoQueda } from '../estudos/tipos';

type Props = {
  estudo: EstudoQueda;
  campos: Campos;
  catalogo: Cabo[];
  largo: boolean;
  carregando: boolean; // os cabos de fábrica ainda estão chegando
  aoMudar: (mudanca: Campos) => void;
  aoMudarMeta: (meta: Meta) => void;
};

// Erro só onde há o que corrigir: texto digitado, ou campo que tinha um padrão e foi apagado.
// Os campos obrigatórios ainda em branco são listados junto ao resultado. Os da instalação aparecem sempre:
// só existem depois de escolhido o método.
function errosVisiveis(campos: Campos, tocados: Set<string>, temCatalogo: boolean): Record<string, string> {
  const { erros } = avaliar(campos, temCatalogo);
  return Object.fromEntries(Object.entries(erros ?? {}).filter(
    ([nome]) => nome.startsWith('inst') || campos[nome]?.trim() || PADROES[nome] || tocados.has(nome),
  ));
}

export function FormularioQueda({ estudo, campos, catalogo, largo, carregando, aoMudar, aoMudarMeta }: Props) {
  const [tocados, definirTocados] = useState(() => new Set<string>());
  const erros = errosVisiveis(campos, tocados, catalogo.length > 0);
  const cc = campos.sistema === 'cc';
  const potencia = campos.cargaTipo === 'potencia';
  const mudar = (mudanca: Campos) => {
    definirTocados((antes) => new Set([...antes, ...Object.keys(mudanca)]));
    aoMudar(mudanca);
  };
  const numero = (nome: string, rotulo: string, unidade?: string) => (
    <Campo rotulo={rotulo} unidade={unidade} numerico valor={campos[nome]} erro={erros[nome]}
      aoMudar={(v) => mudar({ [nome]: v })} />
  );
  const meta = (nome: keyof Meta, rotulo: string) => (
    <Campo rotulo={rotulo} valor={estudo[nome]} aoMudar={(v) => aoMudarMeta({ [nome]: v })} />
  );

  return (
    <form className="formulario" onSubmit={(e) => e.preventDefault()} noValidate>
      {meta('nome', 'Nome do estudo')}
      <details>
        <summary>Dados do estudo</summary>
        <div className="grade">
          {meta('cliente', 'Cliente')}
          {meta('local', 'Local')}
          {meta('responsavel', 'Responsável')}
          {meta('registro', 'Registro profissional')}
          {meta('art', 'ART')}
          {meta('revisao', 'Revisão')}
        </div>
      </details>

      <fieldset>
        <legend>Sistema</legend>
        <div className="grade">
          <Selecao rotulo="Sistema" valor={campos.sistema} aoMudar={(sistema) => mudar(trocaDeSistema(campos, sistema, catalogo))}
            opcoes={[['tri', 'Trifásico'], ['bi', 'Bifásico (fase-fase)'], ['mono', 'Monofásico'], ['cc', 'CC']]} />
          {numero('tensao', 'Tensão', 'V')}
        </div>
      </fieldset>

      <fieldset>
        <legend>Carga</legend>
        <div className="grade">
          <Selecao rotulo="Informar a carga por" valor={campos.cargaTipo} aoMudar={(cargaTipo) => mudar({ cargaTipo })}
            opcoes={[['corrente', 'Corrente'], ['potencia', 'Potência']]} />
          {potencia ? numero('potencia', 'Potência', 'W') : numero('corrente', 'Corrente', 'A')}
          {potencia && numero('rendimento', 'Rendimento', '0 a 1')}
          {!cc && numero('fp', 'Fator de potência', 'cos φ')}
          {!cc && (
            <Selecao rotulo="Natureza da carga" valor={campos.natureza} aoMudar={(natureza) => mudar({ natureza })}
              opcoes={[['indutiva', 'Indutiva'], ['capacitiva', 'Capacitiva']]} />
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend>Cabo</legend>
        <div className="grade">
          {numero('comprimento', 'Comprimento', 'm')}
          {numero('condutores', 'Condutores por fase')}
          {numero('tempCondutor', 'Temperatura do condutor', '°C')}
        </div>
        <SeletorCabo campos={campos} catalogo={catalogo} carregando={carregando} erros={erros} aoMudar={mudar} />
      </fieldset>

      <FormularioInstalacao campos={campos} erros={erros} largo={largo} aoMudar={mudar} />

      <fieldset>
        <legend>Limite</legend>
        {numero('limitePct', 'Limite de queda', '%')}
        <Campo rotulo="Norma e item do limite" valor={campos.limiteReferencia}
          aoMudar={(limiteReferencia) => mudar({ limiteReferencia })} />
      </fieldset>
    </form>
  );
}
