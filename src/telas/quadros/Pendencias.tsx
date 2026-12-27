// Verificações: tudo o que está pendente ou pede atenção, e o que o app não confere.
import type { Projeto } from '../../modulos/quadros/projeto';
import { avisosDo, ladoNaLista, NAO_VERIFICA, premissasDoCalculo } from '../../modulos/quadros/resumo';
import type { Rascunhos, ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { avisoDoDimensionamento } from '../../modulos/quadros/dimensionamento';
import { nomeDoAlvo } from './rotulos';

const PREMISSAS = [
  'As correntes supõem alimentação trifásica em estrela, com a tensão de linha igual a √3 vezes a de fase. Alimentação '
    + 'monofásica a três fios, como 220/110 V, não é atendida.',
  'Num eletroduto com seções espalhadas por mais de três tamanhos consecutivos, a capacidade de todos usa o fator 1/√n.',
  'Cabos de 70 °C e de 90 °C no mesmo eletroduto são calculados a 70 °C.',
];
// Sem `aoIr`, é a consulta do celular.
function Lista({ itens, projeto, resultado, aoIr, rotulo }: {
  itens: { alvoId: string | null; mensagem: string }[]; projeto: Projeto; resultado: ResultadoNaTela;
  aoIr?: (alvoId: string | null, mensagem: string) => void; rotulo: string;
}) {
  const nome = (alvoId: string | null, mensagem: string) =>
    `${nomeDoAlvo(projeto, alvoId)}${ladoNaLista(projeto, resultado, alvoId, mensagem)}`;
  return (
    <ul className="verificacoes" aria-label={rotulo}>
      {itens.map(({ alvoId, mensagem }, i) => (
        <li key={`${alvoId} ${mensagem} ${i}`}>
          <span><strong>{nome(alvoId, mensagem)}:</strong> {mensagem}</span>
          {aoIr && <button type="button" aria-label={`Ir para ${nome(alvoId, mensagem)}`} onClick={() => aoIr(alvoId, mensagem)}>Ir</button>}
        </li>
      ))}
    </ul>
  );
}

export function Verificacoes({ projeto, rascunhos, resultado, aoIr }: {
  projeto: Projeto; rascunhos: Rascunhos; resultado: ResultadoNaTela; aoIr?: (alvoId: string | null, mensagem: string) => void;
}) {
  // Com o curto ligado, ele passa a ser verificado.
  const comCurto = projeto.curto?.ligado === true;
  const comDisparo = comCurto && projeto.curto?.verificarDisparo === true; // com ele, a curva passa a ser usada
  const naoVerifica = comCurto ? [
    'Curto-circuito nos circuitos não marcados: eles não são analisados',
    ...NAO_VERIFICA.filter((t) => !t.startsWith('Curto-circuito')).map((t) => (comDisparo ? t.replace(' (a curva é só registrada)', '') : t)),
    'Coordenação de retaguarda entre disjuntores', 'Barramento e DPS na Ik do quadro: precisam suportá-la',
  ] : NAO_VERIFICA;
  const avisos = avisosDo(projeto, resultado, rascunhos);
  return (
    <>
      <h3>Pendências</h3>
      {resultado.pendencias.length
        ? <Lista itens={resultado.pendencias} projeto={projeto} resultado={resultado} aoIr={aoIr} rotulo="Pendências" />
        : <p className="ajuda">Nenhuma pendência.</p>}
      <h3>Avisos</h3>
      {avisos.length ? <Lista itens={avisos} projeto={projeto} resultado={resultado} aoIr={aoIr} rotulo="Avisos" /> : <p className="ajuda">Nenhum aviso.</p>}
      <h3>Premissas do cálculo</h3>
      <ul className="pendencias">{[...premissasDoCalculo(projeto), ...PREMISSAS].map((t) => <li key={t}>{t}</li>)}</ul>
      <h3>O que o app não verifica</h3>
      <ul className="pendencias">{naoVerifica.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="aviso">{avisoDoDimensionamento(comCurto)}</p>
    </>
  );
}
