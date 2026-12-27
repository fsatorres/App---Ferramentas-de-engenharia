// A aba do curto-circuito: ligar o cálculo, a fonte e a corrente em cada quadro, com os disjuntores analisados; o
// disparo e os catálogos vêm recolhidos. Sem `editar`, é a consulta do celular. As linhas prontas só entram no app por aqui.
import { Fragment, useState, type ReactNode } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { ResultadoProjeto } from '../../modulos/quadros/calculo';
import { alvosDoQuadro, casasNoPonto, curvaDita, kaMinimo, nomeDoPrincipal, textoDaCorrente, textoDoCurto, type CurtoNaLinha, type ResultadoCurto } from '../../modulos/quadros/curto';
import { familiaDoTrecho, indexarCabos } from '../../modulos/quadros/familias';
import { LINHAS_PRONTAS } from '../../modulos/quadros/linhasProntas';
import {
  alimentacaoDaOrigem, alvoDoGeral, alvoDoSecundario, chaveDeTexto, circuitoAnalisado, nomeDoAlvo, ordemDosQuadros, type FonteDeCurto,
  type LinhaDeDisjuntor, type Quadro,
} from '../../modulos/quadros/projeto';
import { DO_CURTO, prendeOCurto } from '../../modulos/quadros/rascunhos';
import { ORIGENS } from '../../modulos/quadros/resumo';
import { comOsCamposNovos, placaAdotada, potenciasDaTabela, resumoDaPlaca, tipoDito, type DemandaNaOrigem } from '../../modulos/quadros/tabelaDeTrafos';
import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';
import { Campo, Selecao } from '../Campo';
import { SeletorFamilia } from '../SeletorCabo';
import {
  AJUDA_DO_I2T, classeDoCurto, Confirmar, DisparoProprio, EscolhaDaLinha, Especificacao, ListaDeKa, useRetirada,
  useSecoes, Veredito,
} from './CurtoDaLinha';
import {
  acrescentarLinha, acrescentarNaLinha, analisar, escolherCaboDaFonte, escolherPotencia, escolherTipo, escreverNaFonte, escreverNaLinha, escreverNoCaboDaFonte, excluirLinha, inDaFaixa, ligarCurto,
  marcarCaboDaFonte, moverLinha, mudarCaboDaFonte, mudarLinha, retirarDaLinha, temAutomatico, trocarFonte, verificarDisparo, voltarATabela,
  type Alimentacao, type CampoDaFonte,
} from './edicao';
import { CampoNumero, Marca } from './Entradas';
import { nomeDoQuadro } from './rotulos';
import type { Editar } from './useProjeto';

type Edicao = { estudo: EstudoQuadros; editar: Editar };

const MEDIA_TENSAO = 'Dada pela concessionária. Em branco, o app supõe uma rede muito forte';

// ---- Fonte ----

// Fechado; abre sozinho quando passa a ter erro, e depois disso quem manda é a pessoa.
function Recolhido({ titulo, erro, children }: { titulo: string; erro: boolean; children: ReactNode }) {
  const [aberto, abrir] = useState(erro);
  const [antes, lembrar] = useState(erro);
  if (erro !== antes) {
    lembrar(erro);
    if (erro) abrir(true);
  }
  return (
    <details className="recolhido" open={aberto} onToggle={(e) => { if (e.currentTarget.open !== aberto) abrir(e.currentTarget.open); }}>
      <summary>{titulo}</summary>
      {aberto && <div>{children}</div>}
    </details>
  );
}

// Há texto por terminar em algum campo do curto que comece assim. O do I²t não conta: não há onde o terminar, nem prende nada.
const porTerminar = (estudo: EstudoQuadros, prefixo: string) => Object.keys(estudo.rascunhos[DO_CURTO] ?? {})
  .some((c) => c.startsWith(prefixo) && !c.split('.').includes('energia'));

type Transformadora = Extract<FonteDeCurto, { modo: 'transformador' }>;

function CaboDaFonte({ estudo, editar, catalogo }: Edicao & { catalogo: Cabo[] }) {
  const { projeto } = estudo;
  const fonte = projeto.curto!.fonte as Transformadora;
  const { cabo } = fonte;
  const daRua = fonte.alimenta === 'rua';
  const oCabo = daRua ? 'ramal' : 'cabo';
  const rascunhos = estudo.rascunhos[DO_CURTO];
  const [perguntando, perguntar] = useState(false);
  const preenchido = () => cabo !== null && (cabo.secao !== null || cabo.neutro !== null || cabo.comprimento !== null || cabo.condutoresPorFase !== 1
    || porTerminar(estudo, 'fonte.cabo.'));
  const marca = (
    <>
      <Marca rotulo={daRua ? 'Ramal, do transformador até a entrada' : 'Há um cabo do transformador até a origem'} marcada={cabo !== null}
        aoMudar={(tem) => (!tem && preenchido() ? perguntar(true) : editar(marcarCaboDaFonte(tem)))}
        ajuda={daRua ? 'Opcional. Sem ele, o curto sai maior.' : 'Sem ele, a origem é nos bornes do transformador.'} />
      {perguntando && (
        <Confirmar titulo={`Retirar o ${oCabo} da fonte`} acao="Retirar" aoCancelar={() => perguntar(false)} aoConfirmar={() => editar(marcarCaboDaFonte(false))}>
          {`Os dados do ${oCabo} serão apagados.`}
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
        {secao('secao', `Seção do ${oCabo}`)}
        {secao('neutro', 'Seção do neutro')}
        {numero('condutoresPorFase', 'Condutores por fase')}
        {numero('comprimento', `Comprimento do ${oCabo}`, 'm')}
      </div>
    </>
  );
}

const DA_FONTE = 'Fonte do curto-circuito: ';
const daFonte = (curto: ResultadoCurto) => curto.pendencias.filter((x) => x.alvoId === null && x.mensagem.startsWith(DA_FONTE));

const demandaDoCurto = ({ demandaKva, demandaDe, demandaIn }: ResultadoCurto): DemandaNaOrigem | null =>
  (demandaKva === null || demandaDe === null ? null : { kva: demandaKva, de: demandaDe, in: demandaIn });

const SE_FOR_MAIOR = 'Se o transformador real for maior, o curto é maior. Confirme com a placa ou com a concessionária.';

// O transformador adotado numa linha e o que falta na fonte, à vista. `comNome`: na consulta, sem as escolhas ao lado.
function ResumoDaFonte({ estudo, curto, comNome }: { estudo: EstudoQuadros; curto: ResultadoCurto; comNome?: boolean }) {
  const { fonte } = estudo.projeto.curto!;
  const faltas = daFonte(curto).map(({ mensagem }) => mensagem.slice(DA_FONTE.length)).map((m) => m[0].toUpperCase() + m.slice(1));
  let resumo: string | null = null;
  let estimada = false;
  // A fonte escolhida à mão pode contrariar a origem do projeto; a digitada na 0.7.1 fica como era.
  const { origem } = estudo.projeto;
  const alimenta = fonte.modo === 'transformador' && comOsCamposNovos(fonte) ? fonte.alimenta ?? 'proprio' : null;
  const contraria = alimenta !== null && alimenta !== alimentacaoDaOrigem(origem);
  if (fonte.modo === 'transformador' && !porTerminar(estudo, 'fonte.')) {
    const daRua = fonte.alimenta === 'rua';
    const placa = placaAdotada(fonte, curto.demandaKva);
    if (!('falta' in placa)) {
      estimada = placa.estimada;
      resumo = `${comNome ? `${daRua ? 'Rede da rua' : 'Transformador próprio'}: ` : ''}${resumoDaPlaca(placa, daRua, demandaDoCurto(curto))}`;
    }
  }
  return (
    <>
      {resumo && <p className="resumo-da-fonte">{resumo}</p>}
      {estimada && <p className="ajuda">{SE_FOR_MAIOR}</p>}
      {contraria && (
        <p className="aviso">
          {`A origem do projeto é ${ORIGENS[origem].toLowerCase()}, e aqui há ${alimenta === 'rua' ? 'rede da rua' : 'transformador próprio'}. Confira.`}
        </p>
      )}
      {faltas.length > 0 && <div className="alerta" role="status"><ul>{faltas.map((m) => <li key={m}>{m}</li>)}</ul></div>}
    </>
  );
}

// A potência: a estimada, uma da tabela ou outra, digitada.
function Potencia({ estudo, editar, curto }: Edicao & { curto: ResultadoCurto }) {
  const fonte = estudo.projeto.curto!.fonte as Transformadora;
  const daRua = fonte.alimenta === 'rua';
  const kvas = potenciasDaTabela(fonte.tipo ?? 'oleo', daRua);
  const rascunho = estudo.rascunhos[DO_CURTO]?.['fonte.potencia'];
  // "Outra…" só abre o campo: nada muda até digitar.
  const [outra, pedirOutra] = useState(false);
  const digitada = outra || rascunho !== undefined || (!fonte.automatica && (fonte.potencia === null || !kvas.includes(fonte.potencia)));
  const estimada = placaAdotada({ ...fonte, alimenta: fonte.alimenta ?? 'proprio', automatica: true, deTabela: true }, curto.demandaKva);
  const automatica = 'falta' in estimada ? 'Automático' : `Automático (${paraCampo(estimada.potencia)} kVA)`;
  return (
    <>
      <Selecao rotulo="Potência" valor={digitada ? 'outra' : fonte.automatica ? 'automatica' : String(fonte.potencia)}
        opcoes={[['automatica', automatica], ...kvas.map((k): [string, string] => [String(k), `${paraCampo(k)} kVA`]), ['outra', 'Outra…']]}
        aoMudar={(v) => {
          pedirOutra(v === 'outra');
          if (v !== 'outra') editar(escolherPotencia(v === 'automatica' ? v : Number(v)));
        }} />
      {digitada && (
        <CampoNumero rotulo="Potência em kVA" unidade="kVA" valor={fonte.potencia} rascunho={rascunho}
          aoEscrever={(t) => {
            pedirOutra(true);
            editar(escreverNaFonte('potencia', t));
          }} />
      )}
    </>
  );
}

// Impedância, perdas, média tensão e cabo: recolhidos, porque a tabela já dá o que é preciso.
function DadosDoTransformador({ estudo, editar, catalogo, curto }: Edicao & { catalogo: Cabo[]; curto: ResultadoCurto }) {
  const { fonte: f, verificarDisparo: comDisparo } = estudo.projeto.curto!;
  const fonte = f as Transformadora;
  const rascunhos = estudo.rascunhos[DO_CURTO];
  const daTabela = fonte.deTabela === true;
  const placa = placaAdotada(fonte, curto.demandaKva);
  const numero = (campo: CampoDaFonte, rotulo: string, unidade: string, ajuda: string) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} ajuda={ajuda} valor={(fonte as unknown as Record<string, number | null>)[campo]}
      rascunho={rascunhos?.[`fonte.${campo}`]} aoEscrever={(t) => editar(escreverNaFonte(campo, t))} />
  );
  const dado = (campo: 'impedancia' | 'perdasVazio' | 'perdasTotais', unidade: string, digitado: string) => {
    if (!daTabela) return digitado;
    const v = 'falta' in placa ? null : placa[campo];
    return v === null ? 'A tabela não traz este valor.' : `Da tabela: ${paraCampo(v)}${unidade}.`;
  };
  const semAsDaTabela = !daTabela && fonte.perdasVazio === null && fonte.perdasTotais === null;
  const dasPerdas = semAsDaTabela ? 'As da tabela deixaram de valer. Opcional: da placa.' : 'Opcional. Da placa ou da folha de dados.';
  const pede = daFonte(curto).some(({ mensagem }) => /impedância|perdas|média tensão|cabo|ramal/i.test(mensagem));
  const porEscrever = Object.keys(rascunhos ?? {}).some((c) => c.startsWith('fonte.') && c !== 'fonte.potencia');
  return (
    <Recolhido titulo="Ajustar dados do transformador" erro={pede || porEscrever}>
      <p className="ajuda">
        {daTabela ? 'Deixe em branco para usar a tabela. Se digitar um destes valores, os outros da tabela deixam de valer.' : 'Valem os valores digitados.'}
      </p>
      {!daTabela && <button type="button" className="ao-inicio" onClick={() => editar(voltarATabela)}>Voltar aos valores de tabela</button>}
      <div className="grade larga">
        {numero('impedancia', 'Impedância', '%', dado('impedancia', '%', 'De curto-circuito, da placa.'))}
        {numero('perdasVazio', 'Perdas em vazio', 'W', dado('perdasVazio', ' W', dasPerdas))}
        {numero('perdasTotais', 'Perdas totais', 'W', dado('perdasTotais', ' W', semAsDaTabela ? dasPerdas : 'As em vazio mais as em carga.'))}
        {numero('potenciaDeCurto', 'Potência de curto-circuito da média tensão', 'MVA',
          `${MEDIA_TENSAO}${comDisparo ? ': vale para a capacidade de interrupção, mas não para o disparo' : ''}.`)}
      </div>
      <CaboDaFonte estudo={estudo} editar={editar} catalogo={catalogo} />
    </Recolhido>
  );
}

function Fonte({ estudo, editar, catalogo, curto }: Edicao & { catalogo: Cabo[]; curto: ResultadoCurto }) {
  const { fonte, verificarDisparo: comDisparo } = estudo.projeto.curto!;
  const rascunhos = estudo.rascunhos[DO_CURTO];
  const atual: Alimentacao = fonte.modo === 'corrente' ? 'corrente' : fonte.alimenta ?? 'proprio';
  const [pedido, pedir] = useState<Alimentacao | null>(null);
  // Só o que foi digitado se perde: as escolhas, as marcas e um kVA da lista se refazem num clique.
  const digitado = () => porTerminar(estudo, 'fonte.') || (fonte.modo === 'corrente' ? fonte.maxima !== null || fonte.minima !== null
    : [fonte.impedancia, fonte.perdasVazio, fonte.perdasTotais, fonte.potenciaDeCurto, fonte.cabo].some((v) => v !== null)
      || (fonte.potencia !== null && !potenciasDaTabela(fonte.tipo ?? 'oleo', fonte.alimenta === 'rua').includes(fonte.potencia)));
  const corrente = (campo: 'maxima' | 'minima', rotulo: string, ajuda: string) => fonte.modo === 'corrente' && (
    <CampoNumero rotulo={rotulo} unidade="kA" ajuda={ajuda} valor={fonte[campo]} rascunho={rascunhos?.[`fonte.${campo}`]}
      aoEscrever={(t) => editar(escreverNaFonte(campo, t))} />
  );
  return (
    <fieldset>
      <legend>Fonte, na origem da instalação</legend>
      <div className="grade larga">
        <Selecao rotulo="Quem alimenta a instalação" valor={atual}
          opcoes={[['proprio', 'Transformador próprio'], ['rua', 'Rede da rua (baixa tensão)'], ['corrente', 'Corrente de curto conhecida']]}
          aoMudar={(v) => {
            const quem = v as Alimentacao;
            if (digitado()) pedir(quem);
            else editar(trocarFonte(quem));
          }} />
        {fonte.modo === 'transformador' && <Potencia key={atual} estudo={estudo} editar={editar} curto={curto} />}
        {atual === 'proprio' && fonte.modo === 'transformador' && (
          <Selecao rotulo="Tipo" valor={tipoDito(fonte) ? fonte.tipo ?? 'oleo' : ''}
            opcoes={[...(tipoDito(fonte) ? [] : [['', 'Não informado'] as [string, string]]), ['oleo', 'A óleo'], ['seco', 'A seco']]}
            aoMudar={(v) => editar(escolherTipo(v as 'oleo' | 'seco'))} />
        )}
      </div>
      {pedido && (
        <Confirmar titulo="Trocar quem alimenta" acao="Trocar" aoCancelar={() => pedir(null)}
          aoConfirmar={() => { editar(trocarFonte(pedido)); pedir(null); }}>
          Os valores digitados serão apagados.
        </Confirmar>
      )}
      {fonte.modo === 'corrente' && (
        <div className="grade larga">
          {corrente('maxima', 'Ik máxima na origem', 'O maior curto no ponto de origem: confere a interrupção.')}
          {comDisparo && corrente('minima', 'Ik mínima na origem', 'O menor curto no ponto de origem, contando o fase-neutro: confere o disparo. Sem o fase-neutro, o disparo pode sair otimista; em branco, fica pendente.')}
        </div>
      )}
      <ResumoDaFonte estudo={estudo} curto={curto} />
      {atual === 'rua' && <p className="ajuda">A NDU 001 da Energisa pede disjuntor de entrada de no mínimo 5 kA. O valor calculado abaixo pode pedir mais.</p>}
      {fonte.modo === 'transformador' && <DadosDoTransformador estudo={estudo} editar={editar} catalogo={catalogo} curto={curto} />}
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
  return {
    Curvas: curvas === null ? 'sem' : curvas.join(', ') || '–',
    Capacidade: lista(capacidades).map((x) => `${x.ka > 0 ? formatar(x.ka, x.ka % 1 ? 1 : 0) : '–'} kA até ${dito(x.ate)} V`).join('; ') || '–',
    In: doIn,
  };
}

const paraOsDisjuntores = (ins: number[]) => (ins.length === 1 ? `Para o disjuntor de ${paraCampo(ins[0])} A.`
  : `Para os disjuntores de ${paraCampo(ins[0])} ${ins.length === 2 ? 'e' : 'a'} ${paraCampo(ins.at(-1)!)} A.`);

function EditorDaLinha({ linha, estudo, editar }: Edicao & { linha: LinhaDeDisjuntor }) {
  const { id } = linha;
  const rascunhos = estudo.rascunhos[DO_CURTO];
  const numero = (caminho: string, rotulo: string, valor: number | null) => (
    <CampoNumero rotulo={rotulo} valor={valor} zeroVazio rascunho={rascunhos?.[`disjuntores.${id}.${caminho}`]}
      aoEscrever={(t) => editar(escreverNaLinha(id, caminho, t))} />
  );
  const mudar = (parte: Partial<LinhaDeDisjuntor>) => editar(mudarLinha(id, (l) => ({ ...l, ...parte })));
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
        const serve = inDaFaixa(linha, i, estudo.projeto.disjuntores);
        return (
          <div className="faixa-da-linha" key={i}>
            <div className="item-da-linha">
              {numero(`${caminho}.de`, `In de (A), faixa ${n}`, x.de)}
              {numero(`${caminho}.ate`, `In até (A), faixa ${n}`, x.ate)}
              {numero(`${caminho}.disparo`, `Disparo (A), faixa ${n}`, x.disparo)}
              {retirar('correntes', i, `Excluir faixa ${n}`)}
            </div>
            {serve.length > 0 && <p className="ajuda">{paraOsDisjuntores(serve)}</p>}
            {serve.length > 1 && x.disparo !== null && <p className="ajuda">Digite o disparo do maior In desta faixa.</p>}
          </div>
        );
      })}
      <button type="button" className="ao-inicio"
        onClick={() => editar(acrescentarNaLinha(id, 'correntes', { de: 0, ate: 0, disparo: null, energia: null }))}>
        Acrescentar faixa
      </button>
      <p className="ajuda">Disparo em branco: vale o múltiplo da curva (B 5, C 10, D 20 × In), só até 125 A.</p>
    </div>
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
    <>
      <p className="ajuda">Vale a primeira linha da lista que serve a cada disjuntor. Sem linha que sirva, ele fica pendente.</p>
      {linhas.length > 0 && (
        <>
          <div className="rolagem">
            <table aria-label="Linhas de disjuntores" className="linhas-curtas linhas-de-disjuntores">
              <thead><tr>{['Ordem', 'Nome', 'Curvas', 'Capacidade', 'In', 'Ações'].map((c) => <th key={c}>{c}</th>)}</tr></thead>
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
                          <td colSpan={6}><div><EditorDaLinha linha={l} estudo={estudo} editar={editar} /></div></td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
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
      <p className="ajuda">As prontas são dos catálogos Easy9, ComPacT NSX e NSXm da Schneider.</p>
    </>
  );
}

// ---- Corrente em cada ponto ----

type DaAba = { estudo: EstudoQuadros; curto: ResultadoCurto; editar?: Editar; aoIr: (alvoId: string) => void };
type Item = { alvo: string; titulo: string; linha?: CurtoNaLinha; de?: string; retirar?: string };

const quadrosEmOrdem = ({ projeto }: EstudoQuadros) => ordemDosQuadros(projeto) ?? projeto.quadros;

// Os disjuntores de um quadro na tela: o que chega a ele e os dos circuitos marcados, com ou sem resultado.
function itensDe({ projeto }: EstudoQuadros, curto: ResultadoCurto, q: Quadro): Item[] {
  const pai = projeto.quadros.find((x) => x.id === q.paiId);
  const retirados = new Set<string>();
  return alvosDoQuadro(projeto, q).flatMap(([alvo, titulo]): Item[] => {
    const linha = curto.linhas[alvo];
    const circuito = projeto.circuitos.find((c) => c.id === alvo || alvoDoSecundario(c.id) === alvo);
    if (!circuito) {
      if (!linha) return [];
      const de = alvo === q.id ? (pai ? `sai do ${nomeDoQuadro(pai)}` : 'na origem') : alvo === alvoDoGeral(q.id) ? 'na entrada' : undefined;
      return [{ alvo, titulo: (alvo === q.id && nomeDoPrincipal(q)) || titulo, linha, de }];
    }
    // O trecho depois do transformador só aparece se existe.
    if (!circuitoAnalisado(projeto, circuito) || (alvo !== circuito.id && !circuito.transformador)) return [];
    const retirar = retirados.has(circuito.id) ? undefined : circuito.id;
    retirados.add(circuito.id);
    return [{ alvo, titulo, linha, retirar }];
  });
}

const FRASE = { 'nao-atende': 'não atende', pendente: 'está pendente' };

function Disjuntor({ alvo, titulo, linha, de, retirar, estudo, curto, editar, aoIr, aoRetirar }: Item & DaAba & { aoRetirar: (circuitoId: string) => void }) {
  const disparo = linha?.disparo && linha.disparo.classe !== 'atende' ? linha.disparo.classe : undefined;
  // O aviso da linha sem proteção já está na caixa do fim.
  const avisos = linha?.avisos.filter((m) => !Object.values(curto.semProtecao).includes(m)) ?? [];
  const d = linha?.disjuntor;
  return (
    <div role="group" aria-label={titulo} className="disjuntor-analisado">
      <div className="nome">
        <button type="button" className="elo" title="Abrir em Quadros" onClick={() => aoIr(alvo)}>{titulo}</button>
        {de && <small className="ajuda">{de}</small>}
      </div>
      {linha ? (
        <>
          <div className="campo"><span className="rotulo">Disjuntor</span><span>{d ? [`${paraCampo(d.in)} A`, curvaDita(d.in, d.curva) && `curva ${d.curva}`].filter(Boolean).join(', ') : '–'}</span></div>
          <div className="campo"><span className="rotulo">Curto no ponto</span><strong>{textoDoCurto(linha.noInicio.maxima, linha.casas?.maxima)}</strong></div>
          <ListaDeKa alvo={alvo} linha={linha} estudo={estudo} editar={editar} de={titulo} />
          <Veredito classe={classeDoCurto(linha)} />
        </>
      ) : <span className="ajuda resto">Sem carga: nada a verificar.</span>}
      <div className="resto">
        {linha && linha.interrupcao.classe !== 'atende' && <p>{linha.interrupcao.naTela ?? linha.interrupcao.texto}</p>}
        {disparo && <p>O disparo no fim da linha {FRASE[disparo]}: veja abaixo.</p>}
        {avisos.map((m) => <p className="ajuda" key={m}>{m}</p>)}
        {linha?.especificacao && <Especificacao texto={linha.especificacao} de={titulo} />}
        {editar && linha && <EscolhaDaLinha alvo={alvo} estudo={estudo} editar={editar} />}
        {editar && retirar && (
          <button type="button" aria-label={`Retirar da análise: ${titulo}`} onClick={() => aoRetirar(retirar)}>Retirar da análise</button>
        )}
      </div>
    </div>
  );
}

function Pontos(props: DaAba) {
  const { estudo, curto, editar } = props;
  const { projeto } = estudo;
  // As da fonte ficam com ela, no alto.
  const gerais = curto.pendencias.filter((x) => x.alvoId === null && !x.mensagem.startsWith(DA_FONTE));
  const quadros = quadrosEmOrdem(estudo);
  const outros = quadros.flatMap((q) => projeto.circuitos.filter((c) => c.quadroId === q.id && !circuitoAnalisado(projeto, c)));
  const comI2t = Object.values(curto.linhas).some((x) => x.especificacao?.includes('I²t'));
  const retirada = useRetirada(estudo, editar);
  // A lista só escolhe: no Windows, as setas na lista fechada já a mudariam.
  const [escolhido, escolher] = useState('');
  const aAnalisar = outros.some((c) => c.id === escolhido) ? escolhido : '';
  return (
    <>
      <h3>Corrente em cada ponto</h3>
      {gerais.length > 0 && <div className="alerta" role="status"><ul>{gerais.map((x) => <li key={x.mensagem}>{x.mensagem}</li>)}</ul></div>}
      {quadros.map((q) => {
        const nome = nomeDoQuadro(q);
        const { maxima = null } = curto.quadros[q.id] ?? {};
        const itens = itensDe(estudo, curto, q);
        return (
          <section key={q.id} className="ponto" aria-label={`Quadro ${nome}`}>
            <h4>
              <span>Quadro {nome}</span>
              <span className="valor"><small>Curto no quadro</small><strong>{textoDoCurto(maxima, casasNoPonto(curto, maxima))}</strong></span>
              {maxima !== null && <span className="minimo">Disjuntores neste quadro: {paraCampo(kaMinimo(maxima))} kA ou mais</span>}
            </h4>
            {itens.map((i) => <Disjuntor key={i.alvo} {...i} {...props} aoRetirar={retirada.retirar} />)}
            {curto.avisosDosQuadros[q.id] && <p className="aviso">{curto.avisosDosQuadros[q.id]}</p>}
          </section>
        );
      })}
      {comI2t && <p className="ajuda">{AJUDA_DO_I2T}</p>}
      {editar && outros.length > 0 && (
        <div className="analisar-outro">
          <Selecao rotulo="Analisar outro circuito" valor={aAnalisar} aoMudar={escolher}
            opcoes={[['', 'Escolha…'], ...outros.map((c): [string, string] => [c.id, nomeDoAlvo(projeto, c.id)])]} />
          <button type="button" disabled={!aAnalisar} onClick={() => { editar(analisar(aAnalisar)); escolher(''); }}>Analisar</button>
        </div>
      )}
      {retirada.dialogo}
    </>
  );
}

// ---- Disparo ----

function DisparoDaLinha({ alvo, titulo, linha, estudo, editar }: { alvo: string; titulo: string; linha: CurtoNaLinha } & Pick<DaAba, 'estudo' | 'editar'>) {
  const secoes = useSecoes(linha, estudo.projeto, estudo.rascunhos, alvo);
  const { classe, texto } = linha.disparo!;
  // A primeira sugestão da interrupção já está no alto.
  const sugestoes = [...linha.sugestoes.slice(linha.interrupcao.classe === 'nao-atende' ? 1 : 0), ...secoes];
  return (
    <div role="group" aria-label={`Disparo de ${titulo}`} className="disparo-da-linha">
      <div className="cabecalho"><strong>{titulo}</strong><Veredito classe={classe} /></div>
      <p>Ik mínima no fim <strong>{textoDaCorrente(linha.minimaNoFim, linha.casas?.minima)}</strong></p>
      {classe !== 'atende' && <p>{texto}</p>}
      {sugestoes.length > 0 && <ul className="sugestoes" aria-label="O que resolve">{sugestoes.map((s) => <li key={s}>{s}</li>)}</ul>}
      {editar && <DisparoProprio alvo={alvo} estudo={estudo} editar={editar} />}
    </div>
  );
}

function Disparo({ estudo, curto, editar }: Pick<DaAba, 'estudo' | 'curto' | 'editar'>) {
  const { projeto, rascunhos } = estudo;
  const ligado = projeto.curto!.verificarDisparo === true;
  const linhas = quadrosEmOrdem(estudo).flatMap((q) => itensDe(estudo, curto, q)).filter((i) => i.linha?.disparo);
  const prende = prendeOCurto(projeto);
  const porEscrever = ligado && Object.entries(rascunhos).some(([alvo, campos]) =>
    Object.keys(campos).some((c) => /(^fonte\.minima|[.:]disparo)$/.test(c) && prende(alvo, c)));
  return (
    <Recolhido titulo="Verificar o disparo no fim da linha" erro={porEscrever || linhas.some((i) => i.linha!.disparo!.classe !== 'atende')}>
      {editar && (
        <Marca rotulo="Verificar o disparo" marcada={ligado} aoMudar={(v) => editar(verificarDisparo(v))}
          ajuda="Confere se um curto no fim da linha ainda desarma o disjuntor na hora." />
      )}
      {linhas.map((i) => <DisparoDaLinha key={i.alvo} alvo={i.alvo} titulo={i.titulo} linha={i.linha!} estudo={estudo} editar={editar} />)}
    </Recolhido>
  );
}

export function Curto({ estudo, resultado, catalogo, editar, aoIr }: {
  estudo: EstudoQuadros; resultado: ResultadoProjeto; catalogo: Cabo[]; editar?: Editar; aoIr: (alvoId: string) => void;
}) {
  const ligado = estudo.projeto.curto?.ligado === true;
  const curto = ligado ? resultado.curto : undefined;
  const avisos = curto ? [...Object.values(curto.semProtecao), ...curto.avisos] : [];
  return (
    <div className="formulario curto">
      {editar ? (
        <Marca rotulo="Verificar curto-circuito" marcada={ligado} aoMudar={(v) => editar(ligarCurto(v))}
          ajuda="Mostra o curto em cada quadro, para escolher os disjuntores. Não muda o dimensionamento." />
      ) : !ligado && <p className="ajuda">A verificação de curto-circuito está desligada neste projeto.</p>}
      {curto && (
        <>
          {editar ? <Fonte estudo={estudo} editar={editar} catalogo={catalogo} curto={curto} />
            : <ResumoDaFonte estudo={estudo} curto={curto} comNome />}
          <Pontos estudo={estudo} curto={curto} editar={editar} aoIr={aoIr} />
          {(editar || estudo.projeto.curto!.verificarDisparo) && <Disparo estudo={estudo} curto={curto} editar={editar} />}
        </>
      )}
      {ligado && editar && (
        <Recolhido titulo="Catálogos de disjuntores" erro={porTerminar(estudo, 'disjuntores.')}>
          <Linhas estudo={estudo} editar={editar} />
        </Recolhido>
      )}
      {avisos.length > 0 && (
        <div className="aviso">
          <ul aria-label="Avisos do curto-circuito">{avisos.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
