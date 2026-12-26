// A tabela dos circuitos de um quadro, feita para o teclado: Tab segue a linha, Enter vai ao mesmo campo da linha
// seguinte (Shift+Enter, da anterior). Cada linha só se redesenha quando o que ela mostra muda.
import { Fragment, memo, useCallback, useMemo, useState, type FocusEvent } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { carregadosDe, type ResultadoCircuito, type ResultadoProjeto } from '../../modulos/quadros/calculo';
import { alimentadorComNeutro, type Circuito, type Fase, type Projeto } from '../../modulos/quadros/projeto';
import {
  cargasPorTerminar, correnteDe, dicasDeSecao, linhasDosQuadrosAbaixo, potenciaDoCircuito, secoesDoTrecho, situacaoDoCircuito, viaDoTrafo,
} from '../../modulos/quadros/resumo';
import { DICAS_DE_CARGA, type TipoCarga } from '../../modulos/quadros/tiposDeCarga';
import { formatar, paraCampo } from '../../nucleo/numeros';
import { Dialogo } from '../Dialogo';
import { opcoesDeTipo, tabelaDoMotor } from './Cargas';
import {
  adicionarCircuito, duplicarCircuito, escreverCarga, escreverNoTrecho, excluirCircuito, moverCircuito, mudarCircuito,
  mudarTrecho, tipoDaCarga,
} from './edicao';
import { AvisoDoCircuito, useAvisos } from './avisos';
import { CelulaNumero, teclar } from './Entradas';
import { FASES_POSSIVEIS, nomeDoCircuito, textoDasFases } from './rotulos';
import type { Editar } from './useProjeto';

type Linha = {
  circuito: Circuito;
  doCircuito: Record<string, string> | undefined; // rascunhos do circuito
  daCarga: Record<string, string> | undefined; // e da primeira carga
  semValor: ReadonlySet<string>; // cargas com texto por terminar
  secoes: number[];
  disjuntores: number[];
  ib: string; secao: number | undefined; disjuntor: number | undefined; neutro: string; terra: string;
  queda: string; acumulada: string; classe: string; situacao: string; dica: string;
  via: string | null; // com transformador antes da carga
  ampacidade: string | undefined;
  primeiro: boolean; ultimo: boolean; detalhado: boolean;
  editar: Editar;
  aoDetalhar: (id: string) => void;
  aoExcluir: (id: string) => void;
  trocarFases: (id: string, fases: Fase[], origem: HTMLElement) => void;
};

const LinhaDoCircuito = memo(function LinhaDoCircuito(p: Linha) {
  const { circuito: c, editar } = p;
  const { id, trecho, cargas } = c;
  const quem = nomeDoCircuito({ numero: c.numero, nome: '' }).toLowerCase();
  const rotulo = (campo: string) => ({ 'aria-label': `${campo}, ${quem}`, 'data-col': campo });
  const varias = cargas.length > 1;
  const [carga] = cargas;
  const motor = !varias && carga?.cv !== undefined && tabelaDoMotor(carga.tipo) !== null;
  const total = varias || motor ? potenciaDoCircuito(c, p.semValor) : null;
  const numeroDaCarga = (campo: 'quantidade' | 'potencia' | 'fp', nome: string, vazio: number | null) => (
    <CelulaNumero {...rotulo(nome)} valor={carga ? carga[campo] : vazio} zeroVazio={campo === 'potencia'}
      rascunho={p.daCarga?.[campo]} aoEscrever={(t) => editar(escreverCarga(id, campo, t))} />
  );
  const fixadaFora = trecho.secao !== null && !p.secoes.includes(trecho.secao) ? [trecho.secao] : [];
  const fixadoFora = trecho.disjuntor !== null && !p.disjuntores.includes(trecho.disjuntor) ? [trecho.disjuntor] : [];

  return (
    <tr className={p.detalhado ? 'atual' : undefined} data-id={id}>
      <td className="fixa numero">
        <input type="text" autoComplete="off" {...rotulo('Número')} value={c.numero}
          onChange={(e) => editar(mudarCircuito(id, { numero: e.target.value }))} />
      </td>
      <th scope="row" className="fixa nome">
        <input type="text" autoComplete="off" {...rotulo('Nome')} value={c.nome}
          onChange={(e) => editar(mudarCircuito(id, { nome: e.target.value }))} />
        {p.via && <span className="ajuda">{p.via}</span>}
      </th>
      <td>
        <select {...rotulo('Uso')} value={c.uso} onChange={(e) => editar(mudarCircuito(id, { uso: e.target.value as Circuito['uso'] }))}>
          <option value="forca">Força</option>
          <option value="iluminacao">Iluminação</option>
        </select>
      </td>
      <td className="tipo">
        {varias ? (
          <button type="button" onClick={() => p.aoDetalhar(id)}>{cargas.length} cargas</button>
        ) : (
          <select {...rotulo('Tipo de carga')} aria-describedby="dica-do-tipo" value={carga?.tipo ?? ''}
            title={carga && (DICAS_DE_CARGA[carga.tipo] ?? opcoesDeTipo.find(([v]) => v === carga.tipo)?.[1])}
            onChange={(e) => editar(tipoDaCarga(id, e.target.value as TipoCarga))}>
            {!carga && <option value="">Escolha…</option>}
            {opcoesDeTipo.map(([v, texto]) => <option key={v} value={v}>{texto}</option>)}
          </select>
        )}
      </td>
      <td className="curta">{varias ? '–' : numeroDaCarga('quantidade', 'Quantidade', 1)}</td>
      <td className="potencia">
        {varias ? (total ? formatar(total.w, 0) : '–') : motor ? <span>{carga.cv} cv</span> : (
          <span className="controle">
            {numeroDaCarga('potencia', 'Potência', null)}
            {carga?.unidade === 'VA' && <span className="unidade">VA</span>}
          </span>
        )}
      </td>
      <td className="curta">{varias || motor ? (total ? formatar(total.fp, 2) : '–') : numeroDaCarga('fp', 'FP', null)}</td>
      <td className="fases">
        <select {...rotulo('Fases')} value={textoDasFases(c.fases)}
          onChange={(e) => {
            p.trocarFases(id, [...e.target.value] as Fase[], e.target);
          }}>
          {!FASES_POSSIVEIS.includes(textoDasFases(c.fases)) && <option value={textoDasFases(c.fases)}>Escolha…</option>}
          {FASES_POSSIVEIS.map((f) => <option key={f}>{f}</option>)}
        </select>
      </td>
      <td className="curta">
        <CelulaNumero {...rotulo('Comprimento')} valor={trecho.comprimento} rascunho={p.doCircuito?.comprimento}
          aoEscrever={(t) => editar(escreverNoTrecho(id, 'comprimento', t))} />
      </td>
      <td className="curta">
        <input type="text" autoComplete="off" {...rotulo('Eletroduto')} value={trecho.eletroduto}
          onChange={(e) => editar(escreverNoTrecho(id, 'eletroduto', e.target.value))} />
      </td>
      <td>{p.ib}</td>
      <td className="secao">
        <select {...rotulo('Seção')} value={trecho.secao ?? ''} title={p.ampacidade} aria-describedby="dica-da-secao"
          onChange={(e) => editar(mudarTrecho(id, (t) => ({ ...t, secao: e.target.value ? Number(e.target.value) : null })))}>
          <option value="">{trecho.secao === null && p.secao ? `Automática (${paraCampo(p.secao)} mm²)` : 'Automática'}</option>
          {[...p.secoes, ...fixadaFora].map((s) => <option key={s} value={s}>{paraCampo(s)} mm²</option>)}
        </select>
      </td>
      <td className="disjuntor">
        <select {...rotulo('Disjuntor')} value={trecho.disjuntor ?? ''}
          onChange={(e) => editar(mudarTrecho(id, (t) => ({ ...t, disjuntor: e.target.value ? Number(e.target.value) : null })))}>
          <option value="">{trecho.disjuntor === null && p.disjuntor ? `Automático (${paraCampo(p.disjuntor)} A)` : 'Automático'}</option>
          {[...p.disjuntores, ...fixadoFora].map((d) => <option key={d} value={d}>{paraCampo(d)} A</option>)}
        </select>
      </td>
      <td>{p.neutro}</td>
      <td>{p.terra}</td>
      <td>{p.queda}</td>
      <td>{p.acumulada}</td>
      <td className="acoes">
        <button type="button" aria-label={`Detalhar ${quem}`} onClick={() => p.aoDetalhar(id)}>Detalhar</button>
        <button type="button" aria-label={`Duplicar ${quem}`} onClick={() => editar(duplicarCircuito(id))}>Duplicar</button>
        <button type="button" aria-label={`Subir ${quem}`} disabled={p.primeiro} onClick={() => editar(moverCircuito(id, -1))}>↑</button>
        <button type="button" aria-label={`Descer ${quem}`} disabled={p.ultimo} onClick={() => editar(moverCircuito(id, 1))}>↓</button>
        <button type="button" aria-label={`Excluir ${quem}`} onClick={() => p.aoExcluir(id)}>×</button>
      </td>
      <td className="fim">
        <button type="button" className={`situacao-trecho ${p.classe}`} title={p.dica || undefined}
          aria-label={`${p.situacao}: detalhar ${quem}`} onClick={() => p.aoDetalhar(id)}>
          {p.situacao}
        </button>
      </td>
    </tr>
  );
});

type LinhaAbaixo = ReturnType<typeof linhasDosQuadrosAbaixo>[number];

// O quadro ligado abaixo, só de leitura: sem campos, o Enter dos circuitos para antes dele.
function LinhaDoQuadroAbaixo({ q, ampacidade, detalhado, aoAbrir, aoDetalhar }: {
  q: LinhaAbaixo; ampacidade: string | undefined; detalhado: boolean; aoAbrir: (id: string) => void; aoDetalhar: (id: string) => void;
}) {
  return (
    <tr className={detalhado ? 'atual' : undefined} data-id={q.id}>
      <td className="fixa numero" />
      <th scope="row" className="fixa nome">
        <button type="button" title={`Quadro ${q.nome}`} onClick={() => aoAbrir(q.id)}>
          <span className="cortado">Quadro {q.nome}</span>
        </button>
        {q.motivo && <span className="aviso">{q.motivo}</span>}
        {q.antes && <span className="ajuda">{q.antes}</span>}
      </th>
      <td />
      <td />
      <td />
      <td>{q.potencia ? formatar(q.potencia.w, 0) : '–'}</td>
      <td>{q.potencia ? formatar(q.potencia.fp, 2) : '–'}</td>
      <td>ABC</td>
      <td>{q.comprimento}</td>
      <td><span className="cortado" title={q.eletroduto || undefined}>{q.eletroduto || '–'}</span></td>
      <td>{q.ib}</td>
      <td>
        {/* Sem campo aqui: o texto recebe o foco, para a dica chegar também pelo teclado. */}
        <span tabIndex={0} data-col="Seção" title={ampacidade} aria-describedby="dica-da-secao">
          {q.secao === '–' ? '–' : `${q.secao} mm²`}
        </span>
      </td>
      <td>{q.disjuntor === undefined ? '–' : `${paraCampo(q.disjuntor)} A`}</td>
      <td>{q.neutro}</td>
      <td>{q.terra}</td>
      <td>{q.queda}</td>
      <td>{q.acumulada}</td>
      <td />
      <td className="fim">
        <button type="button" className={`situacao-trecho ${q.classe}`} title={q.pendencias.join('\n') || undefined}
          aria-label={`${[q.situacao, q.onde].filter(Boolean).join(' ')}: ${q.onde ? 'abrir o quadro' : 'detalhar o alimentador de'} ${q.nome}`}
          onClick={() => (q.onde ? aoAbrir : aoDetalhar)(q.id)}>
          {q.situacao}
          {q.onde && <small>{q.onde}</small>}
        </button>
      </td>
    </tr>
  );
}

// O que a linha mostra do resultado, já em texto: é o que decide se ela se redesenha.
function textos(p: Projeto, c: Circuito, r: ResultadoCircuito, rascunhos: EstudoQuadros['rascunhos']) {
  const d = r.dimensionado;
  // A situação é a do circuito inteiro, e a acumulada, a da carga.
  const { classe, texto } = situacaoDoCircuito(p, r);
  const chegada = r.secundario ?? r;
  return {
    ib: r.ib > 0 ? `${correnteDe(r)} A` : '–',
    secao: d?.secao, disjuntor: d?.in,
    neutro: d?.neutro == null ? '–' : paraCampo(d.neutro),
    terra: d ? paraCampo(d.terra) : '–',
    // Com transformador antes da carga, a do circuito inteiro; no detalhe, por trecho.
    queda: c.transformador ? (r.quedaTotalPct === undefined ? '–' : `${formatar(r.quedaTotalPct, 2)}%`)
      : d ? `${formatar(r.quedaPct, 2)}%` : '–',
    acumulada: chegada.dimensionado && chegada.quedaAcumuladaPct ? `${formatar(chegada.quedaAcumuladaPct, 2)}%` : '–',
    classe, situacao: texto,
    dica: [
      ...r.pendencias, ...(r.trafo?.pendencias ?? []).map((m) => `Transformador: ${m}`),
      ...(r.secundario?.pendencias ?? []).map((m) => `Depois do transformador: ${m}`),
    ].join('\n'),
    via: c.transformador ? viaDoTrafo(p, c, rascunhos) : null,
  };
}

const COLUNAS = ['Nº', 'Nome', 'Uso', 'Tipo de carga', 'Qtd', 'Potência (W)', 'FP', 'Fases', 'Compr. (m)', 'Eletroduto', 'Ib',
  'Seção', 'Disjuntor', 'Neutro (mm²)', 'Terra (mm²)', 'Queda', 'Acumulada', 'Ações', 'Situação'];
// Paradas ao rolar: número e nome à esquerda, situação à direita.
const CLASSES: Record<string, string> = { 'Nº': 'fixa numero', Nome: 'fixa nome', Situação: 'fim' };

// O navegador não rola por um campo só em parte encoberto pelas colunas paradas. Os botões ficam de fora: rolar no
// meio do clique o perderia.
function mostrarCampo({ target }: { target: EventTarget }) {
  if (target instanceof HTMLElement && target.matches('input, select') && !target.closest('.fixa')) {
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
}

export function TabelaCircuitos({ estudo, resultado, quadroId, editar, detalhado, aoDetalhar, aoAbrir }: {
  estudo: EstudoQuadros; resultado: ResultadoProjeto; quadroId: string; editar: Editar;
  detalhado: string | null; aoDetalhar: (id: string) => void; aoAbrir: (quadroId: string) => void;
}) {
  const { projeto, rascunhos } = estudo;
  const { ver, trocarFases } = useAvisos();
  const circuitos = projeto.circuitos.filter((c) => c.quadroId === quadroId);
  const abaixo = linhasDosQuadrosAbaixo(projeto, resultado, quadroId, rascunhos);
  const [excluindo, definirExcluindo] = useState<Circuito>();
  // O mesmo conjunto enquanto as cargas por terminar são as mesmas, para as linhas não se redesenharem à toa.
  const porTerminar = [...cargasPorTerminar(rascunhos)].join(' ');
  const semValor = useMemo(() => new Set(porTerminar.split(' ')), [porTerminar]);
  // A mesma lista para todas as linhas de uma família, enquanto os cabos não mudam.
  const familias = useMemo(() => new Map<string, number[]>(), [projeto.cabos]);
  const secoes = (c: Circuito) => {
    const chave = JSON.stringify([c.trecho.origemCabo, c.trecho.arranjo]);
    let lista = familias.get(chave);
    if (!lista) familias.set(chave, lista = secoesDoTrecho(c.trecho, projeto.cabos));
    return lista;
  };
  // A dica do tipo ou da seção em que o foco está, à vista também de quem usa o teclado.
  const [noFoco, definirNoFoco] = useState<{ id?: string; col?: string }>({});
  const tipoNoFoco = noFoco.col === 'Tipo de carga' ? circuitos.find((c) => c.id === noFoco.id)?.cargas[0]?.tipo : undefined;
  // Só se refazem quando o projeto ou o resultado mudam, não quando o foco anda.
  const ampacidades = useMemo(() => {
    const dica = dicasDeSecao(projeto);
    return new Map([
      ...projeto.circuitos.filter((c) => c.quadroId === quadroId).map((c) => [c.id,
        dica(c.trecho, resultado.circuitos[c.id], carregadosDe(c.fases.length, c.comNeutro, c.trecho.neutroCarregado))] as const),
      ...projeto.quadros.filter((q) => q.paiId === quadroId).map((q) => [q.id,
        dica(q.alimentador, resultado.quadros[q.id], alimentadorComNeutro(q) ? carregadosDe(3, true, q.alimentador.neutroCarregado) : 3)] as const),
    ]);
  }, [projeto, resultado, quadroId]);
  const secaoNoFoco = noFoco.col === 'Seção' && noFoco.id !== undefined ? ampacidades.get(noFoco.id) : undefined;
  const dica = tipoNoFoco && DICAS_DE_CARGA[tipoNoFoco];
  const focar = useCallback((e: FocusEvent) => {
    mostrarCampo(e);
    const alvo = e.target as HTMLElement;
    definirNoFoco({ id: alvo.closest('tr')?.dataset.id, col: alvo.dataset.col });
  }, []);
  // Só se pergunta por um circuito em que já se lançou algo.
  const excluir = useCallback((id: string) => editar((e) => {
    const c = e.projeto.circuitos.find((x) => x.id === id);
    if (!c || (!c.cargas.length && !c.nome.trim() && !c.transformador)) return excluirCircuito(id)(e);
    definirExcluindo(c);
    return e;
  }), [editar]);

  return (
    <>
      <div className="rolagem circuitos" role="region" aria-label="Circuitos do quadro">
        <table onFocus={focar}>
          <thead>
            <tr>{COLUNAS.map((c) => <th key={c} scope="col" className={CLASSES[c]}>{c}</th>)}</tr>
          </thead>
          <tbody onKeyDown={teclar}>
            {circuitos.map((c, i) => (
              <Fragment key={c.id}>
                <LinhaDoCircuito circuito={c} doCircuito={rascunhos[c.id]} daCarga={rascunhos[c.cargas[0]?.id ?? '']}
                semValor={semValor} secoes={secoes(c)} disjuntores={projeto.disjuntores} {...textos(projeto, c, resultado.circuitos[c.id], rascunhos)} ampacidade={ampacidades.get(c.id)}
                primeiro={i === 0} ultimo={i === circuitos.length - 1} detalhado={detalhado === c.id}
                editar={editar} aoDetalhar={aoDetalhar} aoExcluir={excluir} trocarFases={trocarFases} />
                {ver(c.id) && (ver(c.id)!.entrada.naTabela || detalhado !== c.id) && (
                  <tr className="linha-do-aviso"><td colSpan={COLUNAS.length}><AvisoDoCircuito id={c.id} lugar="tabela" /></td></tr>
                )}
              </Fragment>
            ))}
          </tbody>
          {abaixo.length > 0 && (
            <tbody>
              {abaixo.map((q) => (
                <LinhaDoQuadroAbaixo key={q.id} q={q} ampacidade={ampacidades.get(q.id)} detalhado={detalhado === q.id} aoAbrir={aoAbrir} aoDetalhar={aoDetalhar} />
              ))}
            </tbody>
          )}
        </table>
      </div>
      <p className="ajuda" id="dica-do-tipo" aria-live="polite">{dica}</p>
      <p className="ajuda" id="dica-da-secao" aria-live="polite">{secaoNoFoco}</p>
      {circuitos.length === 0 && abaixo.length === 0 && <p className="ajuda">Nenhum circuito neste quadro.</p>}
      <button type="button" className="ao-inicio" onClick={() => editar(adicionarCircuito(quadroId))}>Adicionar circuito</button>
      {excluindo && (
        <Dialogo titulo="Excluir circuito" aoCancelar={() => definirExcluindo(undefined)}
          acoes={[{
            texto: 'Excluir', perigo: true,
            aoEscolher: () => {
              definirExcluindo(undefined);
              editar(excluirCircuito(excluindo.id));
            },
          }]}>
          <p>
            Excluir o {nomeDoCircuito(excluindo).replace('Circuito', 'circuito')} e as cargas dele
            {excluindo.transformador && ', e o transformador dele'}? Não há como desfazer.
          </p>
        </Dialogo>
      )}
    </>
  );
}
