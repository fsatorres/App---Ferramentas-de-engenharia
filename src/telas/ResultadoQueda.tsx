import { curva, menorSecao } from '../modulos/queda-tensao/calculo';
import type { Estudo } from '../estudos/tipos';
import { divergencias } from '../estudos/estudos';
import { formatar, paraCampo } from '../nucleo/numeros';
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
          <strong>{formatar(Math.abs(r.quedaPct), 2)}%</strong>
          <span>{formatar(Math.abs(r.quedaV), 2)} V</span>
          <span className="veredito">{r.atende ? 'ATENDE' : 'NÃO ATENDE'}</span>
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

const casas = (unidade: string) => (unidade === 'Ω/km' ? 4 : 2);

function MenorSecao({ avaliacao, catalogo }: { avaliacao: Extract<Avaliacao, { erros: null }>; catalogo: Cabo[] }) {
  const { cabo } = avaliacao.entrada;
  const familia = cabo.origem !== '' && catalogo.some((c) => c.origem === cabo.origem
    && c.material === cabo.material && c.isolacao === cabo.isolacao && c.arranjo === cabo.arranjo);
  if (!familia) {
    return <p className="ajuda">Menor seção: não há família de cabos no catálogo para comparar com este cabo.</p>;
  }
  const menor = menorSecao(avaliacao.entrada, catalogo);
  if (!menor) {
    return <p className="aviso">Nenhuma seção desta família atende ao critério de queda de tensão.</p>;
  }
  return (
    <div className="menor-secao">
      <p>
        <span>Menor seção pelo critério de queda: </span>
        <strong>{paraCampo(menor.secao)} mm²</strong>
      </p>
      <p className="aviso">Atende somente ao critério de queda de tensão. Verifique ampacidade e proteção.</p>
    </div>
  );
}

type Props = {
  estudo: Estudo; cenarioId: string; campos: Record<string, Campos>; catalogo: Cabo[];
  comparar: boolean; // no celular, só o cenário aberto
};

// Detalhes do cenário aberto: números complementares, gráfico e memória de cálculo.
export function ResultadoQueda({ estudo, cenarioId, campos, catalogo, comparar }: Props) {
  const avaliacao = avaliar(campos[cenarioId], catalogo.length > 0);
  const divergentes = divergencias(estudo);
  const emissao = estudo.emissoes.at(-1);
  const avisos = estudo.cenarios.filter((c) => divergentes.includes(c.id)).map((c) => (
    <p className="aviso" role="status" key={c.id}>
      O resultado do cenário “{c.nome}” difere do emitido na revisão {emissao!.revisao}.
    </p>
  ));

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
    return e ? [{ nome: c.nome, pontos: curva(e) }] : [];
  });
  const limitesDiferentes = noGrafico.some((c) => {
    const e = avaliar(campos[c.id]).entrada;
    return e !== null && e.limitePct !== entrada.limitePct;
  });

  return (
    <div className="detalhes">
      {avisos}
      <dl className="numeros">
        <div><dt>Tensão na carga</dt><dd>{formatar(r.tensaoCarga, 2)} V</dd></div>
        <div><dt>Corrente</dt><dd>{formatar(r.corrente, 2)} A</dd></div>
        <div><dt>Limite</dt><dd>{paraCampo(entrada.limitePct)}%</dd></div>
        {r.comprimentoMax !== null && (
          <div><dt>Comprimento máximo</dt><dd>{formatar(r.comprimentoMax, 1)} m</dd></div>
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
            <code className="valor">= {formatar(p.valor, casas(p.unidade))} {p.unidade}</code>
            {p.referencia && <span className="ajuda">Referência: {p.referencia}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
