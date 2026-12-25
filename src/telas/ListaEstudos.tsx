import { useState } from 'react';
import { createPortal } from 'react-dom';
import { listarEstudos, nomeGravado } from '../estudos/estudos';
import { semCaixa } from '../nucleo/nomes';
import { mensagemDe } from './arquivos';
import { Campo } from './Campo';
import { Dialogo } from './Dialogo';
import { Importacao } from './Importacao';
import { useConsulta } from './useConsulta';
import type { EstudoAberto } from './useEstudoAberto';

const TIPOS: Record<string, string> = { 'queda-tensao': 'Queda de tensão', quadros: 'Quadros e demanda' };

// Um registro ilegível também aparece, sem derrubar a lista.
async function itens() {
  return (await listarEstudos()).map((e) => ({
    id: e.id, nome: nomeGravado(e), tipo: TIPOS[e.modulo] ?? '', cliente: typeof e.cliente === 'string' ? e.cliente : '', alteradoEm: e.alteradoEm,
  }));
}
type Item = Awaited<ReturnType<typeof itens>>[number];

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

export function ListaEstudos({ aberto, aoAbrir, aoFazerBackup, aoImportar, aoFalhar }: {
  aberto: EstudoAberto; aoAbrir: () => void; aoFazerBackup: () => void;
  aoImportar: () => void; aoFalhar: (mensagem: string) => void;
}) {
  const { valor: estudos, erro } = useConsulta(itens);
  const [excluindo, definirExcluindo] = useState<Item>();
  const [busca, definirBusca] = useState('');
  const [criando, definirCriando] = useState(false);
  const criar = (modulo: 'queda-tensao' | 'quadros') => () => {
    definirCriando(false);
    definirBusca('');
    void aberto.novo(modulo);
    aoAbrir();
  };
  const edicao = excluindo && aberto.salvamento.edicaoGuardada(excluindo.id);
  const procurado = semCaixa(busca.trim());
  const visiveis = estudos?.filter((e) => [e.nome, e.cliente].some((t) => semCaixa(t).includes(procurado)));

  return (
    <section className="estudos" aria-label="Estudos">
      <h2>Estudos</h2>
      {/* Acima da lista e sempre à mão, por mais estudos que haja. */}
      <div className="barra">
        <button type="button" className="principal" onClick={() => definirCriando(true)}>
          Novo estudo
        </button>
        <Importacao aberto={aberto} aoImportar={aoAbrir} aoGravar={aoImportar} />
        <button type="button" onClick={aoFazerBackup}>Fazer backup</button>
        {!!estudos?.length && <Campo rotulo="Filtrar por nome ou cliente" valor={busca} aoMudar={definirBusca} />}
      </div>
      {erro && <p className="alerta" role="alert">{erro}</p>}
      {estudos?.length === 0 && <p className="ajuda">Nenhum estudo salvo neste aparelho.</p>}
      {!!estudos?.length && visiveis?.length === 0 && (
        <p className="ajuda" role="status">Nenhum estudo com “{busca.trim()}” no nome ou no cliente.</p>
      )}
      <ul>
        {visiveis?.map((e) => (
          <li key={e.id} className={e.id === aberto.estudo?.id ? 'atual' : undefined}>
            <button type="button" className="item" aria-label={`Abrir ${e.nome}${e.cliente && `, ${e.cliente}`}`}
              aria-current={e.id === aberto.estudo?.id || undefined}
              onClick={() => { void aberto.abrir(e.id); aoAbrir(); }}>
              <strong>{e.nome}</strong>
              <span>{[e.tipo, e.cliente, dataCurta(e.alteradoEm)].filter(Boolean).join(' · ')}</span>
            </button>
            <button type="button" className="excluir" aria-label={`Excluir ${e.nome}`} onClick={() => definirExcluindo(e)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      {/* Fora da barra presa ao topo: o diálogo cobre a tela inteira. */}
      {criando && createPortal(
        <Dialogo titulo="Novo estudo" aoCancelar={() => definirCriando(false)}
          acoes={[
            { texto: 'Queda de tensão', aoEscolher: criar('queda-tensao') },
            { texto: 'Quadros e demanda', aoEscolher: criar('quadros') },
          ]}>
          <p><strong>Queda de tensão:</strong> um trecho, com cenários para comparar.</p>
          <p><strong>Quadros e demanda:</strong> cargas, demanda, quadros e circuitos de uma edificação.</p>
        </Dialogo>,
        document.body,
      )}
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
          {edicao && (
            <p>
              {edicao.copia
                ? `A edição deste estudo que não chegou a ser gravada será gravada antes como um estudo novo, “${edicao.copia}”.`
                : 'A edição deste estudo que não chegou a ser gravada, e que esta versão do app não consegue ler, é excluída junto.'}
            </p>
          )}
        </Dialogo>
      )}
    </section>
  );
}
