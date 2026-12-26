// A aba do curto-circuito: ligar o cálculo, a fonte, as linhas de disjuntores e o resultado. Sem `editar`, é a consulta
// do celular. As linhas prontas dos catálogos só entram no app por aqui.
import { Fragment, useState, type ReactNode } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { ResultadoProjeto } from '../../modulos/quadros/calculo';
import type { CurtoNaLinha, Verificacao } from '../../modulos/quadros/curto';
import { familiaDoTrecho, indexarCabos } from '../../modulos/quadros/familias';
import { LINHAS_PRONTAS } from '../../modulos/quadros/linhasProntas';
import {
  alvoDoGeral, alvoDoSecundario, chaveDeTexto, ordemDosQuadros, type FonteDeCurto, type LinhaDeDisjuntor,
} from '../../modulos/quadros/projeto';
import { DO_CURTO } from '../../modulos/quadros/rascunhos';
import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';
import { Campo, Selecao } from '../Campo';
import { Dialogo } from '../Dialogo';
import { SeletorFamilia } from '../SeletorCabo';
import { classeDoCurto, LinhaAberta, ResumoDoCurto, textoDaCorrente, Veredito } from './CurtoDaLinha';
import {
  acrescentarLinha, acrescentarNaLinha, cortesDaFaixa, dividirPorIn, escolherCaboDaFonte, escreverNaFonte, escreverNaLinha, escreverNoCaboDaFonte, excluirLinha, ligarCurto,
  marcarCaboDaFonte, marcarEnergia, moverLinha, mudarCaboDaFonte, mudarLinha, retirarDaLinha, temAutomatico, trocarFonte, type CampoDaFonte,
} from './edicao';
import { CampoNumero, Marca } from './Entradas';
import { nomeDoCircuito, nomeDoQuadro } from './rotulos';
import type { Editar } from './useProjeto';

type Edicao = { estudo: EstudoQuadros; editar: Editar };

const MEDIA_TENSAO = 'Dada pela concessionária. Em branco, o app supõe uma rede muito forte: vale para a capacidade de interrupção, mas não para o disparo.';

// ---- Fonte ----

// A pergunta antes de apagar o que foi digitado.
function Confirmar({ titulo, acao, aoConfirmar, aoCancelar, children }: {
  titulo: string; acao: string; aoConfirmar: () => void; aoCancelar: () => void; children: string;
}) {
  return (
    <Dialogo titulo={titulo} aoCancelar={aoCancelar}
      acoes={[{ texto: acao, perigo: true, aoEscolher: () => { aoCancelar(); aoConfirmar(); } }]}>
      <p>{children} Não há como desfazer.</p>
    </Dialogo>
  );
}

// Há texto por terminar em algum campo do curto que comece assim.
const porTerminar = (estudo: EstudoQuadros, prefixo: string) => Object.keys(estudo.rascunhos[DO_CURTO] ?? {}).some((c) => c.startsWith(prefixo));

function CaboDaFonte({ estudo, editar, catalogo }: Edicao & { catalogo: Cabo[] }) {
  const { projeto } = estudo;
  const fonte = projeto.curto!.fonte as Extract<FonteDeCurto, { modo: 'transformador' }>;
  const { cabo } = fonte;
  const rascunhos = estudo.rascunhos[DO_CURTO];
  const [perguntando, perguntar] = useState(false);
  const preenchido = () => cabo !== null && (cabo.secao !== null || cabo.neutro !== null || cabo.comprimento !== null || cabo.condutoresPorFase !== 1
    || porTerminar(estudo, 'fonte.cabo.'));
  const marca = (
    <>
      <Marca rotulo="Há um cabo do transformador até a origem" marcada={cabo !== null}
        aoMudar={(tem) => (!tem && preenchido() ? perguntar(true) : editar(marcarCaboDaFonte(tem)))}
        ajuda="Sem ele, a origem é nos bornes do transformador." />
      {perguntando && (
        <Confirmar titulo="Retirar o cabo da fonte" acao="Retirar" aoCancelar={() => perguntar(false)} aoConfirmar={() => editar(marcarCaboDaFonte(false))}>
          Os dados do cabo até a origem serão apagados.
        </Confirmar>
      )}
    </>
  );
  if (!cabo) return marca;
  const daOrigem = [...projeto.cabos, ...catalogo].filter((c) => chaveDeTexto(c.origem) === chaveDeTexto(cabo.origemCabo));
  const origens = [...new Set([...[...projeto.cabos, ...catalogo].map((c) => c.origem), ...(cabo.origemCabo ? [cabo.origemCabo] : [])])]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const arranjos = [...new Set(daOrigem.map((c) => c.arranjo))];
  const familia = familiaDoTrecho(cabo, 3, indexarCabos(projeto.cabos));
  const secoes = [...new Set(typeof familia === 'string' ? [] : familia.map((c) => c.secao))].sort((a, b) => a - b);
  const secao = (campo: 'secao' | 'neutro', rotulo: string) => (
    <Selecao rotulo={rotulo} valor={cabo[campo] === null ? '' : String(cabo[campo])}
      aoMudar={(v) => editar(mudarCaboDaFonte({ [campo]: v ? Number(v) : null }))}
      opcoes={[['', 'Escolha…'], ...[...new Set([...secoes, ...(cabo[campo] === null ? [] : [cabo[campo]])])]
        .map((s): [string, string] => [String(s), `${paraCampo(s)} mm²`])]} />
  );
  const numero = (campo: 'comprimento' | 'condutoresPorFase', rotulo: string, unidade?: string) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} valor={cabo[campo]} rascunho={rascunhos?.[`fonte.cabo.${campo}`]}
      aoEscrever={(t) => editar(escreverNoCaboDaFonte(campo, t))} />
  );
  return (
    <>
      {marca}
      <SeletorFamilia origem={cabo.origemCabo} origens={origens} aoMudarOrigem={(origemCabo) => editar(escolherCaboDaFonte({ origemCabo }, catalogo))}
        arranjo={cabo.arranjo ?? ''} aoMudarArranjo={(a) => editar(escolherCaboDaFonte({ arranjo: a || null }, catalogo))}
        arranjos={[
          ...(temAutomatico(cabo.origemCabo, daOrigem) || cabo.arranjo === null ? [['', 'Automático: trifólio'] as [string, string]] : []),
          ...arranjos.map((a): [string, string] => [a, a]),
        ]} />
      <div className="grade">
        {secao('secao', 'Seção do cabo')}
        {secao('neutro', 'Seção do neutro')}
        {numero('condutoresPorFase', 'Condutores por fase')}
        {numero('comprimento', 'Comprimento do cabo', 'm')}
      </div>
    </>
  );
}

function Fonte({ estudo, editar, catalogo }: Edicao & { catalogo: Cabo[] }) {
  const { fonte } = estudo.projeto.curto!;
  const rascunhos = estudo.rascunhos[DO_CURTO];
  const [novoModo, pedirModo] = useState<FonteDeCurto['modo'] | null>(null);
  const preenchida = () => Object.entries(fonte).some(([campo, v]) => campo !== 'modo' && v !== null) || porTerminar(estudo, 'fonte.');
  const numero = (campo: CampoDaFonte, rotulo: string, unidade: string, ajuda: string) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} ajuda={ajuda} valor={(fonte as unknown as Record<string, number | null>)[campo]}
      rascunho={rascunhos?.[`fonte.${campo}`]} aoEscrever={(t) => editar(escreverNaFonte(campo, t))} />
  );
  return (
    <fieldset>
      <legend>Fonte, na origem da instalação</legend>
      <Selecao rotulo="Fonte informada por" valor={fonte.modo} opcoes={[['transformador', 'Transformador'], ['corrente', 'Corrente de curto conhecida']]}
        aoMudar={(v) => {
          const modo = v as FonteDeCurto['modo'];
          if (preenchida()) pedirModo(modo);
          else editar(trocarFonte(modo));
        }} />
      {novoModo && (
        <Confirmar titulo="Trocar o modo da fonte" acao="Trocar" aoCancelar={() => pedirModo(null)} aoConfirmar={() => editar(trocarFonte(novoModo))}>
          Os dados digitados neste modo serão apagados.
        </Confirmar>
      )}
      {fonte.modo === 'corrente' ? (
        <div className="grade larga">
          {numero('maxima', 'Ik máxima na origem', 'kA', 'O maior curto no ponto de origem: confere a interrupção e o cabo.')}
          {numero('minima', 'Ik mínima na origem', 'kA', 'O menor curto no ponto de origem: confere o disparo. Sem ela, ele fica pendente.')}
        </div>
      ) : (
        <>
          <div className="grade larga">
            {numero('potencia', 'Potência', 'kVA', 'Da placa do transformador.')}
            {numero('impedancia', 'Impedância', '%', 'Impedância de curto-circuito, da placa.')}
            {numero('perdasVazio', 'Perdas em vazio', 'W', 'Da placa ou da folha de dados.')}
            {numero('perdasTotais', 'Perdas totais', 'W', 'As em vazio mais as em carga.')}
            {numero('potenciaDeCurto', 'Potência de curto-circuito da média tensão', 'MVA', MEDIA_TENSAO)}
          </div>
          <CaboDaFonte estudo={estudo} editar={editar} catalogo={catalogo} />
        </>
      )}
    </fieldset>
  );
}

// ---- Linhas de disjuntores ----

const lista = <T,>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
const nomeDaLinha = (l: LinhaDeDisjuntor) => l.nome.trim() || 'Linha sem nome';
const dito = (v: number) => (v > 0 ? paraCampo(v) : '–');

// Os valores da linha como saem na tabela.
function celulasDaLinha({ curvas, capacidades, correntes }: LinhaDeDisjuntor) {
  const faixas = lista(correntes);
  const fixas = faixas.every((x) => x.de === x.ate);
  // Faixas que se emendam saem como uma só.
  const juntas = faixas.reduce<{ de: number; ate: number }[]>((r, { de, ate }) => {
    const antes = r.at(-1);
    if (antes && de >= antes.de && de <= antes.ate) antes.ate = Math.max(antes.ate, ate);
    else r.push({ de, ate });
    return r;
  }, []);
  const doIn = !faixas.length ? '–'
    : !fixas ? juntas.map((x) => `${dito(x.de)} a ${dito(x.ate)} A`).join(', ')
      : faixas.length > 4 ? `${dito(faixas[0].de)} a ${dito(faixas.at(-1)!.de)} A (${faixas.length} valores)`
        : `${faixas.map((x) => dito(x.de)).join(', ')} A`;
  const com = faixas.filter((x) => x.energia).length;
  return {
    Curvas: curvas === null ? 'sem' : curvas.join(', ') || '–',
    Capacidade: lista(capacidades).map((x) => `${x.ka > 0 ? formatar(x.ka, x.ka % 1 ? 1 : 0) : '–'} kA até ${dito(x.ate)} V`).join('; ') || '–',
    In: doIn,
    'I²t': !com ? 'não' : com === faixas.length ? 'sim' : 'em parte',
  };
}

function EditorDaLinha({ linha, estudo, editar }: Edicao & { linha: LinhaDeDisjuntor }) {
  const { id } = linha;
  const rascunhos = estudo.rascunhos[DO_CURTO];
  const numero = (caminho: string, rotulo: string, valor: number | null) => (
    <CampoNumero rotulo={rotulo} valor={valor} zeroVazio rascunho={rascunhos?.[`disjuntores.${id}.${caminho}`]}
      aoEscrever={(t) => editar(escreverNaLinha(id, caminho, t))} />
  );
  const mudar = (parte: Partial<LinhaDeDisjuntor>) => editar(mudarLinha(id, (l) => ({ ...l, ...parte })));
  const [perguntando, perguntar] = useState<{ titulo: string; acao: string; texto: string; fazer: () => void } | null>(null);
  const retirar = (caminho: string, i: number, rotulo: string) => (
    <button type="button" onClick={() => editar(retirarDaLinha(id, caminho, i))}>{rotulo}</button>
  );
  return (
    <div className="editor-da-linha">
      <div className="grade larga">
        <Campo rotulo="Nome da linha" valor={linha.nome} aoMudar={(nome) => mudar({ nome })} />
        <Campo rotulo="Catálogo ou fonte" valor={linha.fonte} ajuda="Sai no relatório. Se mudar um valor, confira se a fonte ainda vale."
          aoMudar={(fonte) => mudar({ fonte })} />
      </div>
      <Marca rotulo="Não tem curva B, C ou D" marcada={linha.curvas === null} aoMudar={(sem) => mudar({ curvas: sem ? null : [] })}
        ajuda="Os de caixa moldada: o disparo tem de ser informado em cada faixa." />
      {linha.curvas !== null && (
        <div className="botoes">
          {(['B', 'C', 'D'] as const).map((curva) => (
            <Marca key={curva} rotulo={`Curva ${curva}`} marcada={linha.curvas!.includes(curva)}
              aoMudar={(tem) => mudar({ curvas: (['B', 'C', 'D'] as const).filter((x) => (x === curva ? tem : linha.curvas!.includes(x))) })} />
          ))}
        </div>
      )}
      <h4>Capacidade de interrupção, por tensão entre fases</h4>
      {linha.capacidades.map((x, i) => (
        <div className="item-da-linha" key={i}>
          {numero(`capacidades.${i}.ate`, `Até (V), tensão ${i + 1}`, x.ate)}
          {numero(`capacidades.${i}.ka`, `Capacidade (kA), tensão ${i + 1}`, x.ka)}
          {retirar('capacidades', i, `Excluir tensão ${i + 1}`)}
        </div>
      ))}
      <button type="button" className="ao-inicio" onClick={() => editar(acrescentarNaLinha(id, 'capacidades', { ate: 0, ka: 0 }))}>Acrescentar tensão</button>
      <h4>Faixas de corrente nominal (In)</h4>
      {linha.correntes.map((x, i) => {
        const n = i + 1;
        const caminho = `correntes.${i}`;
        const { energia } = x;
        return (
          <div className="faixa-da-linha" key={i}>
            <div className="item-da-linha">
              {numero(`${caminho}.de`, `In de (A), faixa ${n}`, x.de)}
              {numero(`${caminho}.ate`, `In até (A), faixa ${n}`, x.ate)}
              {numero(`${caminho}.disparo`, `Disparo (A), faixa ${n}`, x.disparo)}
              {retirar('correntes', i, `Excluir faixa ${n}`)}
            </div>
            <Marca rotulo={`Tem I²t, faixa ${n}`} marcada={energia !== null}
              aoMudar={(tem) => {
                const fazer = () => editar(marcarEnergia(id, i, tem));
                if (tem || !energia!.pontos.length) fazer();
                else perguntar({ titulo: 'Retirar o I²t', acao: 'Retirar', texto: `Os pontos do I²t da faixa ${n} serão apagados.`, fazer });
              }} />
            {x.de > 0 && x.ate > x.de && (energia || cortesDaFaixa(x, estudo.projeto.disjuntores).length > 0) && <p className="ajuda">Digite os valores do maior In desta faixa.</p>}
            {cortesDaFaixa(x, estudo.projeto.disjuntores).length > 0 && (() => {
              const emAberto = ['de', 'ate', 'disparo'].some((c) => rascunhos?.[`disjuntores.${id}.${caminho}.${c}`] !== undefined);
              const fazer = () => editar(dividirPorIn(id, i));
              return (
                <>
                  <button type="button" aria-label={`Dividir por In, faixa ${n}`} disabled={emAberto}
                    onClick={() => (energia?.pontos.length
                      ? perguntar({ titulo: 'Dividir por In', acao: 'Dividir', texto: `Os pontos do I²t da faixa ${n} serão apagados.`, fazer })
                      : fazer())}>
                    Dividir por In
                  </button>
                  {emAberto && <p className="ajuda">Termine os campos da faixa antes de dividir.</p>}
                </>
              );
            })()}
            {energia && (
              <Recolhivel abertaNoComeco={!energia.pontos.length}
                resumo={`I²t da faixa ${n}: ${energia.pontos.length} ${energia.pontos.length === 1 ? 'ponto' : 'pontos'}`}>
                <Campo rotulo={`Fonte do I²t, faixa ${n}`} valor={energia.fonte ?? ''} ajuda="Catálogo e página de onde saíram os pontos."
                  aoMudar={(fonte) => editar(mudarLinha(id, (l) => ({
                    ...l, correntes: l.correntes.map((f, j) => (j === i ? { ...f, energia: { ...f.energia!, fonte } } : f)),
                  })))} />
                <div className="item-da-linha">
                  {numero(`${caminho}.energia.desde`, `Vale a partir de (kA), faixa ${n}`, energia.desde)}
                  {numero(`${caminho}.energia.tensao`, `I²t até (V), faixa ${n}`, energia.tensao)}
                </div>
                {energia.pontos.map((ponto, k) => (
                  <div className="item-da-linha" key={k}>
                    {numero(`${caminho}.energia.pontos.${k}.ik`, `Ik (kA), faixa ${n}, ponto ${k + 1}`, ponto.ik)}
                    {numero(`${caminho}.energia.pontos.${k}.i2t`, `I²t (A²s), faixa ${n}, ponto ${k + 1}`, ponto.i2t)}
                    {retirar(`${caminho}.energia.pontos`, k, `Excluir ponto ${k + 1}, faixa ${n}`)}
                  </div>
                ))}
                <button type="button" onClick={() => editar(acrescentarNaLinha(id, `${caminho}.energia.pontos`, { ik: 0, i2t: 0 }))}>
                  Acrescentar ponto, faixa {n}
                </button>
              </Recolhivel>
            )}
          </div>
        );
      })}
      <button type="button" className="ao-inicio"
        onClick={() => editar(acrescentarNaLinha(id, 'correntes', { de: 0, ate: 0, disparo: null, energia: null }))}>
        Acrescentar faixa
      </button>
      <p className="ajuda">Disparo em branco: vale o múltiplo da curva (B 5, C 10, D 20 × In), só até 125 A.</p>
      {perguntando && (
        <Confirmar titulo={perguntando.titulo} acao={perguntando.acao} aoCancelar={() => perguntar(null)} aoConfirmar={perguntando.fazer}>
          {perguntando.texto}
        </Confirmar>
      )}
    </div>
  );
}

// Começa aberta quando não há o que ver fechada, e depois é a pessoa quem abre e fecha.
function Recolhivel({ abertaNoComeco, resumo, children }: { abertaNoComeco: boolean; resumo: string; children: ReactNode }) {
  const [aberta, abrir] = useState(abertaNoComeco);
  return (
    <details open={aberta} onToggle={(e) => abrir(e.currentTarget.open)}>
      <summary>{resumo}</summary>
      {children}
    </details>
  );
}

function Linhas({ estudo, editar }: Edicao) {
  const linhas = lista(estudo.projeto.curto!.disjuntores);
  const [editando, definirEditando] = useState<string | null>(null);
  const [pronta, definirPronta] = useState('');
  const [excluindo, excluir] = useState<LinhaDeDisjuntor | null>(null);
  const jaTem = (p: (typeof LINHAS_PRONTAS)[number]) => linhas.some((x) => x.nome === p.nome && x.fonte === p.fonte);
  const prontas = LINHAS_PRONTAS.filter((p) => !jaTem(p));
  const escolhida = prontas.find((p) => p.nome === pronta);
  return (
    <fieldset>
      <legend>Disjuntores do projeto</legend>
      <p className="ajuda">Vale a primeira linha da lista que serve a cada disjuntor. Sem linha que sirva, ele fica pendente.</p>
      {linhas.length > 0 && (
        <>
          <div className="rolagem">
            <table aria-label="Linhas de disjuntores" className="linhas-curtas linhas-de-disjuntores">
              <thead><tr>{['Ordem', 'Nome', 'Curvas', 'Capacidade', 'In', 'I²t', 'Ações'].map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {linhas.map((l, i) => {
                  const nome = nomeDaLinha(l);
                  const esta = editando === l.id;
                  const botao = (texto: string, visto: string, aoClicar: () => void, resto: object = {}) => (
                    <button type="button" aria-label={`${texto} ${nome}`} title={texto} onClick={aoClicar} {...resto}>{visto}</button>
                  );
                  return (
                    <Fragment key={l.id}>
                      <tr>
                        <td data-rotulo="Ordem">{i + 1}</td>
                        <th scope="row">{nome}{porTerminar(estudo, `disjuntores.${l.id}.`) && <small className="erro"> Campo por terminar</small>}</th>
                        {Object.entries(celulasDaLinha(l)).map(([rotulo, valor]) => <td key={rotulo} data-rotulo={rotulo}>{valor}</td>)}
                        <td className="acoes">
                          {botao('Subir', '↑', () => editar(moverLinha(l.id, -1)), { disabled: i === 0 })}
                          {botao('Descer', '↓', () => editar(moverLinha(l.id, 1)), { disabled: i === linhas.length - 1 })}
                          {botao(esta ? 'Fechar' : 'Editar', esta ? 'Fechar' : 'Editar', () => definirEditando(esta ? null : l.id), { 'aria-expanded': esta })}
                          {botao('Excluir', 'Excluir', () => excluir(l), { className: 'perigo' })}
                        </td>
                      </tr>
                      {esta && (
                        <tr className="detalhe-do-curto">
                          <td colSpan={7}><div><EditorDaLinha linha={l} estudo={estudo} editar={editar} /></div></td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {linhas.some((l) => celulasDaLinha(l)['I²t'] !== 'sim') && <p className="ajuda">I²t “não”: precisa vir do fabricante.</p>}
          {linhas.filter((l) => l.fonte.trim()).map((l) => <p className="ajuda" key={l.id}>{nomeDaLinha(l)}: {l.fonte.trim()}</p>)}
        </>
      )}
      {excluindo && (
        <Confirmar titulo="Excluir a linha de disjuntores" acao="Excluir" aoCancelar={() => excluir(null)} aoConfirmar={() => editar(excluirLinha(excluindo.id))}>
          {`Excluir a linha ${nomeDaLinha(excluindo)}? Os valores dela serão apagados.`}
        </Confirmar>
      )}
      <div className="acrescentar-linha">
        <Selecao rotulo="Linha pronta" valor={escolhida ? pronta : ''} aoMudar={definirPronta}
          opcoes={[['', 'Escolha…'], ...prontas.map((p): [string, string] => [p.nome, p.nome])]} />
        <button type="button" disabled={!escolhida}
          onClick={() => {
            editar(acrescentarLinha({ id: crypto.randomUUID(), ...structuredClone(escolhida!) }));
            definirPronta('');
          }}>
          Acrescentar a linha pronta
        </button>
        <button type="button" onClick={() => {
          const id = crypto.randomUUID();
          editar(acrescentarLinha({ id, nome: '', fonte: '', curvas: [], capacidades: [], correntes: [] }));
          definirEditando(id);
        }}>
          Acrescentar uma linha própria
        </button>
      </div>
      <p className="ajuda">As prontas são dos catálogos Easy9 (sem I²t) e ComPacT NSX e NSXm (com I²t) da Schneider.</p>
    </fieldset>
  );
}

// ---- Resultado ----

const COLUNAS = ['Linha', 'Disjuntor', 'Ik máx.', 'Ik mín.', 'Interrupção', 'Disparo', 'Cabo'];

// Uma linha da tabela; aberta, o que há nela vem logo abaixo.
function LinhaDoResultado({ alvo, titulo, linha, aberta, abrir, estudo, editar, aoIr }: {
  alvo: string; titulo: string; linha: CurtoNaLinha; aberta: boolean; abrir: (alvo: string | null) => void;
  estudo: EstudoQuadros; editar?: Editar; aoIr: (alvoId: string) => void;
}) {
  const { disjuntor } = linha;
  const nomeDela = linha.linha && (linha.linha.nome.trim() || 'linha sem nome');
  const veredito = (rotulo: string, v: Verificacao | undefined) => <td data-rotulo={rotulo}>{v ? <Veredito classe={v.classe} /> : '–'}</td>;
  return (
    <>
      <tr className={aberta ? 'atual' : undefined}>
        <th scope="row">
          <button type="button" className="elo" aria-expanded={aberta} onClick={() => abrir(aberta ? null : alvo)}>{titulo}</button>
        </th>
        <td data-rotulo="Disjuntor">
          {disjuntor ? [[`${paraCampo(disjuntor.in)} A`, disjuntor.curva].filter(Boolean).join(' '), nomeDela].filter(Boolean).join(' · ') : '–'}
        </td>
        <td data-rotulo="Ik máx.">{textoDaCorrente(linha.noInicio.maxima, linha.casas?.maxima)}</td>
        <td data-rotulo="Ik mín.">{textoDaCorrente(linha.disparo ? linha.minimaNoFim : null, linha.casas?.minima)}</td>
        {veredito('Interrupção', linha.interrupcao)}
        {veredito('Disparo', linha.disparo)}
        {veredito('Cabo', linha.cabo)}
      </tr>
      {aberta && (
        <tr className="detalhe-do-curto">
          <td colSpan={COLUNAS.length}>
            <div role="group" aria-label={`Detalhe de ${titulo}`}>
              <button type="button" aria-label={`Abrir ${titulo} em Quadros`} onClick={() => aoIr(alvo)}>Abrir em Quadros</button>
              {editar ? <LinhaAberta alvo={alvo} linha={linha} estudo={estudo} editar={editar} /> : <ResumoDoCurto linha={linha} />}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function Resultado({ estudo, resultado, editar, aoIr }: {
  estudo: EstudoQuadros; resultado: ResultadoProjeto; editar?: Editar; aoIr: (alvoId: string) => void;
}) {
  const { projeto } = estudo;
  const curto = resultado.curto!;
  const [aberta, abrir] = useState<string | null>(null);
  const [filtro, filtrar] = useState<boolean | null>(null); // null: ninguém mexeu
  const ordem = ordemDosQuadros(projeto) ?? projeto.quadros;
  const daFonte = curto.pendencias.filter((x) => x.alvoId === null);
  // As linhas que se veem em cada quadro: o que chega a ele e os circuitos dele.
  const linhasDo = (quadroId: string, nome: string): [string, string][] => ([
    [quadroId, `Alimentador de ${nome}`],
    [alvoDoSecundario(quadroId), `${nome}, depois do transformador`],
    [alvoDoGeral(quadroId), `${nome}, disjuntor geral`],
    ...projeto.circuitos.filter((c) => c.quadroId === quadroId).flatMap((c): [string, string][] => [
      [c.id, nomeDoCircuito(c)], [alvoDoSecundario(c.id), `${nomeDoCircuito(c)}, depois do transformador`],
    ]),
  ] as [string, string][]).filter(([alvo]) => curto.linhas[alvo]);
  const grupos = ordem.map((q) => ({ id: q.id, nome: nomeDoQuadro(q), linhas: linhasDo(q.id, nomeDoQuadro(q)) }));
  const falha = (alvo: string) => classeDoCurto(curto.linhas[alvo]) !== 'atende';
  const soFalhas = filtro ?? grupos.some((g) => g.linhas.some(([alvo]) => falha(alvo)));
  // A linha aberta não some quando passa a atender.
  const vistos = grupos.map((g) => ({ ...g, linhas: g.linhas.filter(([alvo]) => !soFalhas || alvo === aberta || falha(alvo)) }))
    .filter((g) => g.linhas.length);
  const pontos = [{ id: '', nome: 'Origem', ik: curto.origem }, ...ordem.map((q) => ({ id: q.id, nome: nomeDoQuadro(q), ik: curto.quadros[q.id] }))];

  // No quadro de cima, a Ik sai com as casas que um motivo de baixo precisou.
  const casasNoPonto = (maxima: number | null) => {
    const pedidas = Object.values(curto.linhas).flatMap((x) => (x.noInicio.maxima === maxima && x.casas?.maxima !== undefined ? [x.casas.maxima] : []));
    return pedidas.length ? Math.max(...pedidas) : undefined;
  };

  return (
    <>
      <h3>Resultado</h3>
      {daFonte.length > 0 && <div className="alerta" role="status"><ul>{daFonte.map((x) => <li key={x.mensagem}>{x.mensagem}</li>)}</ul></div>}
      <div className="rolagem">
        <table aria-label="Curto-circuito nos quadros">
          <thead><tr><th>Ponto</th><th>Ik máxima</th><th>Falta que dá a máxima</th></tr></thead>
          <tbody>
            {pontos.map(({ id, nome, ik }) => (
              <tr key={id}>
                <th scope="row">{nome}</th>
                <td>{textoDaCorrente(ik?.maxima ?? null, casasNoPonto(ik?.maxima ?? null))}</td>
                <td>{ik?.tipo ?? '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Marca rotulo="Só o que não atende ou está pendente" marcada={soFalhas} aoMudar={filtrar} />
      {!vistos.length && soFalhas && <p className="ajuda">Nada reprovado nem pendente.</p>}
      {vistos.map((g) => (
        <Fragment key={g.id}>
          <h4>Quadro {g.nome}</h4>
          <div className="rolagem">
            <table aria-label={`Curto-circuito do quadro ${g.nome}`} className="linhas-curtas curto-do-quadro">
              <thead><tr>{COLUNAS.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {g.linhas.map(([alvo, titulo]) => (
                  <LinhaDoResultado key={alvo} alvo={alvo} titulo={titulo} linha={curto.linhas[alvo]} aberta={aberta === alvo} abrir={abrir}
                    estudo={estudo} editar={editar} aoIr={aoIr} />
                ))}
              </tbody>
            </table>
          </div>
        </Fragment>
      ))}
      {curto.avisos.length > 0 && (
        <div className="aviso">
          <ul aria-label="Avisos do curto-circuito">{curto.avisos.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
    </>
  );
}

export function Curto({ estudo, resultado, catalogo, editar, aoIr }: {
  estudo: EstudoQuadros; resultado: ResultadoProjeto; catalogo: Cabo[]; editar?: Editar; aoIr: (alvoId: string) => void;
}) {
  const ligado = estudo.projeto.curto?.ligado === true;
  return (
    <div className="formulario curto">
      {editar ? (
        <Marca rotulo="Verificar curto-circuito" marcada={ligado} aoMudar={(v) => editar(ligarCurto(v))}
          ajuda="Confere interrupção, disparo instantâneo e aquecimento do cabo. Não muda o dimensionamento. Desligar guarda os dados." />
      ) : !ligado && <p className="ajuda">A verificação de curto-circuito está desligada neste projeto.</p>}
      {ligado && editar && (
        <>
          <Fonte estudo={estudo} editar={editar} catalogo={catalogo} />
          <Linhas estudo={estudo} editar={editar} />
        </>
      )}
      {ligado && resultado.curto && <Resultado estudo={estudo} resultado={resultado} editar={editar} aoIr={aoIr} />}
    </div>
  );
}
