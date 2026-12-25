// O fator de demanda alterado, de uma parcela ou de um alimentador: só vale com o motivo.
import { useId } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { formatar, lerNumero, paraCampo } from '../../nucleo/numeros';
import { Campo } from '../Campo';
import { ajusteDe, chaveDoRascunho, escreverAjuste, type AlvoDoAjuste } from './edicao';
import { useTexto } from './Entradas';
import type { Editar } from './useProjeto';

type Props = {
  alvo: AlvoDoAjuste; estudo: EstudoQuadros; editar: Editar;
  daTabela: number | null; // o que a tabela dá agora; null: não se sabe, há carga por terminar
  nome: string; // de que é o fator, para o leitor de tela
};

function useAjuste({ alvo, estudo, editar, daTabela }: Props) {
  const ajuste = ajusteDe(estudo.projeto, alvo);
  const rascunho = (campo: 'fator' | 'motivo') => {
    const [id, chave] = chaveDoRascunho(alvo, campo);
    return estudo.rascunhos[id]?.[chave];
  };
  const [doFator, doMotivo] = [rascunho('fator'), rascunho('motivo')];
  const fator = useTexto({
    valor: ajuste?.fator ?? null, rascunho: doFator, aoEscrever: (t) => editar(escreverAjuste(alvo, { fator: t }, daTabela)),
  });
  const porTerminar = doFator !== undefined || doMotivo !== undefined;
  const valor = lerNumero(doFator ?? (ajuste ? paraCampo(ajuste.fator) : ''));
  return {
    fator,
    motivo: doMotivo ?? ajuste?.motivo ?? '',
    mudarMotivo: (motivo: string) => editar(escreverAjuste(alvo, { motivo }, daTabela)),
    erroDoFator: porTerminar && (valor === null || valor < 0 || valor > 1) ? 'Informe um fator de 0 a 1.' : undefined,
    erroDoMotivo: porTerminar && !(doMotivo ?? ajuste?.motivo ?? '').trim() ? 'Informe o motivo.' : undefined,
    alterado: porTerminar || ajuste !== undefined,
    voltar: () => editar(escreverAjuste(alvo, { fator: '', motivo: '' }, daTabela)),
  };
}

export function CamposDoAjuste(props: Props) {
  const a = useAjuste(props);
  return (
    <>
      <div className="grade">
        <Campo rotulo="Fator de demanda do alimentador" numerico placeholder={`${props.daTabela === null ? '–' : formatar(props.daTabela, 2)} (tabelas)`}
          {...a.fator} erro={a.erroDoFator} />
        <Campo rotulo="Motivo da alteração" valor={a.motivo} aoMudar={a.mudarMotivo} erro={a.erroDoMotivo} />
      </div>
      {a.alterado && <button type="button" className="ao-inicio" onClick={a.voltar}>Voltar ao da tabela</button>}
    </>
  );
}

// Na tabela das parcelas: três células.
export function CelulasDoAjuste(props: Props & { usado: number }) {
  const a = useAjuste(props);
  const id = useId();
  const { valor, aoMudar, onBlur } = a.fator;
  const usado = Number.isFinite(props.usado) ? formatar(props.usado, 2) : '–';
  return (
    <>
      <td className="curta">
        <input type="text" inputMode="decimal" autoComplete="off" aria-label={`Alterar o fator, ${props.nome}`}
          value={valor} placeholder={usado} onChange={(e) => aoMudar(e.target.value)} onBlur={onBlur}
          aria-invalid={a.erroDoFator ? true : undefined} aria-describedby={a.erroDoFator ? `${id}-f` : undefined} />
        {a.erroDoFator && <span className="erro" id={`${id}-f`}>{a.erroDoFator}</span>}
      </td>
      <td className="curta">{usado}</td>
      <td className="motivo">
        <input type="text" autoComplete="off" aria-label={`Motivo, ${props.nome}`} value={a.motivo}
          onChange={(e) => a.mudarMotivo(e.target.value)}
          aria-invalid={a.erroDoMotivo ? true : undefined} aria-describedby={a.erroDoMotivo ? `${id}-m` : undefined} />
        {a.erroDoMotivo && <span className="erro" id={`${id}-m`}>{a.erroDoMotivo}</span>}
        {a.alterado && (
          <button type="button" className="elo" onClick={a.voltar}>Voltar ao da tabela</button>
        )}
      </td>
    </>
  );
}
