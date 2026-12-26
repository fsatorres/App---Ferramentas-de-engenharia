// Um projeto de quadros na tela: cabeçalho, situação e as três partes.
import { useEffect, useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { alvoDoGeral, donoDoTrafo } from '../../modulos/quadros/projeto';
import { fatoresSairamDosQuadros, situacaoDoProjeto } from '../../modulos/quadros/resumo';
import type { Cabo } from '../../nucleo/tipos';
import { Campo } from '../Campo';
import type { EstudoAberto, Meta } from '../useEstudoAberto';
import { AbaCurto, AbaRelatorio, AbaUnifilar } from './AbasSobDemanda';
import { AvisosDosCircuitos, useAvisosDosCircuitos } from './avisos';
import { ConsultaDaDemanda, ConsultaDosQuadros } from './Consulta';
import { Demanda } from './Demanda';
import { noProjeto } from './edicao';
import type { useEntradasDosAvisos } from './entradasDosAvisos';
import { Verificacoes } from './Pendencias';
import { BarraDoQuadro, Quadros } from './Quadros';
import { useProjeto } from './useProjeto';

const ABAS = { demanda: 'Cargas e demanda', quadros: 'Quadros', curto: 'Curto-circuito', unifilar: 'Unifilar', verificacoes: 'Verificações', relatorio: 'Relatório' };
type Aba = keyof typeof ABAS;
// Onde se estava no projeto. Quem guarda é o App, que continua na tela quando este sai.
export type Visao = { estudo: string; aba: Aba; quadro: string };

export function Projeto({ aberto, estudo, catalogo, edita, visao, aoVer, aoEnviar, aoFalhar, entradasDosAvisos }: {
  aberto: EstudoAberto; estudo: EstudoQuadros; catalogo: Cabo[];
  edita: boolean; // no celular é só consulta
  visao: Visao | undefined; aoVer: (visao: Visao) => void; aoEnviar: () => void; aoFalhar: (mensagem: string) => void;
  entradasDosAvisos: ReturnType<typeof useEntradasDosAvisos>;
}) {
  const { resultado, editar } = useProjeto(aberto, estudo);
  const { projeto } = estudo;
  const avisos = useAvisosDosCircuitos(estudo, editar, entradasDosAvisos);
  // O relatório é do notebook, como o Word.
  const abas = (Object.keys(ABAS) as Aba[]).filter((a) => edita || a !== 'relatorio');
  const aba = visao && abas.includes(visao.aba) ? visao.aba : 'demanda';
  const quadroEscolhido = visao?.quadro ?? '';
  const ver = (novaAba: Aba, quadro = quadroEscolhido) => aoVer({ estudo: estudo.id, aba: novaAba, quadro });
  const [detalhado, definirDetalhado] = useState<string | null>(null);
  // O escolhido pode ter sido excluído.
  const quadroId = projeto.quadros.some((q) => q.id === quadroEscolhido) ? quadroEscolhido : projeto.quadros[0].id;
  const pendencias = resultado.pendencias.length;
  const doProjeto = situacaoDoProjeto(projeto, resultado);
  const situacao = doProjeto.naoAtendem.length ? { classe: 'nao-atende', texto: doProjeto.texto }
    : resultado.atende ? { classe: 'atende', texto: 'ATENDE' }
    : pendencias ? { classe: 'pendente', texto: pendencias === 1 ? '1 pendência' : `${pendencias} pendências` }
      : { classe: 'sem', texto: 'Sem resultado' };

  function escolherQuadro(id: string, naAba: Aba = 'quadros') {
    ver(naAba, id);
    definirDetalhado(null);
  }

  // O que só se faz com a tela já mudada: rolar até o que se pediu e pôr o foco.
  const [depois, fazerDepois] = useState<() => void>();
  useEffect(() => {
    depois?.();
  }, [depois]);
  const titulo = () => document.querySelector<HTMLElement>('[data-titulo-do-quadro]');
  const aoTitulo = () => titulo()?.scrollIntoView?.({ block: 'start' });
  // Depois de um quadro novo ou de uma escolha longe da árvore, o título dele vem para baixo da barra.
  function abrirQuadro(id: string) {
    escolherQuadro(id, aba === 'unifilar' ? 'unifilar' : 'quadros');
    fazerDepois(() => aoTitulo);
  }
  // O botão "Voltar para" some junto com o quadro de baixo: o foco vai para o título.
  function voltarPara(id: string) {
    abrirQuadro(id);
    fazerDepois(() => () => {
      aoTitulo();
      titulo()?.focus({ preventScroll: true });
    });
  }
  // Na folha, o circuito abre o detalhe; o quadro abre em Quadros, com as partes à vista, para se saber onde se está.
  function abrirDaFolha(alvoId: string) {
    if (!projeto.quadros.some((q) => q.id === alvoId)) return irPara(alvoId);
    escolherQuadro(alvoId, 'quadros');
    fazerDepois(() => () => {
      document.querySelector('.abas')?.scrollIntoView?.({ block: 'start' });
      titulo()?.focus({ preventScroll: true });
    });
  }

  // Da lista de Verificações: o que é do curto e não tem trecho (a fonte, as linhas de disjuntores) se resolve na aba dele.
  function irDaLista(alvoId: string | null, mensagem: string) {
    const doCurto = mensagem.startsWith('Curto-circuito') || resultado.curto?.avisos.includes(mensagem)
      || resultado.curto?.pendencias.some((x) => x.alvoId === null && x.mensagem === mensagem);
    if (alvoId === null && doCurto) ver('curto');
    else irPara(alvoId);
  }

  function irPara(alvoId: string | null) {
    if (alvoId === null) return ver('demanda');
    // O transformador e o trecho depois dele se abrem no alimentador do quadro ou no circuito; o disjuntor geral, no quadro.
    const alvo = donoDoTrafo(projeto, alvoId)?.id ?? projeto.quadros.find((q) => alvoDoGeral(q.id) === alvoId)?.id ?? alvoId;
    ver('quadros', projeto.circuitos.find((c) => c.id === alvo)?.quadroId ?? alvo);
    definirDetalhado(alvo);
    // Na consulta não há detalhe: o cartão do circuito vem à vista.
    if (!edita) {
      fazerDepois(() => () => [...document.querySelectorAll<HTMLElement>('li[data-alvo]')]
        .find((li) => li.dataset.alvo === alvo)?.scrollIntoView?.({ block: 'center' }));
    }
  }

  const meta = (nome: keyof Meta, rotulo: string) => (
    <Campo rotulo={rotulo} valor={estudo[nome]} aoMudar={(v) => aberto.mudarMeta({ [nome]: v })} />
  );

  return (
    <section className="pagina projeto">
      {edita ? (
        <>
          {meta('nome', 'Nome do projeto')}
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
        </>
      ) : (
        <>
          <h2>{estudo.nome}</h2>
          <p className="aviso">A edição é feita no notebook.</p>
        </>
      )}
      <div className="botoes barra-do-projeto">
        <span role="status" aria-label="Situação do projeto" className={`situacao-trecho ${situacao.classe}`}>
          {situacao.texto}
        </span>
        <button type="button" onClick={aberto.salvar}>Salvar</button>
        <button type="button" onClick={aoEnviar}>Enviar</button>
        <span className="situacao" aria-live="polite">{aberto.salvamento.situacao}</span>
      </div>
      {fatoresSairamDosQuadros(projeto) && (
        <p className="aviso">
          Mudou na versão 0.3.1: os fatores de demanda alterados na instalação valem só para a demanda total, e os alimentadores
          voltaram aos fatores da tabela. Confira os quadros. Para alterar o fator de um deles, use a aba Quadros.
          {edita && (
            <button type="button" onClick={() => editar(noProjeto((p) => ({ ...p, fatoresSoNoTotal: true })))}>Entendi</button>
          )}
        </p>
      )}
      <div className="abas" role="group" aria-label="Partes do projeto">
        {abas.map((a) => (
          <button key={a} type="button" aria-pressed={a === aba} onClick={() => ver(a)}>{ABAS[a]}</button>
        ))}
      </div>

      {(aba === 'quadros' || aba === 'unifilar') && <BarraDoQuadro projeto={projeto} rascunhos={estudo.rascunhos} quadroId={quadroId} aoAbrir={abrirQuadro} aoVoltar={voltarPara} />}

      {aba === 'demanda' && (edita
        ? <Demanda estudo={estudo} resultado={resultado} editar={editar} aoIr={irPara} aoAbrir={abrirQuadro} />
        : <ConsultaDaDemanda estudo={estudo} resultado={resultado} aoIr={irPara} aoAbrir={abrirQuadro} />)}
      {aba === 'quadros' && (edita ? (
        <AvisosDosCircuitos.Provider value={avisos}>
          <Quadros salvamento={aberto.salvamento} estudo={estudo} resultado={resultado} catalogo={catalogo} editar={editar} quadroId={quadroId}
            aoEscolher={escolherQuadro} aoAbrir={abrirQuadro} detalhado={detalhado} aoDetalhar={definirDetalhado} aoIr={irPara} />
        </AvisosDosCircuitos.Provider>
      ) : <ConsultaDosQuadros salvamento={aberto.salvamento} estudo={estudo} resultado={resultado} quadroId={quadroId} aoEscolher={escolherQuadro} aoAbrir={abrirQuadro} aoIr={irPara} />)}
      {aba === 'curto' && (
        <AbaCurto salvamento={aberto.salvamento} estudo={estudo} resultado={resultado} catalogo={catalogo} editar={edita ? editar : undefined} aoIr={irPara} />
      )}
      {aba === 'unifilar' && (
        <AbaUnifilar salvamento={aberto.salvamento} estudo={estudo} resultado={resultado} quadroId={quadroId} aoEscolher={(id) => escolherQuadro(id, 'unifilar')}
          editar={edita ? editar : undefined} aoAbrir={edita ? abrirDaFolha : undefined} aoVerificar={() => ver('verificacoes')}
          aoRelatorio={edita ? () => ver('relatorio') : undefined} />
      )}
      {aba === 'verificacoes' && (
        <Verificacoes projeto={projeto} rascunhos={estudo.rascunhos} resultado={resultado} aoIr={edita ? irDaLista : undefined} />
      )}
      {aba === 'relatorio' && <AbaRelatorio aberto={aberto} estudo={estudo} resultado={resultado} aoFalhar={aoFalhar} />}
    </section>
  );
}
