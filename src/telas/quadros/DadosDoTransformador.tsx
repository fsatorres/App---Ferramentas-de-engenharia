// O transformador antes de um quadro: os dados da placa e o que sai deles. Sem `editar`, só se consulta (celular),
// e os dois trechos vêm junto.
import { useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { ResultadoProjeto, ResultadoTrafo, ResultadoTrecho } from '../../modulos/quadros/calculo';
import { alvoDoTrafo, tensoesDaEntrada, type Projeto, type Quadro, type Transformador, type Trecho } from '../../modulos/quadros/projeto';
import { casas, porFase, situacaoDoTrecho, tensaoDaEntrada, tensaoDoBarramento } from '../../modulos/quadros/resumo';
import { formatar, paraCampo } from '../../nucleo/numeros';
import { Campo, Selecao } from '../Campo';
import { escolherTipoDoTrafo, escreverNoTrafo, mudarTrafo, type CampoDoTrafo } from './edicao';
import { CampoNumero } from './Entradas';
import type { Editar } from './useProjeto';

const PRONTAS = ['220/127', '380/220', '440/254'];
const TIPOS: Record<Transformador['tipo'], string> = { isolador: 'Isolador', auto: 'Autotransformador' };
const LIGACOES: Record<Transformador['ligacao'], string> = { 'triangulo-estrela': 'Triângulo-estrela', 'estrela-estrela': 'Estrela-estrela' };

const escrito = (v: number | null, unidade: string) => (v === null ? '–' : `${paraCampo(v)} ${unidade}`);
const par = (linha: number | null, fase: number | null) => (linha === null || fase === null ? '–' : `${paraCampo(linha)}/${paraCampo(fase)} V`);

function Resultado({ trafo, entrada, saida }: { trafo: ResultadoTrafo; entrada: string; saida: string }) {
  // Zero é o que não foi calculado; as perdas em vazio existem mesmo sem carga.
  const calculado = trafo.carregamentoPct > 0;
  const { kw, kvar } = trafo.perdas;
  return (
    <div className="formulario">
      <dl className="numeros">
        <div><dt>Carregamento</dt><dd>{calculado ? `${formatar(trafo.carregamentoPct, 1)}%` : '–'}</dd></div>
        <div><dt>Corrente nominal em {entrada}</dt><dd>{trafo.correnteNominalPrimario > 0 ? `${casas(trafo.correnteNominalPrimario)} A` : '–'}</dd></div>
        <div><dt>Corrente nominal em {saida}</dt><dd>{trafo.correnteNominalSecundario > 0 ? `${casas(trafo.correnteNominalSecundario)} A` : '–'}</dd></div>
        <div><dt>Perdas</dt><dd>{calculado || kw > 0 ? `${formatar(kw, 2)} kW e ${formatar(kvar, 2)} kvar` : '–'}</dd></div>
        <div><dt>Queda interna</dt><dd>{calculado ? `${formatar(trafo.quedaPct, 2)}%` : '–'}</dd></div>
      </dl>
      {trafo.pendencias.length > 0 && (
        <div className="alerta" role="status"><ul>{trafo.pendencias.map((m) => <li key={m}>{m}</li>)}</ul></div>
      )}
      {trafo.avisos.map((m) => <p className="aviso" key={m}>{m}</p>)}
    </div>
  );
}

function Placa({ quadro, estudo, editar }: { quadro: Quadro; estudo: EstudoQuadros; editar: Editar }) {
  const { id } = quadro;
  const t = quadro.transformador!;
  const rascunhos = estudo.rascunhos[alvoDoTrafo(id)];
  const [outra, definirOutra] = useState(false);
  const atual = `${t.tensaoLinha}/${t.tensaoFase}`;
  const livre = outra || !PRONTAS.includes(atual) || rascunhos?.tensaoLinha !== undefined || rascunhos?.tensaoFase !== undefined;
  const numero = (campo: CampoDoTrafo, rotulo: string, unidade: string) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} valor={t[campo]} rascunho={rascunhos?.[campo]}
      aoEscrever={(texto) => editar(escreverNoTrafo(id, campo, texto))} />
  );
  return (
    <div className="formulario">
      <div className="grade">
        <Campo rotulo="Nome do transformador" valor={t.nome} aoMudar={(nome) => editar(mudarTrafo(id, { nome }))} />
        <Selecao rotulo="Tipo" valor={t.tipo} opcoes={Object.entries(TIPOS)}
          aoMudar={(tipo) => editar(escolherTipoDoTrafo(id, tipo as Transformador['tipo']))} />
        <Selecao rotulo="Tensão do secundário" valor={livre ? 'outra' : atual}
          opcoes={[...PRONTAS.map((x): [string, string] => [x, `${x} V`]), ['outra', 'Outra']]}
          aoMudar={(v) => {
            definirOutra(v === 'outra');
            if (v === 'outra') return;
            const [linha, fase] = v.split('/');
            editar(escreverNoTrafo(id, 'tensaoLinha', linha));
            editar(escreverNoTrafo(id, 'tensaoFase', fase));
          }} />
        <Selecao rotulo="Ligação" valor={t.ligacao} disabled={t.tipo === 'auto' && t.ligacao === 'estrela-estrela'}
          opcoes={Object.entries(LIGACOES)} aoMudar={(ligacao) => editar(mudarTrafo(id, { ligacao: ligacao as Transformador['ligacao'] }))} />
        {livre && numero('tensaoLinha', 'Tensão de linha do secundário', 'V')}
        {livre && numero('tensaoFase', 'Tensão de fase do secundário', 'V')}
        {numero('potencia', 'Potência', 'kVA')}
        {numero('impedancia', 'Impedância', '%')}
        {numero('perdasVazio', 'Perdas em vazio', 'W')}
        {numero('perdasTotais', 'Perdas totais', 'W')}
      </div>
    </div>
  );
}

// Um trecho em poucas linhas, para a consulta.
function ResumoDoTrecho({ titulo, trecho, r, projeto }: { titulo: string; trecho: Trecho; r: ResultadoTrecho; projeto: Projeto }) {
  const d = r.dimensionado;
  const situacao = situacaoDoTrecho(projeto, r);
  return (
    <div className="formulario">
      <div className="cabecalho">
        <strong>{titulo}</strong>
        <span className={`situacao-trecho ${situacao.classe}`}>{situacao.texto}</span>
      </div>
      <span className="ajuda">
        comprimento {escrito(trecho.comprimento, 'm')}
        {d && ` · ${porFase(trecho, d.secao)} mm² · disjuntor ${paraCampo(d.in)} A · corrente ${formatar(r.ib, 2)} A · neutro `
          + `${d.neutro === null ? '–' : `${porFase(trecho, d.neutro)} mm²`} · terra ${porFase(trecho, d.terra)} mm² · queda ${formatar(r.quedaPct, 2)}%`}
        {d && r.quedaAcumuladaPct ? `, acumulada ${formatar(r.quedaAcumuladaPct, 2)}%` : ''}
      </span>
      {r.pendencias.map((m) => <span key={m} className="erro">{m}</span>)}
      {r.avisos.map((m) => <span key={m} className="ajuda">{m}</span>)}
    </div>
  );
}

export function DadosDoTransformador({ quadro, estudo, resultado, editar }: {
  quadro: Quadro; estudo: EstudoQuadros; resultado: ResultadoProjeto; editar?: Editar;
}) {
  const { projeto } = estudo;
  const { id } = quadro;
  const t = quadro.transformador!;
  const r = resultado.quadros[id];
  const antes = tensaoDaEntrada(projeto, id);
  const depois = tensaoDoBarramento(projeto, id);
  const entrada = tensoesDaEntrada(projeto, id);
  const calculo = <Resultado trafo={r.trafo!} entrada={antes} saida={depois} />;
  return (
    <fieldset>
      <legend>Transformador antes do quadro{t.nome.trim() && `: ${t.nome.trim()}`}</legend>
      {editar ? (
        <div className="grade larga">
          <Placa quadro={quadro} estudo={estudo} editar={editar} />
          {calculo}
        </div>
      ) : (
        <>
          <dl className="numeros">
            <div><dt>Nome</dt><dd>{t.nome.trim() || '–'}</dd></div>
            <div><dt>Tipo</dt><dd>{TIPOS[t.tipo] ?? '–'}</dd></div>
            <div><dt>Ligação</dt><dd>{LIGACOES[t.ligacao] ?? '–'}</dd></div>
            <div><dt>Potência</dt><dd>{escrito(t.potencia, 'kVA')}</dd></div>
            <div><dt>Primário</dt><dd>{par(entrada?.linha ?? null, entrada?.fase ?? null)}</dd></div>
            <div><dt>Secundário</dt><dd>{par(t.tensaoLinha, t.tensaoFase)}</dd></div>
            <div><dt>Impedância</dt><dd>{escrito(t.impedancia, '%')}</dd></div>
            <div><dt>Perdas em vazio</dt><dd>{escrito(t.perdasVazio, 'W')}</dd></div>
            <div><dt>Perdas totais</dt><dd>{escrito(t.perdasTotais, 'W')}</dd></div>
          </dl>
          {calculo}
          <ResumoDoTrecho titulo={`Antes do transformador (${antes})`} trecho={quadro.alimentador} r={r} projeto={projeto} />
          <ResumoDoTrecho titulo={`Depois do transformador (${depois})`} trecho={t.secundario} r={r.secundario!} projeto={projeto} />
        </>
      )}
    </fieldset>
  );
}
