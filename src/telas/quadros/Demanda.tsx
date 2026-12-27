// Cargas e demanda: dados da instalação, relação de carga, o que falta distribuir e as parcelas.
import { useId, useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { QUEDA_TOTAL } from '../../modulos/quadros/calculo';
import type { Circuito, Projeto, Quadro } from '../../modulos/quadros/projeto';
import { DO_PROJETO, ESPECIFICO, type ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import {
  cargaImpede, cargasPorTerminar, cargasQueImpedem, correnteDe, estruturaDasParcelas, instaladaNoQuadro, motivoForaDaDemanda, nomesDosQuadros, quadrosPorNivel,
  relacaoDeCarga,
  subarvore, tensaoDaEntrada, tensoesAoLado, textoDoRendimento,
} from '../../modulos/quadros/resumo';
import type { Atividade, Carga } from '../../modulos/quadros/tiposDeCarga';
import { formatar, paraCampo } from '../../nucleo/numeros';
import { Campo, Selecao } from '../Campo';
import { Dialogo } from '../Dialogo';
import { CelulasDoAjuste } from './Ajuste';
import { TabelaDeCargas } from './Cargas';
import {
  ajusteDe, chaveDoRascunho, distribuirCarga, escolherRecomeco, escreverDisjuntores, escreverNumero, mudarOrigem, noProjeto, voltarTodosOsFatores,
} from './edicao';
import { CampoNumero, Marca } from './Entradas';
import { ATIVIDADES, nomeDoAlvo, nomeDoQuadro, ORIGENS, TIPOS_DE_CARGA } from './rotulos';
import type { Editar } from './useProjeto';

const PRONTAS = ['220/127', '380/220'];
const DESPREZAR = 'Circuitos com corrente até 30% da própria capacidade deixam de contar para os demais (6.2.5.5.2). '
  + 'Isso deixa de valer se a carga deles crescer.';

// Caixa de várias linhas: num campo de uma, as linhas coladas se emendariam num número só.
function Disjuntores({ estudo, editar }: { estudo: EstudoQuadros; editar: Editar }) {
  const id = useId();
  const [texto, definir] = useState<string>();
  const rascunho = estudo.rascunhos[DO_PROJETO]?.disjuntores;
  return (
    <div className="campo">
      <label htmlFor={id}>Disjuntores disponíveis (A)</label>
      <textarea id={id} rows={2} value={texto ?? rascunho ?? estudo.projeto.disjuntores.map(paraCampo).join('; ')}
        aria-invalid={rascunho !== undefined || undefined} aria-describedby={`${id}-e`}
        onChange={(e) => {
          definir(e.target.value);
          editar(escreverDisjuntores(e.target.value));
        }}
        onBlur={() => definir(undefined)} />
      <span className="erro" id={`${id}-e`} aria-live="polite">
        {rascunho === undefined ? undefined
          : 'Informe correntes inteiras, maiores que zero, separadas por ponto e vírgula, espaço ou linha. Vírgula e ponto '
            + 'não são aceitos: “10,16” tanto pode ser um disjuntor como dois.'}
      </span>
    </div>
  );
}

function Instalacao({ estudo, editar }: { estudo: EstudoQuadros; editar: Editar }) {
  const { projeto: p } = estudo;
  const rascunhos = estudo.rascunhos[DO_PROJETO];
  const [outras, definirOutras] = useState(false);
  const par = `${p.tensaoLinha}/${p.tensaoFase}`;
  const livre = outras || !PRONTAS.includes(par) || rascunhos?.tensaoLinha !== undefined || rascunhos?.tensaoFase !== undefined;
  const mudar = (parte: Partial<Projeto>) => editar(noProjeto((antes) => ({ ...antes, ...parte })));
  const numero = (campo: 'tensaoLinha' | 'tensaoFase' | 'quedaInicialPct', rotulo: string, unidade: string) => (
    <CampoNumero rotulo={rotulo} unidade={unidade} valor={p[campo]} rascunho={rascunhos?.[campo]}
      aoEscrever={(t) => editar(escreverNumero(DO_PROJETO, campo, t, (antes, v) => ({ ...antes, [campo]: v })))} />
  );

  return (
    <fieldset>
      <legend>Instalação</legend>
      <div className="grade larga">
        <Selecao rotulo="Tensões (linha/fase)" valor={livre ? 'outras' : par}
          opcoes={[...PRONTAS.map((t): [string, string] => [t, `${t} V`]), ['outras', 'Outras']]}
          aoMudar={(v) => {
            definirOutras(v === 'outras');
            if (v === 'outras') return;
            const [linha, fase] = v.split('/');
            for (const [campo, texto] of [['tensaoLinha', linha], ['tensaoFase', fase]] as const) {
              editar(escreverNumero(DO_PROJETO, campo, texto, (antes, valor) => ({ ...antes, [campo]: valor })));
            }
          }} />
        <Selecao rotulo="Origem da instalação" valor={p.origem}
          ajuda={`Queda total admitida: ${QUEDA_TOTAL[p.origem]}%.`}
          opcoes={Object.entries(ORIGENS)} aoMudar={(origem) => editar(mudarOrigem(origem as Projeto['origem']))} />
        <Selecao rotulo="Atividade" valor={p.atividade} opcoes={Object.entries(ATIVIDADES)}
          ajuda="Define os fatores de iluminação, tomadas e ar-condicionado."
          aoMudar={(atividade) => mudar({ atividade: atividade as Atividade })} />
      </div>
      <div className="grade">
        {livre && numero('tensaoLinha', 'Tensão de linha', 'V')}
        {livre && numero('tensaoFase', 'Tensão de fase', 'V')}
        {numero('quedaInicialPct', 'Queda inicial', '%')}
      </div>
      <Disjuntores estudo={estudo} editar={editar} />
      {temTrafo(p) && <QuedaNoTransformador estudo={estudo} editar={editar} />}
      <Marca rotulo="Não contar, no eletroduto, os circuitos pouco carregados" marcada={p.desprezarLeves}
        aoMudar={(desprezarLeves) => mudar({ desprezarLeves })} ajuda={DESPREZAR} />
    </fieldset>
  );
}

const kw = (v: number) => (Number.isFinite(v) ? formatar(v, 2) : '–');
const temTrafo = (p: Projeto) => p.quadros.some((q) => q.transformador);
// O de dentro de um circuito também tem perdas, mas nele a contagem da queda não recomeça.
const temTrafoDeCircuito = (p: Projeto) => p.circuitos.some((c) => c.transformador);
const SO_DE_QUADRO = 'Vale só para transformador de quadro: o de um circuito não reinicia a contagem.';
const SOMAR = 'Somar desde a origem (padrão)';
const RECOMECAR = 'Recomeçar no secundário';

// Só com transformador no projeto. O motivo sai no relatório; sem ele, a queda continua somando desde a origem.
function QuedaNoTransformador({ estudo, editar }: { estudo: EstudoQuadros; editar: Editar }) {
  const motivo = estudo.projeto.recomecarNoTransformador?.motivo;
  return (
    <div className="grade larga">
      <Selecao rotulo="Queda de tensão depois do transformador" valor={motivo === undefined ? 'somar' : 'recomecar'}
        ajuda={['Use só se o tap do transformador compensar a queda até ele. A queda até o primário continua no limite total.',
          ...(temTrafoDeCircuito(estudo.projeto) ? [SO_DE_QUADRO] : [])].join(' ')}
        opcoes={[['somar', SOMAR], ['recomecar', RECOMECAR]]}
        aoMudar={(v) => editar(escolherRecomeco(v === 'somar' ? null : ''))} />
      {motivo !== undefined && (
        <Campo rotulo="Motivo" valor={motivo} erro={motivo.trim() ? undefined : 'Informe o motivo.'}
          aoMudar={(t) => editar(escolherRecomeco(t))} />
      )}
    </div>
  );
}

export function RelacaoDeCarga({ estudo, resultado }: { estudo: EstudoQuadros; resultado: ResultadoNaTela }) {
  const semCampo = (campo: string) => new Set(Object.keys(estudo.rascunhos).filter((id) => estudo.rascunhos[id][campo] !== undefined));
  const linhas = relacaoDeCarga(estudo.projeto, cargasPorTerminar(estudo.rascunhos), semCampo('quantidade'), semCampo('rendimento'));
  if (!linhas.length) return <p className="ajuda">Nenhuma carga lançada: elas entram pelos circuitos, na aba Quadros.</p>;
  return (
    <div className="rolagem">
      <table aria-label="Relação de carga">
        <thead><tr><th scope="col">Carga</th><th scope="col">Tipo</th><th scope="col">Qtd</th><th scope="col">Instalada (kW)</th></tr></thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave}>
              <th scope="row">
                {[l.descricao || TIPOS_DE_CARGA[l.tipo], l.cv && `${l.cv} cv`, textoDoRendimento(l), l.reserva && '(reserva)'].filter(Boolean).join(' ')}
              </th>
              <td>{TIPOS_DE_CARGA[l.tipo]}</td>
              <td>{Number.isFinite(l.quantidade) ? l.quantidade : '–'}</td>
              <td>{resultado.demanda ? kw(l.kw) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Ao lado da demanda “–”: que circuitos têm a carga a corrigir, cada um com o caminho até ele.
export function OQueImpede({ estudo, circuitos, aoIr, aDistribuir = [], consulta }: {
  estudo: EstudoQuadros; circuitos: Circuito[]; aoIr: (alvoId: string) => void;
  aDistribuir?: Carga[]; consulta?: boolean; // no celular não há onde corrigir a carga a distribuir
}) {
  const quais = cargasQueImpedem(estudo.projeto, estudo.rascunhos, circuitos);
  const semValor = cargasPorTerminar(estudo.rascunhos);
  const soltas = aDistribuir.flatMap((c, i) => (cargaImpede(c, semValor) ? [{ id: c.id, nome: `Carga a distribuir ${i + 1}` }] : []));
  if (!quais.length && !soltas.length) return null;
  const mostrar = (id: string) => {
    const campos = document.getElementById(`a-distribuir-${id}`);
    campos?.scrollIntoView?.({ block: 'center' });
    campos?.focus({ preventScroll: true });
  };
  return (
    <div className="erro">
      Demanda “–”: corrija a carga de
      <ul className="pendencias">
        {quais.map((x) => (
          <li key={x.alvoId}><button type="button" onClick={() => aoIr(x.alvoId)}>{x.nome}</button></li>
        ))}
        {soltas.map((x) => (
          <li key={x.id}>
            {consulta ? `${x.nome} (no notebook)` : <button type="button" onClick={() => mostrar(x.id)}>{x.nome}</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ResumoDaDemanda({ estudo, resultado, aoIr, consulta }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; aoIr: (alvoId: string) => void; consulta?: boolean;
}) {
  const d = resultado.demanda;
  return (
    <>
    <dl className="numeros">
      <div><dt>Carga instalada</dt><dd>{d ? `${kw(d.instaladaKw)} kW` : '–'}</dd></div>
      <div><dt>Demanda</dt><dd>{d ? `${kw(d.demandaKw)} kW` : '–'}</dd></div>
      <div><dt>Demanda (FP 0,92)</dt><dd>{d ? `${kw(d.demandaKva)} kVA` : '–'}</dd></div>
      {(temTrafo(estudo.projeto) || temTrafoDeCircuito(estudo.projeto)) && (
        <div><dt>Perdas nos transformadores, à parte</dt><dd>{resultado.perdas?.kw ? `${kw(resultado.perdas.kw)} kW` : '–'}</dd></div>
      )}
    </dl>
    {consulta && temTrafo(estudo.projeto) && (
      <p className="ajuda">
        Queda de tensão depois do transformador: {estudo.projeto.recomecarNoTransformador === undefined ? SOMAR
          : `${RECOMECAR}. Motivo: ${estudo.projeto.recomecarNoTransformador.motivo.trim() || '–'}`}
        {temTrafoDeCircuito(estudo.projeto) && `. ${SO_DE_QUADRO}`}
      </p>
    )}
    {!d && (
      <OQueImpede estudo={estudo} circuitos={estudo.projeto.circuitos} aDistribuir={estudo.projeto.aDistribuir}
        aoIr={aoIr} consulta={consulta} />
    )}
    </>
  );
}

// Como a demanda do projeto se forma, quadro a quadro.
export function DemandaPorQuadro({ estudo, resultado, aoAbrir }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; aoAbrir: (quadroId: string) => void;
}) {
  const { projeto: p, rascunhos } = estudo;
  if (p.quadros.length < 2) return null;
  const semValor = cargasPorTerminar(rascunhos);
  const nomes = nomesDosQuadros(p);
  const tensao = tensoesAoLado(p, rascunhos);
  const comPerdas = temTrafo(p);
  return (
    <>
      <h3>Demanda por quadro</h3>
      <div className="rolagem">
        <table aria-label="Demanda por quadro">
          <thead>
            <tr>
              <th scope="col">Quadro</th><th scope="col">Instalada, circuitos dele (kW)</th>
              <th scope="col">Instalada com os quadros abaixo (kW)</th><th scope="col">Demanda (kVA)</th>
              <th scope="col">Corrente do alimentador</th>
              {comPerdas && <th scope="col">Perdas do transformador antes dele (kW)</th>}
            </tr>
          </thead>
          <tbody>
            {quadrosPorNivel(p).map(({ quadro: q, nivel }) => {
              const { demanda, ib, trafo } = resultado.quadros[q.id];
              const { propria, total } = instaladaNoQuadro(p, q.id, semValor);
              return (
                <tr key={q.id}>
                  <th scope="row" style={{ paddingLeft: 8 + nivel * 18 }}>
                    <span className="nome-na-arvore">
                      {nivel ? '└ ' : ''}
                      <button type="button" className="elo" onClick={() => aoAbrir(q.id)}>{nomes.get(q.id)}{tensao(q.id)}</button>
                    </span>
                    {motivoForaDaDemanda(p, q.id) && <span className="aviso">{motivoForaDaDemanda(p, q.id)}</span>}
                  </th>
                  <td>{kw(propria)}</td>
                  <td>{kw(total)}</td>
                  <td>{demanda ? kw(demanda.demandaKva) : '–'}</td>
                  <td>
                    {ib > 0 ? `${correnteDe(resultado.quadros[q.id])} A` : '–'}
                    {ib > 0 && tensao(q.id) && ` em ${tensaoDaEntrada(p, q.id, rascunhos)}`}
                  </td>
                  {comPerdas && <td>{trafo?.perdas.kw ? kw(trafo.perdas.kw) : '–'}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ajuda">
        As demandas dos quadros não somam a da instalação: os fatores da NDU 001 diminuem conforme o número de cargas cresce.
      </p>
      {comPerdas && <p className="ajuda">As perdas nos transformadores da instalação podem passar da soma da coluna.</p>}
    </>
  );
}

// Os fatores que "voltar todos" apaga, para a confirmação.
function fatoresAlterados(p: Projeto) {
  const nomes = new Map(estruturaDasParcelas(p).map((x) => [x.id, x.descricao]));
  return [
    ...Object.entries(p.ajustes).map(([id, a]) => ({ nome: nomes.get(id) ?? id, ajuste: a! })),
    ...[...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir]
      .flatMap((c) => (c.ajuste ? [{ nome: c.descricao || 'Carga específica', ajuste: c.ajuste }] : [])),
  ];
}

// Os que ainda estão só no texto: também se apagam.
function fatoresPorTerminar(p: Projeto, rascunhos: Record<string, string> = {}) {
  const nomes = new Map(estruturaDasParcelas(p).map((x) => [x.id, x.descricao]));
  return Object.entries(rascunhos).flatMap(([campo, texto]) => {
    const [, qual, id] = /^(fator|motivo):(.+)$/.exec(campo) ?? [];
    return qual ? [`${nomes.get(id) || id}: por terminar, ${qual} “${texto}”`] : [];
  });
}

function VoltarTodos({ estudo, editar }: { estudo: EstudoQuadros; editar: Editar }) {
  const { projeto } = estudo;
  const [perguntando, definir] = useState(false);
  return (
    <>
      <button type="button" className="ao-inicio" onClick={() => definir(true)}>Voltar todos os fatores ao da tabela</button>
      {perguntando && (
        <Dialogo titulo="Voltar todos os fatores" aoCancelar={() => definir(false)}
          acoes={[{
            texto: 'Voltar todos', perigo: true,
            aoEscolher: () => {
              definir(false);
              editar(voltarTodosOsFatores);
            },
          }]}>
          <p>Perdem-se estes fatores alterados e os motivos deles:</p>
          <ul>
            {fatoresAlterados(projeto).map((x, i) => (
              <li key={i}>{x.nome}: {kw(x.ajuste.fator)}, “{x.ajuste.motivo}”</li>
            ))}
            {fatoresPorTerminar(projeto, estudo.rascunhos[DO_PROJETO]).map((t) => <li key={t}>{t}</li>)}
          </ul>
        </Dialogo>
      )}
    </>
  );
}

// Da instalação ou de um quadro. Sem `editar`, só se consulta: no celular e com o fator único do quadro.
export function Parcelas({ estudo, resultado, editar, quadro }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; editar?: Editar; quadro?: Quadro;
}) {
  const { projeto } = estudo;
  const { demanda } = quadro ? resultado.quadros[quadro.id] : resultado; // null: nenhum kW daqui vale
  const { demanda: gravada } = quadro ? resultado.guardado.quadros[quadro.id] : resultado.guardado;
  const erros = quadro ? [] : resultado.guardado.erros;
  // O da carga específica é dela, e vale onde ela é contada.
  const daCarga = (parcela: string) => parcela.startsWith(ESPECIFICO);
  const alvoDe = (parcela: string) => (quadro && !daCarga(parcela) ? { quadroId: quadro.id, parcela } : { parcela });
  const ajusteDaParcela = (id: string) => ajusteDe(projeto, alvoDe(id));
  const abaixo = quadro && new Set(subarvore(projeto, quadro.id).circuitos);
  const cargasDaqui = abaixo && new Set(projeto.circuitos.filter((c) => abaixo.has(c.id)).flatMap((c) => c.cargas.map((x) => x.id)));
  const daqui = (c: Carga) => !cargasDaqui || cargasDaqui.has(c.id);
  // As parcelas do projeto gravado, para o fator por terminar. Sem elas, ficam à vista as que as cargas formam,
  // se houver fator alterado a mostrar.
  const estrutura = gravada ? [] : estruturaDasParcelas(projeto, daqui);
  const temFator = (id: string) => Boolean(ajusteDaParcela(id)) || (['fator', 'motivo'] as const).some((campo) => {
    const [alvo, chave] = chaveDoRascunho(alvoDe(id), campo);
    return estudo.rascunhos[alvo]?.[chave] !== undefined;
  });
  const linhas = gravada?.parcelas ?? (estrutura.some((x) => temFator(x.id)) ? estrutura.map((x) => ({
    ...x, quantidade: NaN, instaladaKw: NaN, demandaKw: NaN, fatorTabela: NaN, fator: ajusteDaParcela(x.id)?.fator ?? NaN,
    motivo: ajusteDaParcela(x.id)?.motivo, tabelaMudou: false,
  })) : []);
  const valor = (v: number) => (demanda ? kw(v) : '–');
  // O fator da tabela depende das cargas da parcela: com uma delas por terminar, o gravado não vale.
  const semValor = cargasPorTerminar(estudo.rascunhos);
  const semFator = new Set(estruturaDasParcelas(projeto, (c) => daqui(c) && semValor.has(c.id)).map((x) => x.id));
  const usado = (x: { id: string; fator: number }) => (semFator.has(x.id) && !ajusteDaParcela(x.id) ? NaN : x.fator);

  return (
    <>
      {!demanda && (
        <>
          <p className="ajuda">Demanda não calculada. {quadro ? 'Veja as pendências do quadro.' : erros.length ? 'Corrija:' : 'Há campos por terminar.'}</p>
          {erros.length > 0 && <ul className="pendencias">{erros.map((e) => <li key={e.campo}>{e.mensagem}</li>)}</ul>}
          {editar && erros.some((e) => e.campo.endsWith('.ajuste')) && <VoltarTodos estudo={estudo} editar={editar} />}
        </>
      )}
      {demanda && !linhas.length && <p className="ajuda">Sem cargas, não há parcelas.</p>}
      {linhas.length > 0 && (
        <div className="rolagem">
          <table className="parcelas" aria-label={`Parcelas da demanda${quadro ? ` do quadro ${nomeDoQuadro(quadro)}` : ''}`}>
            <thead>
              <tr>
                <th scope="col">Parcela</th><th scope="col">Qtd</th><th scope="col">Instalada (kW)</th>
                <th scope="col">Fator da tabela</th>
                {editar && <th scope="col">Alterar para</th>}
                <th scope="col">Fator usado</th><th scope="col">Motivo</th><th scope="col">Demanda (kW)</th><th scope="col">Fonte</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((x) => (
                <tr key={x.id}>
                  <th scope="row">
                    {x.descricao || 'Carga específica'}
                    {demanda && x.tabelaMudou && (
                      <span className="aviso">O fator da tabela mudou desde a alteração: confira o fator usado.</span>
                    )}
                  </th>
                  <td>{demanda ? x.quantidade : '–'}</td>
                  <td>{valor(x.instaladaKw)}</td>
                  <td>{semFator.has(x.id) ? '–' : kw(x.fatorTabela)}</td>
                  {editar && !(quadro && daCarga(x.id)) ? (
                    <CelulasDoAjuste alvo={alvoDe(x.id)} estudo={estudo} editar={editar}
                      daTabela={gravada && !semFator.has(x.id) ? x.fatorTabela : null}
                      usado={usado(x)} nome={x.descricao || 'carga específica'} />
                  ) : (
                    <>
                      {editar && <td>–</td>}
                      <td>{kw(usado(x))}</td>
                      <td>{x.motivo ?? '–'}</td>
                    </>
                  )}
                  <td>{valor(x.demandaKw)}</td>
                  <td>{x.fonte}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editar && quadro && linhas.some((x) => daCarga(x.id)) && (
        <p className="ajuda">O fator de uma carga específica se altera em Cargas e demanda e vale onde ela é contada.</p>
      )}
      {!quadro && demanda?.avisos.map((a) => <p className="aviso" key={a}>{a}</p>)}
    </>
  );
}

function ADistribuir({ estudo, editar }: { estudo: EstudoQuadros; editar: Editar }) {
  const { projeto: p } = estudo;
  return (
    <>
      <h3>Cargas a distribuir</h3>
      <p className="ajuda">Ainda sem circuito: já contam na demanda do projeto, mas não nos alimentadores.</p>
      <TabelaDeCargas nome="Cargas a distribuir" alvo={null} cargas={p.aDistribuir} rascunhos={estudo.rascunhos} editar={editar}
        adicionar="Adicionar carga a distribuir" mover={(c, numero) => (
          <select aria-label={`Mover a carga a distribuir ${numero} para um circuito`} value=""
            disabled={!p.circuitos.length} onChange={(e) => editar(distribuirCarga(c.id, e.target.value))}>
            <option value="">{p.circuitos.length ? 'Mover para o circuito…' : 'Sem circuito para receber'}</option>
            {p.circuitos.map((x) => <option key={x.id} value={x.id}>{nomeDoAlvo(p, x.id)}</option>)}
          </select>
        )} />
    </>
  );
}

export function Demanda({ estudo, resultado, editar, aoIr, aoAbrir }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; editar: Editar; aoIr: (alvoId: string) => void;
  aoAbrir: (quadroId: string) => void;
}) {
  return (
    <>
      <Instalacao estudo={estudo} editar={editar} />
      <h3>Demanda da instalação, com todos os quadros</h3>
      <ResumoDaDemanda estudo={estudo} resultado={resultado} aoIr={aoIr} />
      <DemandaPorQuadro estudo={estudo} resultado={resultado} aoAbrir={aoAbrir} />
      {estudo.projeto.quadros.length > 1 && <h3>Parcelas da demanda da instalação</h3>}
      <p className="ajuda">
        Os fatores alterados aqui valem só para a demanda total da instalação; cada quadro tem os seus, na aba Quadros. O de uma carga
        específica vale onde ela é contada.
      </p>
      <Parcelas estudo={estudo} resultado={resultado} editar={editar} />
      <h3>Relação de carga</h3>
      <RelacaoDeCarga estudo={estudo} resultado={resultado} />
      <ADistribuir estudo={estudo} editar={editar} />
    </>
  );
}
