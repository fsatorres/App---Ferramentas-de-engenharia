// As verificações de curto de um disjuntor e o que se ajusta nele: outra linha e valores próprios. Servem à aba do
// curto, ao detalhe do trecho e à consulta. Nenhuma conta aqui: tudo vem de `curto.ts`.
import { useMemo } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { textoDaCorrente, verificacoesDe, type CurtoNaLinha, type Verificacao } from '../../modulos/quadros/curto';
import { tensaoDaCarga, tensoesDaEntrada, tensoesDoQuadro, type Projeto } from '../../modulos/quadros/projeto';
import { sugerirSecoes, type Rascunhos } from '../../modulos/quadros/rascunhos';
import { paraCampo } from '../../nucleo/numeros';
import { Selecao } from '../Campo';
import { Memoria } from '../ResultadoQueda';
import { escolherLinha, escreverProprio, type CampoProprio } from './edicao';
import { CampoNumero } from './Entradas';
import type { Editar } from './useProjeto';

const VEREDITOS = { atende: 'ATENDE', 'nao-atende': 'NÃO ATENDE', pendente: 'PENDENTE' };
export const Veredito = ({ classe }: { classe: Verificacao['classe'] }) => <span className={`situacao-trecho ${classe}`}>{VEREDITOS[classe]}</span>;
// A pior das verificações da linha.
export const classeDoCurto = (x: CurtoNaLinha): Verificacao['classe'] =>
  (['nao-atende', 'pendente'] as const).find((c) => verificacoesDe(x).some((v) => v.classe === c)) ?? 'atende';

// A tensão entre fases onde está o disjuntor deste alvo, como o cálculo a toma.
function tensaoDoAlvo(p: Projeto, alvo: string): number | undefined {
  const [id, lado] = alvo.split(/:(secundario|geral)$/);
  const circuito = p.circuitos.find((c) => c.id === id);
  if (circuito) return (lado ? tensaoDaCarga(p, circuito) : tensoesDoQuadro(p, circuito.quadroId))?.linha;
  return (lado ? tensoesDoQuadro(p, id) : tensoesDaEntrada(p, id))?.linha;
}

function Numero({ rotulo, valor, tipo, casas }: { rotulo: string; valor: number | null; tipo?: string | null; casas?: number }) {
  return <div><dt>{rotulo}</dt><dd>{textoDaCorrente(valor, casas)}{tipo && <small> {tipo}</small>}</dd></div>;
}

const citacao = ({ nome, fonte }: NonNullable<CurtoNaLinha['linha']>) => `${nome.trim() || 'sem nome'}${fonte.trim() && ` (${fonte.trim()})`}`;

// Só o que o cálculo diz; `secoes`: as sugestões de seção, que só a linha aberta calcula.
export function ResumoDoCurto({ linha, secoes = [] }: { linha: CurtoNaLinha; secoes?: string[] }) {
  const sugestoes = [...linha.sugestoes, ...secoes];
  const verificacoes = ([['Interrupção', linha.interrupcao], ['Disparo', linha.disparo]] as const)
    .flatMap(([nome, v]) => (v ? [{ nome, ...v }] : []));
  return (
    <>
      <dl className="numeros">
        <Numero rotulo="Ik máxima no disjuntor" valor={linha.noInicio.maxima} tipo={linha.noInicio.tipo} casas={linha.casas?.maxima} />
        {linha.disparo && <Numero rotulo="Ik mínima no fim" valor={linha.minimaNoFim} tipo={linha.tipoDaMinima} casas={linha.casas?.minima} />}
      </dl>
      <ul className="verificacoes-do-curto">
        {verificacoes.map((v) => (
          <li key={v.nome}>
            <span><strong>{v.nome}</strong> <Veredito classe={v.classe} /></span>
            <span>{v.texto}</span>
          </li>
        ))}
      </ul>
      {sugestoes.length > 0 && <ul className="sugestoes" aria-label="O que resolve">{sugestoes.map((s) => <li key={s}>{s}</li>)}</ul>}
      {linha.linha && <p className="ajuda">Linha de disjuntores: {citacao(linha.linha)}</p>}
      {linha.avisos.map((m) => <p className="aviso" key={m}>{m}</p>)}
    </>
  );
}

// Cada seção experimentada refaz o cálculo: só para a linha aberta, e de novo só quando o projeto muda.
function ResumoComSecoes({ linha, projeto, rascunhos, alvo }: { linha: CurtoNaLinha; projeto: Projeto; rascunhos: Rascunhos; alvo: string }) {
  const pedir = linha.secaoASugerir === true;
  const secoes = useMemo(() => (pedir ? sugerirSecoes(projeto, rascunhos, alvo) : []), [pedir, projeto, rascunhos, alvo]);
  return <ResumoDoCurto linha={linha} secoes={secoes} />;
}

function AjustesDoDisjuntor({ alvo, linha, estudo, editar }: { alvo: string; linha: CurtoNaLinha; estudo: EstudoQuadros; editar: Editar }) {
  const { projeto } = estudo;
  const curto = projeto.curto!;
  const meu = curto.particulares[alvo] ?? {};
  const rascunhos = estudo.rascunhos[alvo];
  const tensao = tensaoDoAlvo(projeto, alvo);
  const soInterrupcao = !linha.disparo;
  const proprio = (campo: CampoProprio, rotulo: string, unidade: string, valor: number | undefined) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} valor={valor ?? null} zeroVazio={campo === 'ik' || campo === 'i2t'}
      rascunho={rascunhos?.[`curto:${campo}`]} aoEscrever={(t) => editar(escreverProprio(alvo, campo, t, tensao!))} />
  );
  return (
    <div className="ajustes-do-disjuntor">
      <Selecao rotulo="Linha de disjuntores" valor={meu.linhaId ?? ''} aoMudar={(id) => editar(escolherLinha(alvo, id))}
        opcoes={[
          ['', 'A primeira da lista que serve'],
          ...curto.disjuntores.map((x): [string, string] => [x.id, x.nome.trim() || 'Linha sem nome']),
          ...(meu.linhaId && !curto.disjuntores.some((x) => x.id === meu.linhaId) ? [[meu.linhaId, 'Linha que foi excluída'] as [string, string]] : []),
        ]} />
      {tensao !== undefined && (
        <>
          <p className="ajuda">
            Valores próprios deste disjuntor, no lugar dos da linha. Valem em {paraCampo(tensao)} V, a tensão onde ele está.
          </p>
          <div className="grade larga">
            {proprio('ka', 'Capacidade de interrupção própria', 'kA', meu.capacidade?.ka)}
            {!soInterrupcao && proprio('disparo', 'Disparo instantâneo próprio', 'A', meu.disparo)}
            {!soInterrupcao && proprio('i2t', 'I²t próprio', 'A²s', meu.energia?.i2t)}
            {!soInterrupcao && proprio('ik', 'Ik até onde vale o I²t', 'kA', meu.energia?.ik)}
          </div>
        </>
      )}
    </div>
  );
}

// A linha aberta: o resultado, com as sugestões de seção, e os ajustes.
export function LinhaAberta({ alvo, linha, estudo, editar }: { alvo: string; linha: CurtoNaLinha; estudo: EstudoQuadros; editar: Editar }) {
  return (
    <>
      <ResumoComSecoes linha={linha} projeto={estudo.projeto} rascunhos={estudo.rascunhos} alvo={alvo} />
      <AjustesDoDisjuntor key={alvo} alvo={alvo} linha={linha} estudo={estudo} editar={editar} />
    </>
  );
}

// No detalhe de um trecho: tudo aberto, com a memória.
export function BlocoDoCurto(props: { alvo: string; linha: CurtoNaLinha; estudo: EstudoQuadros; editar: Editar; titulo?: string }) {
  const { linha, titulo = 'Curto-circuito' } = props;
  const passos = verificacoesDe(linha).flatMap((v) => v.passos);
  return (
    <section className="curto-do-trecho" aria-label={titulo}>
      <h3>{titulo}</h3>
      <LinhaAberta {...props} />
      {passos.length > 0 && <details><summary>Memória do curto-circuito</summary><Memoria passos={passos} /></details>}
    </section>
  );
}
