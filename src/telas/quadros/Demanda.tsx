// Cargas e demanda: dados da instalação, relação de carga, o que falta distribuir e as parcelas.
import { useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import { QUEDA_TOTAL } from '../../modulos/quadros/calculo';
import type { Projeto } from '../../modulos/quadros/projeto';
import { DO_PROJETO, type ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { relacaoDeCarga } from '../../modulos/quadros/resumo';
import type { Atividade } from '../../modulos/quadros/tiposDeCarga';
import { formatar, paraCampo } from '../../nucleo/numeros';
import { Campo, Selecao } from '../Campo';
import { CelulasDoAjuste } from './Ajuste';
import { CamposDaCarga } from './Cargas';
import { adicionarCarga, distribuirCarga, escreverDisjuntores, escreverNumero, noProjeto } from './edicao';
import { CampoNumero, Marca, mensagemDoRascunho } from './Entradas';
import { ATIVIDADES, nomeDoAlvo, ORIGENS, TIPOS_DE_CARGA } from './rotulos';
import type { Editar } from './useProjeto';

const PRONTAS = ['220/127', '380/220'];
const DESPREZAR = 'Circuitos com corrente até 30% da própria capacidade deixam de contar para os demais (6.2.5.5.2). '
  + 'Isso deixa de valer se a carga deles crescer.';

function Instalacao({ estudo, editar }: { estudo: EstudoQuadros; editar: Editar }) {
  const { projeto: p } = estudo;
  const rascunhos = estudo.rascunhos[DO_PROJETO];
  const [outras, definirOutras] = useState(false);
  const [disjuntores, definirDisjuntores] = useState<string>();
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
          opcoes={Object.entries(ORIGENS)} aoMudar={(origem) => mudar({ origem: origem as Projeto['origem'] })} />
        <Selecao rotulo="Atividade" valor={p.atividade} opcoes={Object.entries(ATIVIDADES)}
          ajuda="Define os fatores de iluminação, tomadas e ar-condicionado."
          aoMudar={(atividade) => mudar({ atividade: atividade as Atividade })} />
      </div>
      <div className="grade">
        {livre && numero('tensaoLinha', 'Tensão de linha', 'V')}
        {livre && numero('tensaoFase', 'Tensão de fase', 'V')}
        {numero('quedaInicialPct', 'Queda inicial', '%')}
      </div>
      <Campo rotulo="Disjuntores disponíveis" unidade="A" valor={disjuntores ?? rascunhos?.disjuntores ?? p.disjuntores.map(paraCampo).join('; ')}
        erro={rascunhos?.disjuntores === undefined ? undefined
          : `${mensagemDoRascunho(rascunhos.disjuntores)} Separe as correntes com ponto e vírgula ou espaço.`}
        aoMudar={(t) => {
          definirDisjuntores(t);
          editar(escreverDisjuntores(t));
        }}
        onBlur={() => definirDisjuntores(undefined)} />
      <Marca rotulo="Não contar, no eletroduto, os circuitos pouco carregados" marcada={p.desprezarLeves}
        aoMudar={(desprezarLeves) => mudar({ desprezarLeves })} ajuda={DESPREZAR} />
    </fieldset>
  );
}

const kw = (v: number) => (Number.isFinite(v) ? formatar(v, 2) : '–');

export function RelacaoDeCarga({ projeto }: { projeto: Projeto }) {
  const linhas = relacaoDeCarga(projeto);
  if (!linhas.length) return <p className="ajuda">Nenhuma carga lançada: elas entram pelos circuitos, na aba Quadros.</p>;
  return (
    <div className="rolagem">
      <table>
        <thead><tr><th scope="col">Carga</th><th scope="col">Tipo</th><th scope="col">Qtd</th><th scope="col">Instalada (kW)</th></tr></thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave}>
              <th scope="row">
                {[l.descricao || TIPOS_DE_CARGA[l.tipo], l.cv && `${l.cv} cv`, l.reserva && '(reserva)'].filter(Boolean).join(' ')}
              </th>
              <td>{TIPOS_DE_CARGA[l.tipo]}</td>
              <td>{l.quantidade}</td>
              <td>{kw(l.kw)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ResumoDaDemanda({ resultado }: { resultado: ResultadoNaTela }) {
  const d = resultado.demanda;
  return (
    <dl className="numeros">
      <div><dt>Carga instalada</dt><dd>{d ? `${kw(d.instaladaKw)} kW` : '–'}</dd></div>
      <div><dt>Demanda</dt><dd>{d ? `${kw(d.demandaKw)} kW` : '–'}</dd></div>
      <div><dt>Demanda (FP 0,92)</dt><dd>{d ? `${kw(d.demandaKva)} kVA` : '–'}</dd></div>
    </dl>
  );
}

// Sem `editar`, é a consulta do celular.
export function Parcelas({ estudo, resultado, editar }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; editar?: Editar;
}) {
  // As parcelas do projeto gravado: continuam à vista enquanto um fator está por terminar.
  const { demanda } = resultado.guardado;
  if (!demanda) {
    return (
      <>
        <p className="ajuda">Demanda não calculada. Corrija:</p>
        <ul className="pendencias">{resultado.guardado.erros.map((e) => <li key={e.campo}>{e.mensagem}</li>)}</ul>
        {editar && Object.keys(estudo.projeto.ajustes).length > 0 && (
          <button type="button" className="ao-inicio" onClick={() => editar(noProjeto((p) => ({ ...p, ajustes: {} })))}>
            Voltar todos os fatores ao da tabela
          </button>
        )}
      </>
    );
  }
  if (!demanda.parcelas.length) return <p className="ajuda">Sem cargas, não há parcelas.</p>;
  return (
    <>
      <div className="rolagem">
        <table className="parcelas">
          <thead>
            <tr>
              <th scope="col">Parcela</th><th scope="col">Qtd</th><th scope="col">Instalada (kW)</th>
              <th scope="col">Fator da tabela</th>
              {editar && <th scope="col">Alterar para</th>}
              <th scope="col">Fator usado</th><th scope="col">Motivo</th><th scope="col">Demanda (kW)</th><th scope="col">Fonte</th>
            </tr>
          </thead>
          <tbody>
            {demanda.parcelas.map((x) => (
              <tr key={x.id}>
                <th scope="row">
                  {x.descricao || 'Carga específica'}
                  {x.tabelaMudou && (
                    <span className="aviso">O fator da tabela mudou desde a alteração: confira o fator usado.</span>
                  )}
                </th>
                <td>{x.quantidade}</td>
                <td>{kw(x.instaladaKw)}</td>
                <td>{formatar(x.fatorTabela, 2)}</td>
                {editar ? (
                  <CelulasDoAjuste alvo={{ parcela: x.id }} estudo={estudo} editar={editar} daTabela={x.fatorTabela}
                    usado={x.fator} nome={x.descricao || 'carga específica'} />
                ) : (
                  <>
                    <td>{formatar(x.fator, 2)}</td>
                    <td>{x.motivo ?? '–'}</td>
                  </>
                )}
                <td>{kw(x.demandaKw)}</td>
                <td>{x.fonte}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {demanda.avisos.map((a) => <p className="aviso" key={a}>{a}</p>)}
    </>
  );
}

function ADistribuir({ estudo, editar }: { estudo: EstudoQuadros; editar: Editar }) {
  const { projeto: p } = estudo;
  return (
    <>
      <h3>Cargas a distribuir</h3>
      <p className="ajuda">Ainda sem circuito: já contam na demanda do projeto, mas não nos alimentadores.</p>
      {p.aDistribuir.map((c, i) => (
        <CamposDaCarga key={c.id} carga={c} rascunhos={estudo.rascunhos[c.id]} rotulo={`Carga a distribuir ${i + 1}`} editar={editar}>
          <select aria-label={`Mover a carga a distribuir ${i + 1} para um circuito`} value=""
            disabled={!p.circuitos.length} onChange={(e) => editar(distribuirCarga(c.id, e.target.value))}>
            <option value="">{p.circuitos.length ? 'Mover para o circuito…' : 'Sem circuito para receber'}</option>
            {p.circuitos.map((x) => <option key={x.id} value={x.id}>{nomeDoAlvo(p, x.id)}</option>)}
          </select>
        </CamposDaCarga>
      ))}
      <button type="button" className="ao-inicio" onClick={() => editar(adicionarCarga(null))}>Adicionar carga a distribuir</button>
    </>
  );
}

export function Demanda({ estudo, resultado, editar }: { estudo: EstudoQuadros; resultado: ResultadoNaTela; editar: Editar }) {
  return (
    <>
      <Instalacao estudo={estudo} editar={editar} />
      <h3>Demanda</h3>
      <ResumoDaDemanda resultado={resultado} />
      <Parcelas estudo={estudo} resultado={resultado} editar={editar} />
      <h3>Relação de carga</h3>
      <RelacaoDeCarga projeto={estudo.projeto} />
      <ADistribuir estudo={estudo} editar={editar} />
    </>
  );
}
