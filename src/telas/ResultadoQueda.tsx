import { curva, menorSecaoDaFamilia } from '../modulos/queda-tensao/calculo';
import type { Estudo } from '../estudos/tipos';
import { detalharDivergencias, type Divergencia } from '../estudos/estudos';
import { normalizarRevisao } from '../nucleo/nomes';
import { numeroDoPasso, paraCampo, sufixoDaUnidade } from '../nucleo/numeros';
import * as formato from '../modulos/queda-tensao/formato';
import type { Cabo } from '../nucleo/tipos';
import { avaliar, type Avaliacao, type Campos } from './campos';
import { GraficoQueda } from './GraficoQueda';

// O número principal: aparece uma vez, sempre à vista.
export function Destaque({ avaliacao, situacao, aoSalvar, aoEnviar }: {
  avaliacao: Avaliacao; situacao: string; aoSalvar: () => void; aoEnviar: () => void;
}) {
  const r = avaliacao.resultado;
  const elevacao = r !== null && r.quedaV < 0;
  const classe = r ? (r.atende ? 'destaque atende' : 'destaque nao-atende') : 'destaque';
  return (
    <section className={classe} aria-label="Resultado">
      {r ? (
        <div className="leitura" role="status">
          <span className="rotulo">{elevacao ? 'Elevação' : 'Queda'}</span>
          <strong>{formato.quedaDe(r.quedaPct, avaliacao.entrada.limitePct)}</strong>
          <span>{formato.volts(Math.abs(r.quedaV))}</span>
          <span className="veredito">{formato.situacao(r)}</span>
        </div>
      ) : (
        <p className="sem-resultado">Sem resultado: complete as entradas.</p>
      )}
      <div className="botoes">
        <button type="button" onClick={aoSalvar}>Salvar</button>
        <button type="button" className="principal" onClick={aoEnviar}>Enviar</button>
        <span className="situacao" aria-live="polite">{situacao}</span>
      </div>
    </section>
  );
}

function MenorSecao({ avaliacao, catalogo }: { avaliacao: Extract<Avaliacao, { erros: null }>; catalogo: Cabo[] }) {
  const menor = menorSecaoDaFamilia(avaliacao.entrada, catalogo);
  if (menor === undefined) {
    return <p className="ajuda">Menor seção: não há família de cabos no catálogo para comparar com este cabo.</p>;
  }
  if (!menor) {
    return <p className="aviso">Nenhuma seção desta família atende ao critério de queda de tensão.</p>;
  }
  return (
    <div className="menor-secao">
      <p>
        <span>Menor seção pelo critério de queda: </span>
        <strong>{paraCampo(menor.secao)} mm²</strong>
      </p>
      <p className="aviso">{formato.AVISO_CRITERIO}</p>
    </div>
  );
}

type Props = {
  estudo: Estudo; cenarioId: string; campos: Record<string, Campos>; catalogo: Cabo[];
  comparar: boolean; // no celular, só o cenário aberto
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
export function ResultadoQueda({ estudo, cenarioId, campos, catalogo, comparar }: Props) {
  const avaliacao = avaliar(campos[cenarioId], catalogo.length > 0);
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

  if (!avaliacao.resultado) {
    return (
      <div className="detalhes">
        {avisos}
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
      <MenorSecao avaliacao={avaliacao} catalogo={catalogo} />

      <h3>Gráfico</h3>
      <GraficoQueda series={series} limitePct={entrada.limitePct} />
      {limitesDiferentes && (
        <p className="ajuda">Os cenários têm limites diferentes; a linha mostra o do cenário aberto.</p>
      )}

      <h3>Memória de cálculo</h3>
      <ol className="memoria">
        {r.passos.map((p) => (
          <li key={p.titulo}>
            <h4>{p.titulo}</h4>
            <code>{p.formula}</code>
            <code>{p.substituicao}</code>
            <code className="valor">= {numeroDoPasso(p)}{sufixoDaUnidade(p.unidade)}</code>
            {p.referencia && <span className="ajuda">Referência: {p.referencia}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
