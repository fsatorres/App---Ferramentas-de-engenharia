// O detalhe de um trecho: um circuito, com as cargas, ou o alimentador de um quadro. Cabo, proteção, instalação,
// resultado e memória de cálculo.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { lerDescricoes } from '../../estudos/estudos';
import type { EstudoQuadros } from '../../estudos/tipos';
import type { Instalacao } from '../../modulos/ampacidade/calculo';
import { carregadosDe, type ResultadoProjeto, type ResultadoTrecho } from '../../modulos/quadros/calculo';
import {
  alimentadorComNeutro, alvoDoGeral, alvoDoSecundario, circuitoAnalisado, cabosEmUso, chaveDeTexto, type Circuito, type Fase, type Quadro, type Trecho,
} from '../../modulos/quadros/projeto';
import {
  avisoDoGeral, dicasDeSecao, geralDoQuadro, motivoDoConjunto, notaADistribuir, passosDaMemoria, passosDosMotores, secoesDoTrecho,
  situacaoDoAlimentador, situacaoDoCircuito, situacaoNoAlimentador, situacaoDoTrecho, tensaoDaEntrada, tensaoDoBarramento, tensoesDoCircuito,
} from '../../modulos/quadros/resumo';
import { formatar, paraCampo } from '../../nucleo/numeros';
import type { Cabo } from '../../nucleo/tipos';
import { Campo, Selecao } from '../Campo';
import {
  NOMES, opcoesDeMetodo, opcoesInst, visivel, type CampoInst,
} from '../camposInstalacao';
import type { Campos } from '../campos';
import { Dialogo } from '../Dialogo';
import { ajudaDoMetodo, CLASSE_DO_GRUPO, UM_POR_ELETRODUTO } from '../FormularioInstalacao';
import { Memoria } from '../ResultadoQueda';
import { SeletorFamilia } from '../SeletorCabo';
import { useConsulta } from '../useConsulta';
import { TabelaDeCargas } from './Cargas';
import { BlocoDoCurto, useRetirada } from './CurtoDaLinha';
import { escolhaDeDisjuntor, opcoesDeDisjuntor } from './ListaDeDisjuntor';
import { DadosDoTransformador } from './DadosDoTransformador';
import {
  atualizarFamilia, caboDesatualizado, escolherFamilia, escolherGeral, escreverNoTrecho, escreverObservacao,
  marcarTrafo, mudarCircuito,
  AVISO_DO_MOTIVO, levaOMotivo, mudarInstalacao, mudarTrafo, mudarTrecho, retirarTrafo, temAutomatico, trafoAlterado, analisar,
} from './edicao';
import { AvisoDoCircuito, useAvisos } from './avisos';
import { CampoNumero, Marca } from './Entradas';
import { FASES_POSSIVEIS, nomeDoCircuito, nomeDoQuadro, textoDasFases } from './rotulos';
import type { Editar } from './useProjeto';

const EXPLICACAO_DO_ELETRODUTO = 'O nome vale para o projeto inteiro: o mesmo nome em quadros diferentes é o mesmo conduto. '
  + 'O app conta juntos os trechos com o mesmo nome, e isso exige o agrupamento em feixe. Sem nome, informe o número de circuitos agrupados.';
const CONDICOES_DO_NEUTRO = [
  'Em serviço normal, a carga fica praticamente equilibrada entre as três fases.',
  'Os harmônicos de ordem três e múltiplos não passam de 15% da corrente das fases.',
  'O neutro está protegido contra sobrecorrente.',
];

// Os nomes que o formulário de instalação usa, para aproveitar dele as opções e o que aparece em cada método.
function camposDaInstalacao(t: Trecho, carregados: number, isolacao: string): Campos {
  const i = t.instalacao;
  return {
    instMetodo: i.metodo, instTipoCabo: i.tipoCabo, instClasse: String(i.classe), instAgrupamento: i.agrupamento,
    instDisposicao: i.disposicao ?? '', instDistancia: i.distancia ?? '', instCarregados: String(carregados), isolacao,
    instEscolhas: 'instTipoCabo instClasse instAgrupamento instDisposicao instDistancia instCarregados',
  };
}

function CabosEInstalacao({ alvoId, trecho, carregados, estudo, catalogo, editar, secoes, secao, disjuntor, dica, ajudaDoDisjuntor, semNeutro, semCurva, curvaVerificada }: {
  alvoId: string; trecho: Trecho; carregados: number; estudo: EstudoQuadros; catalogo: Cabo[]; editar: Editar;
  secoes: number[]; secao: number | undefined; disjuntor: number | undefined; dica: string | undefined;
  ajudaDoDisjuntor?: string; semNeutro?: boolean; semCurva?: boolean; curvaVerificada?: boolean;
}) {
  const { projeto } = estudo;
  const descricoes = useConsulta(lerDescricoes);
  const rascunhos = estudo.rascunhos[alvoId];
  const disponiveis = [...projeto.cabos, ...catalogo];
  const daOrigem = disponiveis.filter((c) => chaveDeTexto(c.origem) === chaveDeTexto(trecho.origemCabo));
  const origens = [...new Set([...disponiveis.map((c) => c.origem), ...(trecho.origemCabo ? [trecho.origemCabo] : [])])]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const arranjos = [...new Set(daOrigem.map((c) => c.arranjo))];
  const automatico = temAutomatico(trecho.origemCabo, daOrigem);
  const cabo = cabosEmUso([trecho], projeto.cabos)[0];
  const campos = camposDaInstalacao(trecho, carregados, cabo?.isolacao ?? '');

  const numero = (campo: 'comprimento' | 'condutoresPorFase' | 'tempCondutor' | 'circuitosInformados', rotulo: string, unidade?: string) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} valor={trecho[campo]} rascunho={rascunhos?.[campo]}
      aoEscrever={(t) => editar(escreverNoTrecho(alvoId, campo, t))} />
  );
  const daInstalacao = (campo: 'temperatura' | 'resistividadeSolo', rotulo: string, unidade: string) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} valor={trecho.instalacao[campo] ?? null} rascunho={rascunhos?.[campo]}
      aoEscrever={(t) => editar(escreverNoTrecho(alvoId, campo, t))} />
  );
  const mudar = (parte: Partial<Trecho>) => editar(mudarTrecho(alvoId, (t) => ({ ...t, ...parte })));
  const instalar = (parte: Partial<Instalacao>) => editar(mudarInstalacao(alvoId, parte));
  const lista = (campo: CampoInst, chave: keyof Instalacao, rotulo = NOMES[campo], ajuda?: string) => visivel(campo, campos) && (
    <Selecao rotulo={rotulo} ajuda={ajuda} valor={campos[campo]} opcoes={opcoesInst(campo, campos)}
      aoMudar={(v) => instalar({ [chave]: campo === 'instClasse' ? Number(v) : v || undefined })} />
  );
  const fixadaFora = trecho.secao !== null && !secoes.includes(trecho.secao) ? [trecho.secao] : [];
  const doDisjuntor = opcoesDeDisjuntor(trecho, disjuntor, projeto.disjuntores);
  const daCurva = semCurva ? 'A letra não entra na conta: a linha de disjuntores usada não tem curva.'
    : curvaVerificada ? 'A curva entra no disparo do curto-circuito.' : 'A curva é só registrada: não é verificada.';
  const agrupamento = trecho.instalacao.agrupamento;
  const paralelos = !trecho.eletroduto.trim() && trecho.circuitosInformados !== null
    && trecho.circuitosInformados < trecho.condutoresPorFase;

  return (
    <>
      <fieldset>
        <legend>Cabo e proteção</legend>
        <SeletorFamilia
          origem={trecho.origemCabo} origens={origens}
          aoMudarOrigem={(origemCabo) => editar(escolherFamilia(alvoId, { origemCabo }, catalogo))}
          arranjo={trecho.arranjo ?? ''}
          aoMudarArranjo={(a) => editar(escolherFamilia(alvoId, { arranjo: a || null }, catalogo))}
          arranjos={[
            ...(automatico || trecho.arranjo === null
              ? [['', 'Automático: trifólio ou justapostos'] as [string, string]] : []),
            ...arranjos.map((a): [string, string] => [a, a]),
          ]}
        />
        {caboDesatualizado(projeto, trecho, catalogo) && (
          <div className="aviso" role="status">
            Este cabo foi alterado no catálogo. O projeto mantém a própria cópia.
            <button type="button" onClick={() => editar(atualizarFamilia(alvoId, catalogo))}>Atualizar e recalcular</button>
          </div>
        )}
        <div className="grade">
          {numero('comprimento', 'Comprimento', 'm')}
          {numero('condutoresPorFase', 'Condutores por fase')}
          {numero('tempCondutor', 'Temperatura do condutor', '°C')}
          <Selecao rotulo="Seção" ajuda={dica} title={dica} valor={trecho.secao === null ? '' : String(trecho.secao)}
            aoMudar={(v) => mudar({ secao: v ? Number(v) : null })}
            opcoes={[['', trecho.secao === null && secao ? `Automática (${paraCampo(secao)} mm²)` : 'Automática'],
              ...[...secoes, ...fixadaFora].map((s): [string, string] => [String(s), `${paraCampo(s)} mm²`])]} />
          <Selecao rotulo="Disjuntor" ajuda={[ajudaDoDisjuntor, daCurva].filter(Boolean).join(' ')} valor={doDisjuntor.valor}
            opcoes={doDisjuntor.opcoes} aoMudar={(v) => mudar(escolhaDeDisjuntor(v, trecho.curva))} />
          <Campo rotulo="Tipo do disjuntor" valor={trecho.tipoDisjuntor} aoMudar={(tipoDisjuntor) => mudar({ tipoDisjuntor })} />
        </div>
      </fieldset>

      <fieldset>
        <legend>Instalação</legend>
        <Selecao rotulo="Método (Tabela 33)" valor={trecho.instalacao.metodo}
          ajuda={ajudaDoMetodo(campos, descricoes.valor ?? {})} aoMudar={(metodo) => instalar({ metodo })}
          opcoes={opcoesDeMetodo(campos).map(([v, texto]) => [v, v ? texto : 'Escolha…'])} />
        {descricoes.erro && <p className="alerta" role="alert">As descrições da Tabela 33 não puderam ser lidas. {descricoes.erro}</p>}
        <div className="grade larga">
          <Selecao rotulo={NOMES.instTipoCabo} valor={campos.instTipoCabo} opcoes={opcoesInst('instTipoCabo', campos)}
            aoMudar={(v) => instalar({ tipoCabo: v as Instalacao['tipoCabo'] })} />
          {lista('instClasse', 'classe', undefined, CLASSE_DO_GRUPO)}
          {lista('instDisposicao', 'disposicao')}
          {lista('instAgrupamento', 'agrupamento', undefined, agrupamento === 'eletrodutos-enterrados' ? UM_POR_ELETRODUTO : undefined)}
          {lista('instDistancia', 'distancia', agrupamento === 'eletrodutos-enterrados' ? 'Distância entre eletrodutos' : 'Distância entre cabos')}
        </div>
        <div className="grade">
          {visivel('instTemperaturaAr', campos) && daInstalacao('temperatura', 'Temperatura ambiente', '°C')}
          {visivel('instTemperaturaSolo', campos) && daInstalacao('temperatura', 'Temperatura do solo', '°C')}
          {visivel('instResistividade', campos) && daInstalacao('resistividadeSolo', 'Resistividade térmica do solo', 'K·m/W')}
        </div>
        <Campo rotulo="Eletroduto" valor={trecho.eletroduto} ajuda={EXPLICACAO_DO_ELETRODUTO}
          aoMudar={(t) => editar(escreverNoTrecho(alvoId, 'eletroduto', t))} />
        {trecho.eletroduto.trim() !== '' && agrupamento !== 'feixe' && (
          <div className="aviso" role="status">
            O eletroduto tem nome, mas o agrupamento não é em feixe.
            <button type="button" onClick={() => instalar({ agrupamento: 'feixe' })}>Mudar o agrupamento para feixe</button>
          </div>
        )}
        {!trecho.eletroduto.trim() && numero('circuitosInformados', 'Circuitos agrupados')}
        {paralelos && (
          <Marca rotulo="Conferi: há menos circuitos que condutores por fase porque os conjuntos estão separados"
            marcada={trecho.paralelosConferidos} aoMudar={(paralelosConferidos) => mudar({ paralelosConferidos })} />
        )}
        {!semNeutro && (
          <Marca rotulo="Neutro carregado por harmônicas" marcada={trecho.neutroCarregado}
            aoMudar={(neutroCarregado) => mudar({ neutroCarregado })} />
        )}
      </fieldset>
    </>
  );
}

// O disjuntor na entrada do quadro, além do que protege o alimentador no quadro de cima. Não muda o dimensionamento.
function DisjuntorGeral({ quadro, resultado, estudo, editar }: {
  quadro: Quadro; resultado: ResultadoProjeto; estudo: EstudoQuadros; editar: Editar;
}) {
  const { projeto, rascunhos } = estudo;
  const { id, alimentador } = quadro;
  const [perguntando, perguntar] = useState(false);
  const geral = alvoDoGeral(id);
  const curto = resultado.quadros[id]?.curtoDoGeral;
  const tem = quadro.geral !== null;
  const fixado = quadro.geral?.corrente ?? null;
  const automatico = geralDoQuadro({ ...quadro, geral: undefined }, resultado.quadros[id])?.corrente;
  const correntes = [...new Set([...projeto.disjuntores, ...(fixado === null ? [] : [fixado])])].sort((a, b) => a - b);
  const aviso = avisoDoGeral(quadro, resultado);
  return (
    <fieldset>
      <legend>Entrada do quadro</legend>
      <Marca rotulo="Disjuntor geral na entrada do quadro" marcada={tem}
        aoMudar={(marcado) => {
          // Os dados próprios dele, do curto-circuito, vão junto.
          if (!marcado && (projeto.curto?.particulares[geral] || rascunhos[geral])) perguntar(true);
          else editar(escolherGeral(id, marcado ? undefined : null));
        }} />
      {perguntando && (
        <Dialogo titulo="Retirar o disjuntor geral" aoCancelar={() => perguntar(false)}
          acoes={[{
            texto: 'Retirar', perigo: true,
            aoEscolher: () => {
              perguntar(false);
              editar(escolherGeral(id, null));
            },
          }]}>
          <p>Retirar o disjuntor geral? Os dados dele no curto-circuito serão apagados. Não há como desfazer.</p>
        </Dialogo>
      )}
      {tem && (
        <div className="grade larga">
          <Selecao rotulo="Corrente do disjuntor geral" valor={fixado === null ? '' : String(fixado)}
            ajuda={`3 polos. Automático: a corrente do disjuntor do alimentador${alimentador.disjuntor === null ? '' : ', que está fixado'}.`}
            aoMudar={(v) => editar(escolherGeral(id, v ? { corrente: Number(v) } : undefined))}
            opcoes={[['', automatico == null ? 'Automático' : `Automático (${paraCampo(automatico)} A)`],
              ...correntes.map((d): [string, string] => [String(d), `${paraCampo(d)} A`])]} />
        </div>
      )}
      {aviso && <p className="aviso" role="status">{aviso}</p>}
      {curto && <BlocoDoCurto titulo="Curto-circuito no disjuntor geral" alvo={geral} linha={curto} estudo={estudo} editar={editar} />}
    </fieldset>
  );
}

// A redução do neutro só vale com as três condições; o projeto guarda apenas o conjunto.
function NeutroReduzido({ marcado, aoMudar }: { marcado: boolean; aoMudar: (reduzir: boolean) => void }) {
  const [marcadas, definir] = useState(() => CONDICOES_DO_NEUTRO.map(() => marcado));
  const valem = marcado ? CONDICOES_DO_NEUTRO.map(() => true) : marcadas;
  return (
    <fieldset>
      <legend>Neutro reduzido (NBR 5410, 6.2.6.2.6)</legend>
      <p className="ajuda">O neutro só fica menor que a fase com as três condições confirmadas.</p>
      {CONDICOES_DO_NEUTRO.map((texto, i) => (
        <Marca key={texto} rotulo={texto} marcada={valem[i]} aoMudar={(v) => {
          const novas = valem.map((antes, j) => (j === i ? v : antes));
          definir(novas);
          aoMudar(novas.every(Boolean));
        }} />
      ))}
    </fieldset>
  );
}

// O que é de um trecho: pendências, cabo e proteção, instalação, resultado e memória.
// As pendências e os avisos de um trecho, com a troca que as resolve. `motivo`: a reprovação dita noutro trecho.
function Alertas({ alvoId, r, editar, nota, motivo = [] }: {
  alvoId: string; r: ResultadoTrecho; editar: Editar; nota?: string | null; motivo?: string[];
}) {
  const sugestao = r.dimensionado?.sugestao;
  const pendencias = [...r.pendencias, ...motivo];
  return (
    <>
      {pendencias.length > 0 && (
        <div className="alerta" role="status">
          <ul>{pendencias.map((m) => <li key={m}>{m}</li>)}</ul>
          {sugestao && (
            <button type="button" onClick={() => editar(mudarTrecho(alvoId, (t) => ({
              ...t, secao: t.secao === null ? null : sugestao.secao, disjuntor: t.disjuntor === null ? null : sugestao.in,
            })))}>
              Usar {paraCampo(sugestao.secao)} mm² e {paraCampo(sugestao.in)} A
            </button>
          )}
        </div>
      )}
      {nota && <p className="aviso">{nota}</p>}
      {r.avisos.map((m) => <p className="aviso" key={m}>{m}</p>)}
    </>
  );
}

// `motores`: o circuito cuja potência elétrica dos motores abre a memória. `deCircuito`: a memória é de circuito, e não
// de alimentador. `semAlertas`: quem chama já os mostrou.
function DoTrecho({ alvoId, trecho, r, carregados, fases, circuito, motores = circuito, deCircuito = Boolean(circuito), estudo, catalogo, editar, nota, motivo, antes, depois, ajudaDoDisjuntor, semNeutro, recolhida, semAlertas, parte }: {
  alvoId: string; trecho: Trecho; r: ResultadoTrecho; carregados: 2 | 3 | 4; fases: number; circuito?: Circuito;
  parte?: 'antes' | 'depois'; // com transformador antes da carga
  motores?: Circuito; deCircuito?: boolean; motivo?: string[]; semAlertas?: boolean;
  estudo: EstudoQuadros; catalogo: Cabo[]; editar: Editar;
  nota?: string | null; antes?: ReactNode; depois?: ReactNode; ajudaDoDisjuntor?: string; semNeutro?: boolean; recolhida?: boolean;
}) {
  const { projeto } = estudo;
  const d = r.dimensionado;
  const memoria = () => <Memoria passos={[...(motores ? passosDosMotores(motores) : []), ...passosDaMemoria(d!, !deCircuito || Boolean(recolhida), parte)]} />;
  const reduzivel = fases === 3 && !semNeutro && (trecho.neutroReduzido || (d !== null && d.secao > 25));

  return (
    <>
      {!semAlertas && <Alertas alvoId={alvoId} r={r} editar={editar} nota={nota} motivo={motivo} />}
      {antes}

      <CabosEInstalacao key={alvoId} alvoId={alvoId} trecho={trecho} carregados={carregados} estudo={estudo} catalogo={catalogo}
        editar={editar} secoes={secoesDoTrecho(trecho, projeto.cabos)} secao={d?.secao} disjuntor={d?.in}
        dica={dicasDeSecao(projeto)(trecho, r, carregados)} ajudaDoDisjuntor={ajudaDoDisjuntor} semNeutro={semNeutro} semCurva={r.curto?.disjuntor?.curva === null}
        curvaVerificada={Boolean(r.curto?.disparo)} />
      {depois}
      {reduzivel && (
        <NeutroReduzido key={`neutro ${alvoId}`} marcado={trecho.neutroReduzido}
          aoMudar={(neutroReduzido) => editar(mudarTrecho(alvoId, (t) => ({ ...t, neutroReduzido })))} />
      )}

      {d && (
        <>
          <h3>Resultado</h3>
          <dl className="numeros">
            <div><dt>Corrente de projeto</dt><dd>{formatar(r.ib, 2)} A</dd></div>
            <div><dt>Capacidade do cabo</dt><dd>{formatar(d.iz, 2)} A</dd></div>
            <div><dt>Seção</dt><dd>{paraCampo(d.secao)} mm²</dd></div>
            <div><dt>Disjuntor</dt><dd>{paraCampo(d.in)} A</dd></div>
            <div><dt>Neutro</dt><dd>{d.neutro === null ? '–' : `${paraCampo(d.neutro)} mm²`}</dd></div>
            <div><dt>Terra</dt><dd>{paraCampo(d.terra)} mm²</dd></div>
            <div><dt>Queda do trecho{d.calculo.faseNeutro && ' (fase-neutro)'}</dt><dd>{formatar(r.quedaPct, 2)}%</dd></div>
            <div><dt>Queda acumulada</dt><dd>{r.quedaAcumuladaPct ? `${formatar(r.quedaAcumuladaPct, 2)}%` : '–'}</dd></div>
          </dl>
          <p className="ajuda">{!deCircuito && d.criterio === 'queda' ? 'A seção foi aumentada para a queda acumulada não chegar ao total.' : CRITERIOS[d.criterio]}</p>
          {/* Dois trechos no mesmo detalhe: recolhida, a memória do primeiro não esconde o segundo. */}
          {recolhida ? <details><summary>Memória de cálculo</summary>{memoria()}</details> : <><h3>Memória de cálculo</h3>{memoria()}</>}
        </>
      )}
      {r.curto && <BlocoDoCurto alvo={alvoId} linha={r.curto} estudo={estudo} editar={editar} />}
    </>
  );
}

// A caixa que põe ou tira o transformador antes do quadro ou antes da carga; tirar um já preenchido pede confirmação.
function TemTransformador({ dono, estudo, editar }: { dono: Quadro | Circuito; estudo: EstudoQuadros; editar: Editar }) {
  const avisos = useAvisos();
  const caixa = useRef<HTMLElement | null>(null);
  const [perguntando, definir] = useState(false);
  const { id, transformador: trafo } = dono;
  const circuito = 'cargas' in dono ? dono : null;
  // O último transformador de quadro leva o motivo de recomeçar a queda.
  const comOMotivo = !circuito && levaOMotivo(estudo.projeto, [id]);
  const retirar = () => {
    if (circuito) avisos.retirar(id, caixa.current);
    else editar(retirarTrafo(id));
  };
  return (
    <>
      <Marca rotulo={circuito ? 'Transformador antes da carga' : 'Transformador antes deste quadro'} marcada={Boolean(trafo)} aoMudar={(marcado) => {
        caixa.current = document.activeElement as HTMLElement | null;
        if (marcado) {
          if (circuito) avisos.marcar(id);
          else editar(marcarTrafo(id));
        } else if (trafoAlterado(estudo, id) || comOMotivo) definir(true);
        else retirar();
      }} />
      {perguntando && (
        <Dialogo titulo="Retirar o transformador" aoCancelar={() => definir(false)}
          acoes={[{
            texto: 'Retirar', perigo: true,
            aoEscolher: () => {
              definir(false);
              retirar();
            },
          }]}>
          <p>Retirar o transformador {circuito ? 'deste circuito' : 'antes deste quadro'}? Os dados dele e do trecho depois dele serão apagados.{comOMotivo && AVISO_DO_MOTIVO} Não há como desfazer.</p>
        </Dialogo>
      )}
    </>
  );
}

// `focar`: false quando a pessoa já passou para outra coisa enquanto o detalhe carregava.
export function DetalheTrecho({ alvoId, estudo, resultado, catalogo, editar, aoFechar, focar = true }: {
  alvoId: string; estudo: EstudoQuadros; resultado: ResultadoProjeto; catalogo: Cabo[]; editar: Editar; aoFechar: () => void; focar?: boolean;
}) {
  const avisos = useAvisos();
  const retirada = useRetirada(estudo, editar);
  const { projeto } = estudo;
  const circuito: Circuito | undefined = projeto.circuitos.find((c) => c.id === alvoId);
  const quadro = projeto.quadros.find((q) => q.id === alvoId);
  const titulo = useRef<HTMLHeadingElement>(null);
  // Aberto pela situação ou pelas verificações, o detalhe vem para a vista.
  useEffect(() => {
    if (!focar) return;
    titulo.current?.focus();
    titulo.current?.scrollIntoView?.({ block: 'start' });
  }, [alvoId, focar]);
  const trecho = circuito?.trecho ?? quadro?.alimentador;
  const r = circuito ? resultado.circuitos[alvoId] : resultado.quadros[alvoId];
  if (!trecho || !r) return null;

  const fases = circuito ? circuito.fases.length : 3;
  // O transformador antes da carga, com o trecho 2 dele.
  const daCarga = circuito?.transformador;
  const doCircuito = resultado.circuitos[alvoId];
  const semNeutro = quadro ? !alimentadorComNeutro(quadro) : Boolean(daCarga) && !circuito!.comNeutro;
  const carregados = semNeutro && (quadro || daCarga?.ligacao === 'triangulo-estrela') ? 3
    : carregadosDe(fases, circuito?.comNeutro ?? true, trecho.neutroCarregado);
  const situacao = quadro ? situacaoDoAlimentador(projeto, resultado.quadros[alvoId]) : situacaoDoCircuito(projeto, doCircuito);
  const nota = circuito ? null : notaADistribuir(projeto);
  const nome = circuito ? nomeDoCircuito(circuito) : `Alimentador de ${nomeDoQuadro(quadro!)}`;
  const comum = { estudo, catalogo, editar };
  // O trecho depois do transformador, do secundário ao barramento.
  const doSecundario = quadro?.transformador && { alvo: alvoDoSecundario(quadro.id), trecho: quadro.transformador.secundario, r: resultado.quadros[quadro.id].secundario! };
  const alimentador = quadro ? resultado.quadros[alvoId] : doCircuito;
  const lado = (titulo: string, rl: ResultadoTrecho, conteudo: ReactNode) => (
    <section className="detalhe" aria-label={titulo}>
      <div className="cabecalho">
        <h3>{titulo}</h3>
        <span className={`situacao-trecho ${situacaoDoTrecho(projeto, rl).classe}`}>
          {situacaoNoAlimentador(projeto, alimentador, rl).texto}
        </span>
      </div>
      {conteudo}
    </section>
  );

  return (
    <section className="detalhe" aria-label={`Detalhe: ${nome}`}>
      <div className="cabecalho">
        <h3 ref={titulo} tabIndex={-1}>{nome}</h3>
        <span className={`situacao-trecho ${situacao.classe}`}>{situacao.texto}</span>
        <button type="button" onClick={aoFechar}>Fechar o detalhe</button>
      </div>
      {quadro && <TemTransformador key={`marca ${quadro.id}`} dono={quadro} estudo={estudo} editar={editar} />}

      {quadro && doSecundario ? (
        <>
          {nota && <p className="aviso">{nota}</p>}
          <DadosDoTransformador key={`trafo ${quadro.id}`} dono={quadro} estudo={estudo} resultado={resultado} editar={editar} />
          {lado(`Antes do transformador (${tensaoDaEntrada(projeto, quadro.id, estudo.rascunhos)})`, r, (
            <DoTrecho {...comum} alvoId={alvoId} trecho={trecho} r={r} carregados={carregados} fases={fases} semNeutro={semNeutro} recolhida />
          ))}
          {lado(`Depois do transformador (${tensaoDoBarramento(projeto, quadro.id, estudo.rascunhos)})`, doSecundario.r, (
            <DoTrecho {...comum} recolhida alvoId={doSecundario.alvo} trecho={doSecundario.trecho} r={doSecundario.r} fases={3}
              carregados={carregadosDe(3, true, doSecundario.trecho.neutroCarregado)}
              ajudaDoDisjuntor="É o disjuntor geral do quadro: não pode ser retirado." />
          ))}
        </>
      ) : circuito ? (
        <>
          {!daCarga && <Alertas alvoId={alvoId} r={r} editar={editar} />}
          <div className="grade">
            <Campo rotulo="Número do circuito" valor={circuito.numero} aoMudar={(numero) => editar(mudarCircuito(alvoId, { numero }))} />
            <Campo rotulo="Nome do circuito" valor={circuito.nome} aoMudar={(n) => editar(mudarCircuito(alvoId, { nome: n }))} />
            <Selecao rotulo="Uso" valor={circuito.uso} opcoes={[['forca', 'Força e tomadas'], ['iluminacao', 'Iluminação']]}
              aoMudar={(uso) => editar(mudarCircuito(alvoId, { uso: uso as Circuito['uso'] }))} />
            <Selecao rotulo="Fases" valor={textoDasFases(circuito.fases)}
              opcoes={FASES_POSSIVEIS.map((f) => [f, f])}
              aoMudar={(f) => {
                const novas = [...f] as Fase[];
                avisos.trocarFases(alvoId, novas);
              }} />
          </div>
          <AvisoDoCircuito id={alvoId} lugar="fases" />
          <Marca rotulo="Com neutro" marcada={circuito.comNeutro}
            aoMudar={(comNeutro) => editar(mudarCircuito(alvoId, { comNeutro }))} />
          <Campo rotulo="Observação no unifilar" maxLength={60} valor={circuito.observacao ?? ''}
            aoMudar={(t) => editar(escreverObservacao(alvoId, t))} />
          {projeto.curto?.ligado && (
            <Marca rotulo="Analisar curto-circuito" marcada={circuitoAnalisado(projeto, circuito)}
              aoMudar={(sim) => (sim ? editar(analisar(alvoId)) : retirada.retirar(alvoId))} />
          )}
          {retirada.dialogo}
          <TabelaDeCargas key={alvoId} nome="Cargas do circuito" alvo={alvoId} cargas={circuito.cargas} rascunhos={estudo.rascunhos}
            editar={editar} adicionar="Adicionar carga" />
          <TemTransformador key={`marca ${alvoId}`} dono={circuito} estudo={estudo} editar={editar} />
          <AvisoDoCircuito id={alvoId} lugar="marca" />
          {daCarga ? (
            <>
              <DadosDoTransformador key={`trafo ${alvoId}`} dono={circuito} estudo={estudo} resultado={resultado} editar={editar} />
              {lado(`Do quadro ao transformador (${tensoesDoCircuito(projeto, circuito, estudo.rascunhos).antes})`, r, (
                <DoTrecho {...comum} recolhida deCircuito parte="antes" alvoId={alvoId} trecho={trecho} r={r} carregados={carregados} fases={fases}
                  semNeutro={semNeutro} motivo={motivoDoConjunto(doCircuito, r)} />
              ))}
              {lado(`Do transformador à carga (${tensoesDoCircuito(projeto, circuito, estudo.rascunhos).depois})`, doCircuito.secundario!, (
                <DoTrecho {...comum} recolhida deCircuito parte="depois" motores={circuito} alvoId={alvoDoSecundario(alvoId)} trecho={daCarga.secundario}
                  r={doCircuito.secundario!} motivo={motivoDoConjunto(doCircuito, doCircuito.secundario!)}
                  fases={daCarga.ligacao === 'monofasico' ? 2 : 3} semNeutro={!daCarga.comNeutro}
                  carregados={daCarga.ligacao === 'monofasico' ? 2 : carregadosDe(3, daCarga.comNeutro, daCarga.secundario.neutroCarregado)}
                  ajudaDoDisjuntor="É o disjuntor depois do transformador: protege o trecho até a carga."
                  antes={(
                    <Marca rotulo="Com neutro depois do transformador" marcada={daCarga.comNeutro}
                      aoMudar={(comNeutro) => editar(mudarTrafo(alvoId, { comNeutro }))} />
                  )} />
              ))}
            </>
          ) : (
            <DoTrecho {...comum} semAlertas alvoId={alvoId} trecho={trecho} r={r} carregados={carregados} fases={fases} circuito={circuito} />
          )}
        </>
      ) : (
        <DoTrecho {...comum} alvoId={alvoId} trecho={trecho} r={r} carregados={carregados} fases={fases} nota={nota}
          depois={quadro && quadro.paiId !== null && <DisjuntorGeral quadro={quadro} resultado={resultado} estudo={estudo} editar={editar} />} />
      )}
    </section>
  );
}

const CRITERIOS = {
  'secao-minima': 'A seção é a mínima para o uso do circuito.',
  ampacidade: 'A seção foi definida pela capacidade de condução.',
  protecao: 'A seção foi definida pela proteção: o disjuntor pede mais capacidade.',
  queda: 'A seção foi definida pela queda de tensão.',
  fixada: 'A seção foi fixada por você.',
};
