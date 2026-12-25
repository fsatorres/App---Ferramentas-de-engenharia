import { useMemo } from 'react';
import { curva, menorSecaoDaFamilia, secaoMinima, type Entrada, type Resultado } from '../modulos/queda-tensao/calculo';
import type { EstudoQueda } from '../estudos/tipos';
import { detalharDivergencias, type Divergencia } from '../estudos/emissao';
import { normalizarRevisao } from '../nucleo/nomes';
import { numeroDoPasso, paraCampo, sufixoDaUnidade } from '../nucleo/numeros';
import * as formato from '../modulos/queda-tensao/formato';
import type { Cabo, Passo } from '../nucleo/tipos';
import { avaliar, escolhaDoCabo, type Avaliacao, type Campos } from './campos';
import { avisoDe, avisosDaInstalacao } from './camposInstalacao';
import { GraficoQueda } from './GraficoQueda';

// O número principal: aparece uma vez, sempre à vista.
export function Destaque({ avaliacao, situacao, aoSalvar, aoEnviar, aoIrParaORelatorio }: {
  avaliacao: Avaliacao; situacao: string; aoSalvar: () => void; aoEnviar: () => void; aoIrParaORelatorio?: () => void;
}) {
  const r = avaliacao.resultado;
  const elevacao = r !== null && r.quedaV < 0;
  const classe = r ? (r.atende ? 'destaque atende' : 'destaque nao-atende') : 'destaque';
  return (
    <section className={classe} aria-label="Resultado">
      {r ? (
        <div role="status">
          {r.ampacidade && (
            <div className="geral">
              <span className="rotulo">Situação geral</span>{' '}
              <span className="veredito">{formato.situacao(r)}</span>
            </div>
          )}
          <div className="leitura">
            <span className="rotulo">{elevacao ? 'Elevação' : 'Queda'}</span>{' '}
            <strong>{formato.quedaDe(r.quedaPct, avaliacao.entrada.limitePct)}</strong>{' '}
            <span>{formato.volts(Math.abs(r.quedaV))}</span>{' '}
            {r.ampacidade ? <Veredito atende={r.atendeQueda} /> : <span className="veredito">{formato.situacao(r)}</span>}
          </div>
          {r.ampacidade && (
            <div className="leitura">
              <span className="rotulo">Ampacidade</span>{' '}
              <span className="valores">{formato.correnteECapacidade(r.corrente, r.ampacidade.iz)}</span>{' '}
              <Veredito atende={r.ampacidade.atende} />
            </div>
          )}
        </div>
      ) : (
        <p className="sem-resultado">Sem resultado: complete as entradas.</p>
      )}
      <div className="botoes">
        <button type="button" onClick={aoSalvar}>Salvar</button>
        <button type="button" className="principal" onClick={aoEnviar}>Enviar</button>
        {aoIrParaORelatorio && <button type="button" onClick={aoIrParaORelatorio}>Ir para o relatório</button>}
        <span className="situacao" aria-live="polite">{situacao}</span>
      </div>
    </section>
  );
}

export const Memoria = ({ passos }: { passos: Passo[] }) => (
  <ol className="memoria">
    {passos.map((p) => (
      <li key={p.titulo}>
        <h4>{p.titulo}</h4>
        <code>{p.formula}</code>
        <code>{p.substituicao}</code>
        <code className="valor">= {numeroDoPasso(p)}{sufixoDaUnidade(p.unidade)}</code>
        {p.comparacao && <span className="ajuda">{p.comparacao}</span>}
        {p.referencia && <span className="ajuda">Referência: {p.referencia}</span>}
      </li>
    ))}
  </ol>
);

// A situação de um critério; a geral vem acima, com o seu nome.
const Veredito = ({ atende }: { atende: boolean }) => (
  <span className={atende ? 'criterio sim' : 'criterio nao'}>{formato.veredito(atende)}</span>
);

const SEM_FAMILIA = 'Menor seção: não há família de cabos no catálogo para comparar com este cabo.';

// Pelos dois critérios; `aoUsar` só troca o cabo.
function SecaoPelosDois({ entrada, resultado, catalogo, aoUsar }: {
  entrada: Entrada; resultado: Resultado; catalogo: Cabo[]; aoUsar: (cabo: Cabo) => void;
}) {
  const minima = useMemo(() => secaoMinima(entrada, catalogo), [entrada, catalogo]);
  if (!minima) return <p className="ajuda">{SEM_FAMILIA}</p>;
  const { cabo, porQueda, porAmpacidade } = minima;
  const elevacao = formato.temElevacao(resultado);
  const secao = (c: Cabo | null) => (c ? formato.secaoIndicada(c.secao, entrada.condutoresPorFase) : 'nenhuma');
  return (
    <div className="menor-secao">
      {cabo
        ? <p>Seção mínima: <strong>{secao(cabo)}</strong>, {formato.definida(minima, elevacao)}</p>
        : <p className="aviso">{formato.nenhumaSecao(minima, elevacao)}</p>}
      <p className="ajuda">
        {elevacao ? 'Pela queda ou elevação de tensão' : 'Pela queda de tensão'}: {secao(porQueda)}. Pela
        ampacidade: {secao(porAmpacidade)}.
      </p>
      {cabo && (cabo.secao !== entrada.cabo.secao || !resultado.atende) && (
        <button type="button" onClick={() => aoUsar(cabo)}>Usar {paraCampo(cabo.secao)} mm²</button>
      )}
    </div>
  );
}

function MenorSecao({ avaliacao, catalogo }: { avaliacao: Extract<Avaliacao, { erros: null }>; catalogo: Cabo[] }) {
  const menor = menorSecaoDaFamilia(avaliacao.entrada, catalogo);
  if (menor === undefined) {
    return <p className="ajuda">{SEM_FAMILIA}</p>;
  }
  if (!menor) {
    return <p className="aviso">Nenhuma seção desta família atende ao critério de queda de tensão.</p>;
  }
  return (
    <div className="menor-secao">
      <p>
        <span>Menor seção pelo critério de queda: </span>
        <strong>{formato.secaoIndicada(menor.secao, avaliacao.entrada.condutoresPorFase)}</strong>
      </p>
      <p className="aviso">{formato.AVISO_CRITERIO}</p>
    </div>
  );
}

type Props = {
  estudo: EstudoQueda; cenarioId: string; campos: Record<string, Campos>; catalogo: Cabo[];
  comparar: boolean; // no celular, só o cenário aberto
  aoMudar: (mudanca: Campos) => void;
};

function textoDaDivergencia({ resultado, limite, situacao }: Divergencia, cenario: string, revisao: string): string {
  const emitido = `do emitido na revisão ${revisao}`;
  const mudanca = limite && `era ${formato.limite(limite.emitido)}, agora é ${formato.limite(limite.atual)}`;
  const virada = situacao
    ? ` A situação passou de ${formato.veredito(situacao.emitida)} para ${formato.veredito(situacao.atual)}.` : '';
  if (resultado && limite) return `O resultado e o limite do ${cenario} diferem ${emitido}: o limite ${mudanca}.${virada}`;
  if (limite) return `O limite do ${cenario} difere ${emitido}: ${mudanca}.${virada}`;
  return `O resultado do ${cenario} difere ${emitido}.${virada}`;
}

// Detalhes do cenário aberto: números complementares, gráfico e memória de cálculo.
export function ResultadoQueda({ estudo, cenarioId, campos, catalogo, comparar, aoMudar }: Props) {
  const aberto = campos[cenarioId];
  const temCatalogo = catalogo.length > 0;
  // A mesma entrada enquanto nada muda: a seção mínima percorre o catálogo todo.
  const avaliacao = useMemo(() => avaliar(aberto, temCatalogo), [aberto, temCatalogo]);
  const emissao = estudo.emissoes.at(-1);
  const avisos = detalharDivergencias(estudo).map((d) => {
    const indice = estudo.cenarios.findIndex((c) => c.id === d.cenarioId);
    const cenario = formato.citarCenario(formato.nomeDoCenario(estudo.cenarios, indice));
    return (
      <p className="aviso" role="status" key={d.cenarioId}>
        {textoDaDivergencia(d, cenario, normalizarRevisao(emissao!.revisao))}
      </p>
    );
  });

  const textosDaInstalacao = avisosDaInstalacao(aberto).map((campo) => avisoDe(campo, aberto));
  const daInstalacao = textosDaInstalacao.map((texto) => <p className="aviso" key={texto}>{texto}</p>);

  if (!avaliacao.resultado) {
    return (
      <div className="detalhes">
        {avisos}
        {daInstalacao}
        <h3>O que falta corrigir</h3>
        <ul className="pendencias">
          {Object.entries(avaliacao.erros).map(([nome, mensagem]) => <li key={nome}>{mensagem}</li>)}
        </ul>
      </div>
    );
  }

  const { resultado: r, entrada } = avaliacao;
  const noGrafico = estudo.cenarios.filter((c) => comparar || c.id === cenarioId);
  const series = noGrafico.flatMap((c) => {
    const e = avaliar(campos[c.id]).entrada;
    return e ? [{ nome: formato.nomeDoCenario(estudo.cenarios, estudo.cenarios.indexOf(c)), pontos: curva(e) }] : [];
  });
  const limitesDiferentes = noGrafico.some((c) => {
    const e = avaliar(campos[c.id]).entrada;
    return e !== null && e.limitePct !== entrada.limitePct;
  });

  return (
    <div className="detalhes">
      {avisos}
      {daInstalacao}
      <dl className="numeros">
        <div><dt>Tensão na carga</dt><dd>{formato.volts(r.tensaoCarga)}</dd></div>
        <div><dt>Corrente</dt><dd>{formato.amperes(r.corrente)}</dd></div>
        <div><dt>Limite</dt><dd>{formato.limite(entrada.limitePct)}</dd></div>
        {r.comprimentoMax !== null && (
          <div><dt>Comprimento máximo</dt><dd>{formato.metros(r.comprimentoMax)}</dd></div>
        )}
      </dl>
      {r.comprimentoMax === null && (
        <p className="ajuda">Comprimento máximo não se aplica: não há queda de tensão neste caso.</p>
      )}
      {entrada.instalacao ? (
        <SecaoPelosDois entrada={entrada} resultado={r} catalogo={catalogo} aoUsar={(cabo) => aoMudar(escolhaDoCabo(cabo))} />
      ) : <MenorSecao avaliacao={avaliacao} catalogo={catalogo} />}
      {[...formato.avisosDoCalculo(entrada, r), ...(r.ampacidade ? [formato.AVISO_INSTALACAO] : [])]
        .filter((texto) => !textosDaInstalacao.includes(texto))
        .map((texto) => <p className="aviso" key={texto}>{texto}</p>)}
      {(entrada.instalacao?.circuitos ?? 1) > 1 && <p className="ajuda">{formato.PREMISSA_DO_GRUPO}</p>}

      <h3>Gráfico</h3>
      <GraficoQueda series={series} limitePct={entrada.limitePct} />
      {limitesDiferentes && (
        <p className="ajuda">Os cenários têm limites diferentes; a linha mostra o do cenário aberto.</p>
      )}

      <h3>Memória de cálculo</h3>
      <Memoria passos={r.passos} />
    </div>
  );
}
