import { useState } from 'react';
import { listarEstudos } from '../estudos/estudos';
import type { Estudo } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import { Dialogo } from './Dialogo';
import { Importacao } from './Importacao';
import { useConsulta } from './useConsulta';
import type { EstudoAberto } from './useEstudoAberto';

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

export function ListaEstudos({ aberto, aoAbrir, aoFazerBackup, aoImportar, aoFalhar }: {
  aberto: EstudoAberto; aoAbrir: () => void; aoFazerBackup: () => void;
  aoImportar: () => void; aoFalhar: (mensagem: string) => void;
}) {
  const { valor: estudos, erro } = useConsulta(listarEstudos);
  const [excluindo, definirExcluindo] = useState<Estudo>();

  return (
    <section className="estudos" aria-label="Estudos">
      <h2>Estudos</h2>
      <button type="button" className="principal" onClick={() => { void aberto.novo(); aoAbrir(); }}>
        Novo estudo
      </button>
      {erro && <p className="alerta" role="alert">{erro}</p>}
      {estudos?.length === 0 && <p className="ajuda">Nenhum estudo salvo neste aparelho.</p>}
      <ul>
        {estudos?.map((e) => (
          <li key={e.id} className={e.id === aberto.estudo?.id ? 'atual' : undefined}>
            <button type="button" className="item" aria-label={`Abrir ${e.nome}${e.cliente && `, ${e.cliente}`}`}
              aria-current={e.id === aberto.estudo?.id || undefined}
              onClick={() => { void aberto.abrir(e.id); aoAbrir(); }}>
              <strong>{e.nome}</strong>
              <span>{[e.cliente, dataCurta(e.alteradoEm)].filter(Boolean).join(' · ')}</span>
            </button>
            <button type="button" className="excluir" aria-label={`Excluir ${e.nome}`} onClick={() => definirExcluindo(e)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <Importacao aberto={aberto} aoImportar={aoAbrir} aoGravar={aoImportar} />
      <button type="button" onClick={aoFazerBackup}>Fazer backup</button>
      {excluindo && (
        <Dialogo titulo="Excluir estudo" aoCancelar={() => definirExcluindo(undefined)}
          acoes={[{
            texto: 'Excluir', perigo: true,
            aoEscolher: () => {
              definirExcluindo(undefined);
              aberto.excluir(excluindo.id).catch((e) =>
                aoFalhar(`Não foi possível excluir “${excluindo.nome}”. ${mensagemDe(e)}`));
            },
          }]}>
          <p>Excluir “{excluindo.nome}” deste aparelho? Não há como desfazer.</p>
        </Dialogo>
      )}
    </section>
  );
}
