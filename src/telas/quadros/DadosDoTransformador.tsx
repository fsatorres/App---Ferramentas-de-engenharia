// O transformador antes de um quadro ou antes da carga de um circuito: os dados da placa e o que sai deles. Sem
// `editar`, só se consulta (celular), e os dois trechos vêm junto.
import { useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import {
  QUEDA_TOTAL, type ResultadoCircuito, type ResultadoProjeto, type ResultadoQuadro, type ResultadoTrafo, type ResultadoTrecho,
} from '../../modulos/quadros/calculo';
import {
  alvoDoSecundario, alvoDoTrafo, desdeOSecundario, tensaoDaCarga, tensoesDaEntrada, tensoesDoQuadro, type Circuito, type LigacaoDaCarga,
  type Projeto, type Quadro, type TrafoDaCarga, type Transformador, type Trecho,
} from '../../modulos/quadros/projeto';
import {
  casas, limiteDoConjunto, motivoDoConjunto, porFase, situacaoDoTransformador, situacaoNoAlimentador, tensaoDaEntrada, tensaoDoBarramento, tensoesDoCircuito,
} from '../../modulos/quadros/resumo';
import { entradaDoTrafo } from '../../modulos/quadros/trafoDoCircuito';
import { formatar, formatarContraLimite, paraCampo } from '../../nucleo/numeros';
import { Campo, Selecao } from '../Campo';
import { AvisoDoCircuito, useAvisos } from './avisos';
import { escreverNoTrafo, mudarTrafo, PRONTAS, type CampoDoTrafo } from './edicao';
import { CampoNumero } from './Entradas';
import type { Editar } from './useProjeto';

const TIPOS: Record<Transformador['tipo'], string> = { isolador: 'Isolador', auto: 'Autotransformador' };
const LIGACOES: Record<LigacaoDaCarga, string> = {
  'triangulo-estrela': 'Triângulo-estrela', 'estrela-estrela': 'Estrela-estrela', monofasico: 'Monofásico',
};
const DO_QUADRO: LigacaoDaCarga[] = ['triangulo-estrela', 'estrela-estrela'];

const escrito = (v: number | null, unidade: string) => (v === null ? '–' : `${paraCampo(v)} ${unidade}`);
const par = (linha: number | null, fase: number | null) => (linha === null || fase === null ? '–' : `${paraCampo(linha)}/${paraCampo(fase)} V`);

function Resultado({ trafo, entrada, saida, reprovacao }: { trafo: ResultadoTrafo; entrada: string; saida: string; reprovacao?: string }) {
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
      {reprovacao && <p className="alerta">{reprovacao}</p>}
      {trafo.pendencias.length > 0 && (
        <div className="alerta" role="status"><ul>{trafo.pendencias.map((m) => <li key={m}>{m}</li>)}</ul></div>
      )}
      {trafo.avisos.map((m) => <p className="aviso" key={m}>{m}</p>)}
    </div>
  );
}

function Placa({ dono, estudo, editar }: { dono: Quadro | Circuito; estudo: EstudoQuadros; editar: Editar }) {
  const { id } = dono;
  const t = dono.transformador! as Transformador | TrafoDaCarga;
  const deCircuito = 'cargas' in dono;
  const monofasico = t.ligacao === 'monofasico';
  const rascunhos = estudo.rascunhos[alvoDoTrafo(id)];
  const [outra, definirOutra] = useState(false);
  const { trocarLigacao, trocarTipo } = useAvisos();
  const atual = `${t.tensaoLinha}/${t.tensaoFase}`;
  const digitando = rascunhos?.tensaoLinha !== undefined || rascunhos?.tensaoFase !== undefined;
  // No circuito, a tensão começa por escolher.
  const porEscolher = deCircuito && t.tensaoLinha === null && t.tensaoFase === null && !outra && !digitando;
  const livre = !porEscolher && (outra || !PRONTAS.includes(atual) || digitando);
  // O autotransformador não é ligado em triângulo.
  const ligacoes = (deCircuito ? Object.keys(LIGACOES) as LigacaoDaCarga[] : DO_QUADRO)
    .filter((l) => !(deCircuito && t.tipo === 'auto' && l === 'triangulo-estrela' && t.ligacao !== l));
  const numero = (campo: CampoDoTrafo, rotulo: string, unidade: string) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} valor={t[campo]} rascunho={rascunhos?.[campo]}
      aoEscrever={(texto) => editar(escreverNoTrafo(id, campo, texto))} />
  );
  return (
    <div className="formulario">
      <div className="grade">
        <Campo rotulo="Nome do transformador" valor={t.nome} aoMudar={(nome) => editar(mudarTrafo(id, { nome }))} />
        <Selecao rotulo="Tipo" valor={t.tipo} opcoes={Object.entries(TIPOS)}
          aoMudar={(tipo) => trocarTipo(id, tipo as Transformador['tipo'])} />
        {!monofasico && (
          <Selecao rotulo="Tensão do secundário" valor={porEscolher ? '' : livre ? 'outra' : atual}
            opcoes={[...(porEscolher ? [['', 'Escolha…'] as [string, string]] : []),
              ...PRONTAS.map((x): [string, string] => [x, `${x} V`]), ['outra', 'Outra']]}
            aoMudar={(v) => {
              definirOutra(v === 'outra');
              if (v === 'outra' || !v) return;
              const [linha, fase] = v.split('/');
              editar(escreverNoTrafo(id, 'tensaoLinha', linha));
              editar(escreverNoTrafo(id, 'tensaoFase', fase));
            }} />
        )}
        <Selecao rotulo="Ligação" valor={t.ligacao} disabled={!deCircuito && t.tipo === 'auto' && t.ligacao === 'estrela-estrela'}
          opcoes={ligacoes.map((l): [string, string] => [l, LIGACOES[l]])}
          aoMudar={(ligacao) => trocarLigacao(id, ligacao as LigacaoDaCarga)} />
        {deCircuito && <div className="linha-inteira"><AvisoDoCircuito id={id} lugar="ligacao" /></div>}
        {monofasico && numero('tensaoLinha', 'Tensão depois do transformador', 'V')}
        {!monofasico && livre && numero('tensaoLinha', 'Tensão de linha do secundário', 'V')}
        {!monofasico && livre && numero('tensaoFase', 'Tensão de fase do secundário', 'V')}
        {numero('potencia', 'Potência', 'kVA')}
        {numero('impedancia', 'Impedância', '%')}
        {numero('perdasVazio', 'Perdas em vazio', 'W')}
        {numero('perdasTotais', 'Perdas totais', 'W')}
      </div>
    </div>
  );
}

// Um trecho em poucas linhas, para a consulta.
function ResumoDoTrecho({ titulo, trecho, r, alimentador, porTerminar, projeto, desde, eletroduto, motivo = [] }: {
  titulo: string; trecho: Trecho; r: ResultadoTrecho; alimentador: ResultadoQuadro | ResultadoCircuito; porTerminar: boolean; projeto: Projeto;
  desde: string; // de onde se conta a acumulada, quando não é da origem
  eletroduto?: boolean; motivo?: string[]; // no circuito: o eletroduto de cada trecho e a reprovação do conjunto
}) {
  const d = r.dimensionado;
  const situacao = situacaoNoAlimentador(projeto, alimentador, r);
  return (
    <div className="formulario">
      <div className="cabecalho">
        <strong>{titulo}</strong>
        <span className={`situacao-trecho ${situacao.classe}`}>{situacao.texto}</span>
      </div>
      <span className="ajuda">
        comprimento {escrito(porTerminar ? null : trecho.comprimento, 'm')}
        {eletroduto && ` · eletroduto ${trecho.eletroduto.trim() || '–'}`}
        {d && ` · ${porFase(trecho, d.secao)} mm² · disjuntor ${paraCampo(d.in)} A · corrente ${formatar(r.ib, 2)} A · neutro `
          + `${d.neutro === null ? '–' : `${porFase(trecho, d.neutro)} mm²`} · terra ${porFase(trecho, d.terra)} mm² · queda `
          + `${eletroduto && d.calculo.faseNeutro ? '(fase-neutro) ' : ''}${formatar(r.quedaPct, 2)}%`}
        {d && r.quedaAcumuladaPct ? `, acumulada ${formatar(r.quedaAcumuladaPct, 2)}%${desde}` : ''}
      </span>
      {[...r.pendencias, ...motivo].map((m) => <span key={m} className="erro">{m}</span>)}
      {r.avisos.map((m) => <span key={m} className="ajuda">{m}</span>)}
    </div>
  );
}

// A queda do circuito: os três pedaços, o total contra o limite do circuito terminal e a acumulada até a carga.
function QuedaDoCircuito({ circuito: c, projeto, r }: { circuito: Circuito; projeto: Projeto; r: ResultadoCircuito }) {
  const pct = (calculada: unknown, v: number) => (calculada ? `${formatar(v, 2)}%` : '–');
  const depois = r.secundario!;
  const total = QUEDA_TOTAL[projeto.origem];
  const limite = limiteDoConjunto(projeto, r, r.quedaTotalPct);
  return (
    <section className="queda-do-circuito" aria-label="Queda de tensão do circuito">
      <strong>Queda de tensão do circuito</strong>
      <dl className="numeros">
        <div><dt>Do quadro ao transformador</dt><dd>{pct(r.dimensionado, r.quedaPct)}</dd></div>
        <div><dt>Transformador (interna)</dt><dd>{pct(r.trafo!.carregamentoPct > 0, r.trafo!.quedaPct)}</dd></div>
        <div><dt>Do transformador à carga</dt><dd>{pct(depois.dimensionado, depois.quedaPct)}</dd></div>
        <div>
          <dt>Total do circuito ({limite.texto})</dt>
          <dd>{r.quedaTotalPct === undefined ? '–' : `${limite.total}%`}</dd>
        </div>
        <div>
          <dt>Acumulada até a carga (limite {total}%){desdeOSecundario(projeto, c.quadroId)}</dt>
          <dd>{depois.dimensionado && depois.quedaAcumuladaPct ? `${formatarContraLimite(depois.quedaAcumuladaPct, total)}%` : '–'}</dd>
        </div>
      </dl>
    </section>
  );
}

export function DadosDoTransformador({ dono, estudo, resultado, editar }: {
  dono: Quadro | Circuito; estudo: EstudoQuadros; resultado: ResultadoProjeto; editar?: Editar;
}) {
  const { projeto } = estudo;
  const { rascunhos } = estudo;
  const { id } = dono;
  const t = dono.transformador! as Transformador | TrafoDaCarga;
  const circuito = 'cargas' in dono ? dono : null;
  const r = circuito ? resultado.circuitos[id] : resultado.quadros[id];
  const { antes, depois } = circuito ? tensoesDoCircuito(projeto, circuito, rascunhos)
    : { antes: tensaoDaEntrada(projeto, id, rascunhos), depois: tensaoDoBarramento(projeto, id, rascunhos) };
  const primario = () => {
    if (antes === '– V') return par(null, null);
    if (!circuito) {
      const entrada = tensoesDaEntrada(projeto, id);
      return par(entrada?.linha ?? null, entrada?.fase ?? null);
    }
    const quadro = tensoesDoQuadro(projeto, circuito.quadroId)!;
    if (t.ligacao === 'monofasico') return `${paraCampo(entradaDoTrafo(circuito, quadro).linha)} V`;
    return par(quadro.linha, quadro.fase);
  };
  // Na consulta, o campo com texto por terminar mostra “–”, nunca o último valor gravado.
  const daPlaca = (campo: CampoDoTrafo) => (rascunhos[alvoDoTrafo(id)]?.[campo] !== undefined ? null : t[campo]);
  const secundario = () => {
    if (t.ligacao !== 'monofasico') return par(daPlaca('tensaoLinha'), daPlaca('tensaoFase'));
    const v = daPlaca('tensaoLinha');
    return circuito && tensaoDaCarga(projeto, circuito) && v !== null ? `${paraCampo(v)} V` : '–';
  };
  const semComprimento = (alvo: string) => rascunhos[alvo]?.comprimento !== undefined;
  // A queda acumulada na saída acima do total não está nas pendências dele: a situação a diz. O do quadro fica como era.
  const situacao = circuito && situacaoDoTransformador(projeto, resultado, id, rascunhos).texto;
  const calculo = (
    <Resultado trafo={r.trafo!} entrada={antes} saida={depois} reprovacao={situacao?.startsWith('NÃO ATENDE:') ? situacao : undefined} />
  );
  const queda = circuito && <QuedaDoCircuito circuito={circuito} projeto={projeto} r={r as ResultadoCircuito} />;
  const resumo = (titulo: string, alvo: string, trecho: Trecho, rt: ResultadoTrecho, desde: string) => (
    <ResumoDoTrecho titulo={titulo} trecho={trecho} r={rt} alimentador={r} porTerminar={semComprimento(alvo)} projeto={projeto} desde={desde}
      eletroduto={Boolean(circuito)} motivo={circuito ? motivoDoConjunto(r as ResultadoCircuito, rt) : []} />
  );
  return (
    <fieldset>
      <legend>Transformador antes {circuito ? 'da carga' : 'do quadro'}{t.nome.trim() && `: ${t.nome.trim()}`}</legend>
      {editar ? (
        <>
          <div className="grade larga">
            <Placa dono={dono} estudo={estudo} editar={editar} />
            {calculo}
          </div>
          {queda}
        </>
      ) : (
        <>
          <dl className="numeros">
            <div><dt>Nome</dt><dd>{t.nome.trim() || '–'}</dd></div>
            <div><dt>Tipo</dt><dd>{TIPOS[t.tipo] ?? '–'}</dd></div>
            <div><dt>Ligação</dt><dd>{LIGACOES[t.ligacao] ?? '–'}</dd></div>
            <div><dt>Potência</dt><dd>{escrito(daPlaca('potencia'), 'kVA')}</dd></div>
            <div><dt>Primário</dt><dd>{primario()}</dd></div>
            <div><dt>Secundário</dt><dd>{secundario()}</dd></div>
            <div><dt>Impedância</dt><dd>{escrito(daPlaca('impedancia'), '%')}</dd></div>
            <div><dt>Perdas em vazio</dt><dd>{escrito(daPlaca('perdasVazio'), 'W')}</dd></div>
            <div><dt>Perdas totais</dt><dd>{escrito(daPlaca('perdasTotais'), 'W')}</dd></div>
          </dl>
          {calculo}
          {queda}
          {circuito ? (
            <>
              {resumo(`Do quadro ao transformador (${antes})`, id, circuito.trecho, r, desdeOSecundario(projeto, circuito.quadroId))}
              {resumo(`Do transformador à carga (${depois})`, alvoDoSecundario(id), t.secundario, r.secundario!, desdeOSecundario(projeto, circuito.quadroId))}
            </>
          ) : (
            <>
              {resumo(`Antes do transformador (${antes})`, id, (dono as Quadro).alimentador, r, desdeOSecundario(projeto, (dono as Quadro).paiId))}
              {resumo(`Depois do transformador (${depois})`, alvoDoSecundario(id), t.secundario, r.secundario!, desdeOSecundario(projeto, id))}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
