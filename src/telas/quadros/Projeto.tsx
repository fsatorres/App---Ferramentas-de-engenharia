// Um projeto de quadros na tela: cabeçalho, situação e as três partes.
import { useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { Cabo } from '../../nucleo/tipos';
import { Campo } from '../Campo';
import type { EstudoAberto, Meta } from '../useEstudoAberto';
import { ConsultaDaDemanda, ConsultaDosQuadros } from './Consulta';
import { Demanda } from './Demanda';
import { Verificacoes } from './Pendencias';
import { Quadros } from './Quadros';
import { useProjeto } from './useProjeto';

const ABAS = { demanda: 'Cargas e demanda', quadros: 'Quadros', verificacoes: 'Verificações' };
type Aba = keyof typeof ABAS;

export function Projeto({ aberto, estudo, catalogo, largo, aoEnviar }: {
  aberto: EstudoAberto; estudo: EstudoQuadros; catalogo: Cabo[]; largo: boolean; aoEnviar: () => void;
}) {
  const { resultado, editar } = useProjeto(aberto, estudo);
  const { projeto } = estudo;
  const [aba, definirAba] = useState<Aba>('demanda');
  const [quadroEscolhido, definirQuadro] = useState('');
  const [detalhado, definirDetalhado] = useState<string | null>(null);
  // O escolhido pode ter sido excluído.
  const quadroId = projeto.quadros.some((q) => q.id === quadroEscolhido) ? quadroEscolhido : projeto.quadros[0].id;
  const pendencias = resultado.pendencias.length;
  const situacao = resultado.atende ? { classe: 'atende', texto: 'ATENDE' }
    : pendencias ? { classe: 'pendente', texto: pendencias === 1 ? '1 pendência' : `${pendencias} pendências` }
      : { classe: 'sem', texto: 'Sem resultado' };

  function escolherQuadro(id: string) {
    definirQuadro(id);
    definirDetalhado(null);
  }

  function irPara(alvoId: string | null) {
    if (alvoId === null) return definirAba('demanda');
    definirAba('quadros');
    definirQuadro(projeto.circuitos.find((c) => c.id === alvoId)?.quadroId ?? alvoId);
    definirDetalhado(alvoId);
  }

  const meta = (nome: keyof Meta, rotulo: string) => (
    <Campo rotulo={rotulo} valor={estudo[nome]} aoMudar={(v) => aberto.mudarMeta({ [nome]: v })} />
  );

  return (
    <section className="pagina projeto">
      {largo ? (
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
      <div className="abas" role="group" aria-label="Partes do projeto">
        {(Object.keys(ABAS) as Aba[]).map((a) => (
          <button key={a} type="button" aria-pressed={a === aba} onClick={() => definirAba(a)}>{ABAS[a]}</button>
        ))}
      </div>

      {aba === 'demanda' && (largo
        ? <Demanda estudo={estudo} resultado={resultado} editar={editar} />
        : <ConsultaDaDemanda estudo={estudo} resultado={resultado} />)}
      {aba === 'quadros' && (largo ? (
        <Quadros estudo={estudo} resultado={resultado} catalogo={catalogo} editar={editar} quadroId={quadroId}
          aoEscolher={escolherQuadro} detalhado={detalhado} aoDetalhar={definirDetalhado} />
      ) : <ConsultaDosQuadros estudo={estudo} resultado={resultado} quadroId={quadroId} aoEscolher={escolherQuadro} />)}
      {aba === 'verificacoes' && <Verificacoes projeto={projeto} resultado={resultado} aoIr={largo ? irPara : undefined} />}
    </section>
  );
}
