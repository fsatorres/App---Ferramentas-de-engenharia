// Um projeto de quadros na tela: cabeçalho, situação e as três partes.
import { useEffect, useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { fatoresSairamDosQuadros, situacaoDoProjeto } from '../../modulos/quadros/resumo';
import type { Cabo } from '../../nucleo/tipos';
import { Campo } from '../Campo';
import type { EstudoAberto, Meta } from '../useEstudoAberto';
import { AbaRelatorio, AbaUnifilar } from './AbasSobDemanda';
import { ConsultaDaDemanda, ConsultaDosQuadros } from './Consulta';
import { Demanda } from './Demanda';
import { noProjeto } from './edicao';
import { Verificacoes } from './Pendencias';
import { BarraDoQuadro, Quadros } from './Quadros';
import { useProjeto } from './useProjeto';

const ABAS = { demanda: 'Cargas e demanda', quadros: 'Quadros', unifilar: 'Unifilar', verificacoes: 'Verificações', relatorio: 'Relatório' };
type Aba = keyof typeof ABAS;
// Onde se estava no projeto. Quem guarda é o App, que continua na tela quando este sai.
export type Visao = { estudo: string; aba: Aba; quadro: string };

export function Projeto({ aberto, estudo, catalogo, edita, visao, aoVer, aoEnviar, aoFalhar }: {
  aberto: EstudoAberto; estudo: EstudoQuadros; catalogo: Cabo[];
  edita: boolean; // no celular é só consulta
  visao: Visao | undefined; aoVer: (visao: Visao) => void; aoEnviar: () => void; aoFalhar: (mensagem: string) => void;
}) {
  const { resultado, editar } = useProjeto(aberto, estudo);
  const { projeto } = estudo;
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

  // Depois de um quadro novo ou de uma escolha longe da árvore, o título dele vem para baixo da barra.
  const [pedido, pedirTitulo] = useState(0);
  useEffect(() => {
    if (pedido) document.querySelector('[data-titulo-do-quadro]')?.scrollIntoView?.({ block: 'start' });
  }, [pedido]);
  function abrirQuadro(id: string) {
    escolherQuadro(id, aba === 'unifilar' ? 'unifilar' : 'quadros');
    pedirTitulo((n) => n + 1);
  }

  function irPara(alvoId: string | null) {
    if (alvoId === null) return ver('demanda');
    ver('quadros', projeto.circuitos.find((c) => c.id === alvoId)?.quadroId ?? alvoId);
    definirDetalhado(alvoId);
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

      {(aba === 'quadros' || aba === 'unifilar') && <BarraDoQuadro projeto={projeto} quadroId={quadroId} aoAbrir={abrirQuadro} />}

      {aba === 'demanda' && (edita
        ? <Demanda estudo={estudo} resultado={resultado} editar={editar} aoIr={irPara} aoAbrir={abrirQuadro} />
        : <ConsultaDaDemanda estudo={estudo} resultado={resultado} aoIr={irPara} aoAbrir={abrirQuadro} />)}
      {aba === 'quadros' && (edita ? (
        <Quadros estudo={estudo} resultado={resultado} catalogo={catalogo} editar={editar} quadroId={quadroId}
          aoEscolher={escolherQuadro} aoAbrir={abrirQuadro} detalhado={detalhado} aoDetalhar={definirDetalhado} aoIr={irPara} />
      ) : <ConsultaDosQuadros estudo={estudo} resultado={resultado} quadroId={quadroId} aoEscolher={escolherQuadro} aoAbrir={abrirQuadro} aoIr={irPara} />)}
      {aba === 'unifilar' && (
        <AbaUnifilar salvamento={aberto.salvamento} estudo={estudo} resultado={resultado} quadroId={quadroId} aoEscolher={(id) => escolherQuadro(id, 'unifilar')}
          editar={edita ? editar : undefined} aoAbrir={edita ? irPara : undefined} aoVerificar={() => ver('verificacoes')}
          aoRelatorio={edita ? () => ver('relatorio') : undefined} />
      )}
      {aba === 'verificacoes' && (
        <Verificacoes projeto={projeto} rascunhos={estudo.rascunhos} resultado={resultado} aoIr={edita ? irPara : undefined} />
      )}
      {aba === 'relatorio' && <AbaRelatorio aberto={aberto} estudo={estudo} resultado={resultado} aoFalhar={aoFalhar} />}
    </section>
  );
}
