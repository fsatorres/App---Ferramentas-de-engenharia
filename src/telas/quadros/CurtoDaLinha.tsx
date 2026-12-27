// As verificações de curto de um disjuntor, a especificação de compra e o que se escolhe nele: o kA, a linha de
// catálogo e o disparo próprio. Servem à aba do curto, ao detalhe do trecho e à consulta. Nenhuma conta aqui: tudo vem de `curto.ts`.
import { useMemo, useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { emKa, SERIE_DE_KA, textoDaCorrente, verificacoesDe, type CurtoNaLinha, type Verificacao } from '../../modulos/quadros/curto';
import { nomeDoAlvo, tensaoDaCarga, tensoesDaEntrada, tensoesDoQuadro, type Projeto, type Quadro } from '../../modulos/quadros/projeto';
import { sugerirSecoes, type Rascunhos } from '../../modulos/quadros/rascunhos';
import { paraCampo } from '../../nucleo/numeros';
import { Selecao } from '../Campo';
import { Dialogo } from '../Dialogo';
import { Memoria } from '../ResultadoQueda';
import { escolherKa, escolherLinha, escreverDisparo, retirarDaAnalise, temDadosDigitados } from './edicao';
import { CampoNumero } from './Entradas';
import { nomeDoCircuito, nomeDoQuadro } from './rotulos';
import type { Editar } from './useProjeto';

const VEREDITOS = { atende: 'ATENDE', 'nao-atende': 'NÃO ATENDE', pendente: 'PENDENTE' };
export const Veredito = ({ classe }: { classe: Verificacao['classe'] }) => <span className={`situacao-trecho ${classe}`}>{VEREDITOS[classe]}</span>;
// A pior das verificações da linha.
export const classeDoCurto = (x: CurtoNaLinha): Verificacao['classe'] =>
  (['nao-atende', 'pendente'] as const).find((c) => verificacoesDe(x).some((v) => v.classe === c)) ?? 'atende';

// Em kA, sem o arredondamento fazer um kA insuficiente parecer suficiente; `casas`: as que um motivo precisou a mais.
export const textoDoCurto = (ik: number | null, casas?: number) => (ik === null ? '–' : casas === undefined ? emKa(ik).texto : textoDaCorrente(ik, casas));

// A tensão entre fases onde está o disjuntor deste alvo, como o cálculo a toma.
function tensaoDoAlvo(p: Projeto, alvo: string): number | undefined {
  const [id, lado] = alvo.split(/:(secundario|geral)$/);
  const circuito = p.circuitos.find((c) => c.id === id);
  if (circuito) return (lado ? tensaoDaCarga(p, circuito) : tensoesDoQuadro(p, circuito.quadroId))?.linha;
  return (lado ? tensoesDoQuadro(p, id) : tensoesDaEntrada(p, id))?.linha;
}

// Sem geral no quadro, o alimentador da origem é o disjuntor principal. Só na tela: o Word e as pendências não mudam.
export const nomeDoPrincipal = (q: Quadro): string | null =>
  (q.paiId === null && !q.transformador ? `Disjuntor principal (alimentador de ${nomeDoQuadro(q)})` : null);

// A pergunta antes de apagar o que foi digitado.
export function Confirmar({ titulo, acao, aoConfirmar, aoCancelar, children }: {
  titulo: string; acao: string; aoConfirmar: () => void; aoCancelar: () => void; children: string;
}) {
  return (
    <Dialogo titulo={titulo} aoCancelar={aoCancelar}
      acoes={[{ texto: acao, perigo: true, aoEscolher: () => { aoCancelar(); aoConfirmar(); } }]}>
      <p>{children} Não há como desfazer.</p>
    </Dialogo>
  );
}

// Retirar um circuito da análise: pergunta antes só quando há o que perder. `dialogo` vai onde não saia com a linha.
export function useRetirada(estudo: EstudoQuadros, editar: Editar | undefined) {
  const [id, perguntar] = useState<string | null>(null);
  const circuito = estudo.projeto.circuitos.find((c) => c.id === id);
  return {
    retirar: (circuitoId: string) => (temDadosDigitados(estudo, circuitoId) ? perguntar(circuitoId) : editar?.(retirarDaAnalise(circuitoId))),
    dialogo: circuito && (
      <Confirmar titulo="Retirar da análise" acao="Retirar" aoCancelar={() => perguntar(null)} aoConfirmar={() => editar?.(retirarDaAnalise(circuito.id))}>
        {`Os dados do ${nomeDoCircuito(circuito).replace('Circuito', 'circuito')} no curto-circuito serão apagados.`}
      </Confirmar>
    ),
  };
}

type DoAlvo = { alvo: string; linha: CurtoNaLinha; estudo: EstudoQuadros; editar?: Editar };
const kA = (v: number) => `${paraCampo(v)} kA`;

// O kA que vale e, se não foi escolhido para este disjuntor, a linha de catálogo de onde veio.
function kaQueVale(linha: CurtoNaLinha, estudo: EstudoQuadros, alvo: string): string {
  if (linha.capacidade === null) return '–';
  const doCatalogo = !estudo.projeto.curto!.particulares[alvo]?.capacidade && linha.linha;
  return `${kA(linha.capacidade)}${doCatalogo ? `, do catálogo (${linha.linha!.nome.trim() || 'linha sem nome'})` : ''}`;
}

// O kA do disjuntor: a lista ou, na consulta, só o que vale. `de`: o disjuntor, no nome acessível da lista.
export function ListaDeKa({ alvo, linha, estudo, editar, de }: DoAlvo & { de?: string }) {
  const { capacidade } = estudo.projeto.curto!.particulares[alvo] ?? {};
  const tensao = tensaoDoAlvo(estudo.projeto, alvo);
  if (!editar || tensao === undefined) {
    return <div className="campo"><span className="rotulo">kA do disjuntor</span><span>{kaQueVale(linha, estudo, alvo)}</span></div>;
  }
  // O escolhido para uma tensão menor, ou com o texto antigo por terminar, não vale: a lista volta a pedir.
  const vale = capacidade && tensao <= capacidade.tensao && estudo.rascunhos[alvo]?.['curto:ka'] === undefined ? capacidade.ka : null;
  const serie = [...new Set([...SERIE_DE_KA, ...[linha.kaMinimo, vale].filter((x): x is number => x !== null)])].sort((a, b) => a - b);
  const vazio = !capacidade && linha.capacidade !== null ? `Do catálogo: ${kA(linha.capacidade)}` : 'Escolha…';
  return (
    <Selecao rotulo="kA do disjuntor" nome={`kA do disjuntor, ${de ?? nomeDoAlvo(estudo.projeto, alvo)}`} valor={vale === null ? '' : String(vale)}
      aoMudar={(v) => editar(escolherKa(alvo, v ? Number(v) : null, tensao))}
      opcoes={[['', vazio], ...serie.map((x): [string, string] => [String(x), `${kA(x)}${x === linha.kaMinimo ? ' (mínimo)' : ''}`])]} />
  );
}

// Qual linha de catálogo vale para este disjuntor: só com catálogo no projeto.
export function EscolhaDaLinha({ alvo, estudo, editar }: Omit<DoAlvo, 'linha' | 'editar'> & { editar: Editar }) {
  const { disjuntores, particulares } = estudo.projeto.curto!;
  const escolhida = particulares[alvo]?.linhaId ?? '';
  if (!disjuntores.length && !escolhida) return null;
  return (
    <Selecao rotulo="Linha de disjuntores" valor={escolhida} aoMudar={(id) => editar(escolherLinha(alvo, id))}
      opcoes={[
        ['', 'A primeira da lista que serve'],
        ...disjuntores.map((x): [string, string] => [x.id, x.nome.trim() || 'Linha sem nome']),
        ...(escolhida && !disjuntores.some((x) => x.id === escolhida) ? [[escolhida, 'Linha que foi excluída'] as [string, string]] : []),
      ]} />
  );
}

// No lugar do múltiplo da curva ou do valor do catálogo.
export function DisparoProprio({ alvo, estudo, editar }: { alvo: string; estudo: EstudoQuadros; editar: Editar }) {
  return (
    <CampoNumero rotulo="Disparo instantâneo próprio" unidade="A" valor={estudo.projeto.curto!.particulares[alvo]?.disparo ?? null}
      rascunho={estudo.rascunhos[alvo]?.['curto:disparo']} aoEscrever={(t) => editar(escreverDisparo(alvo, t))} />
  );
}

export function Especificacao({ texto, de }: { texto: string; de?: string }) {
  // Sobre qual texto se respondeu: se ele mudar, a resposta sai.
  const [copia, definir] = useState<{ texto: string; deu: boolean }>();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      definir({ texto, deu: true });
    } catch {
      definir({ texto, deu: false });
    }
  };
  return (
    <div className="especificacao">
      <span>{texto}</span>
      <button type="button" aria-label={`Copiar a especificação${de ? ` de ${de}` : ''}`} onClick={copiar}>Copiar</button>
      <span className="ajuda" aria-live="polite">{copia?.texto === texto && (copia.deu ? 'Copiada.' : 'Não deu para copiar: selecione o texto.')}</span>
    </div>
  );
}

export const AJUDA_DO_I2T = 'I²t máximo: o limite do cabo, para comparar com o catálogo do disjuntor na compra. ATENDE não quer dizer I²t conferido.';

function Numero({ rotulo, valor, tipo }: { rotulo: string; valor: string; tipo?: string | null }) {
  return <div><dt>{rotulo}</dt><dd>{valor}{tipo && <small> {tipo}</small>}</dd></div>;
}

const citacao = ({ nome, fonte }: NonNullable<CurtoNaLinha['linha']>) => `${nome.trim() || 'sem nome'}${fonte.trim() && ` (${fonte.trim()})`}`;

// Só o que o cálculo diz; `secoes`: as sugestões de seção, que só a linha aberta calcula. `consulta`: a do celular, curta.
export function ResumoDoCurto({ linha, secoes = [], consulta }: {
  linha: CurtoNaLinha; secoes?: string[]; consulta?: { alvo: string; estudo: EstudoQuadros };
}) {
  const { interrupcao, disparo } = linha;
  // A primeira sugestão da interrupção reprovada já é o texto curto dela.
  const sugestoes = [...linha.sugestoes.slice(consulta && interrupcao.classe === 'nao-atende' ? 1 : 0), ...secoes];
  const verificacoes = ([['Interrupção', interrupcao], ['Disparo', disparo]] as const)
    .flatMap(([nome, v]) => (v ? [{ nome, ...v, dito: !consulta ? v.texto : v.classe !== 'atende' ? v.naTela ?? v.texto : null }] : []));
  return (
    <>
      <dl className="numeros">
        <Numero rotulo={consulta ? 'Curto no ponto' : 'Ik máxima no disjuntor'} valor={textoDoCurto(linha.noInicio.maxima, linha.casas?.maxima)} tipo={linha.noInicio.tipo} />
        {disparo && <Numero rotulo="Ik mínima no fim" valor={textoDaCorrente(linha.minimaNoFim, linha.casas?.minima)} tipo={linha.tipoDaMinima} />}
      </dl>
      {consulta && <p>kA do disjuntor: {kaQueVale(linha, consulta.estudo, consulta.alvo)}</p>}
      <ul className="verificacoes-do-curto">
        {verificacoes.map((v) => (
          <li key={v.nome}>
            <span><strong>{v.nome}</strong> <Veredito classe={v.classe} /></span>
            {v.dito && <span>{v.dito}</span>}
          </li>
        ))}
      </ul>
      {sugestoes.length > 0 && <ul className="sugestoes" aria-label="O que resolve">{sugestoes.map((s) => <li key={s}>{s}</li>)}</ul>}
      {linha.especificacao && <Especificacao texto={linha.especificacao} />}
      {!consulta && linha.linha && <p className="ajuda">Linha de disjuntores: {citacao(linha.linha)}</p>}
      {linha.avisos.map((m) => <p className="aviso" key={m}>{m}</p>)}
    </>
  );
}

// Cada seção experimentada refaz o cálculo: só para quem a pede, e de novo só quando o projeto muda.
export function useSecoes(linha: CurtoNaLinha, projeto: Projeto, rascunhos: Rascunhos, alvo: string): string[] {
  const pedir = linha.secaoASugerir === true;
  return useMemo(() => (pedir ? sugerirSecoes(projeto, rascunhos, alvo) : []), [pedir, projeto, rascunhos, alvo]);
}

function ResumoComSecoes({ linha, estudo, alvo }: { linha: CurtoNaLinha; estudo: EstudoQuadros; alvo: string }) {
  return <ResumoDoCurto linha={linha} secoes={useSecoes(linha, estudo.projeto, estudo.rascunhos, alvo)} />;
}

// No detalhe de um trecho: tudo aberto, com a memória.
export function BlocoDoCurto({ alvo, linha, estudo, editar, titulo = 'Curto-circuito' }: Required<DoAlvo> & { titulo?: string }) {
  const passos = verificacoesDe(linha).flatMap((v) => v.passos);
  return (
    <section className="curto-do-trecho" aria-label={titulo}>
      <h3>{titulo}</h3>
      <ResumoComSecoes linha={linha} estudo={estudo} alvo={alvo} />
      {linha.especificacao?.includes('I²t') && <p className="ajuda">{AJUDA_DO_I2T}</p>}
      <div className="grade larga" key={alvo}>
        <ListaDeKa alvo={alvo} linha={linha} estudo={estudo} editar={editar} />
        <EscolhaDaLinha alvo={alvo} estudo={estudo} editar={editar} />
        {linha.disparo && <DisparoProprio alvo={alvo} estudo={estudo} editar={editar} />}
      </div>
      {passos.length > 0 && <details><summary>Memória do curto-circuito</summary><Memoria passos={passos} /></details>}
    </section>
  );
}
