// Verificações: tudo o que está pendente ou pede atenção, e o que o app não confere.
import type { Projeto } from '../../modulos/quadros/projeto';
import { avisosDo, NAO_VERIFICA, PREMISSAS_DO_CALCULO } from '../../modulos/quadros/resumo';
import type { Rascunhos, ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { AVISO_DIMENSIONAMENTO } from '../../modulos/quadros/dimensionamento';
import { nomeDoAlvo } from './rotulos';

const PREMISSAS = [
  ...PREMISSAS_DO_CALCULO,
  'As correntes supõem alimentação trifásica em estrela, com a tensão de linha igual a √3 vezes a de fase. Alimentação '
    + 'monofásica a três fios, como 220/110 V, não é atendida.',
  'Num eletroduto com seções espalhadas por mais de três tamanhos consecutivos, a capacidade de todos usa o fator 1/√n.',
  'Cabos de 70 °C e de 90 °C no mesmo eletroduto são calculados a 70 °C.',
];
// Sem `aoIr`, é a consulta do celular.
function Lista({ itens, projeto, resultado, aoIr, rotulo }: {
  itens: { alvoId: string | null; mensagem: string }[]; projeto: Projeto; resultado: ResultadoNaTela;
  aoIr?: (alvoId: string | null) => void; rotulo: string;
}) {
  // Com transformador, o que é do alimentador do quadro é do trecho 1; o do barramento e o do unifilar são do quadro.
  const nome = (alvoId: string | null, mensagem: string) => {
    const r = alvoId !== null && projeto.quadros.some((q) => q.id === alvoId && q.transformador) ? resultado.quadros[alvoId] : undefined;
    const doTrecho = r && (r.pendencias.includes(mensagem) || r.avisos.includes(mensagem));
    return `${nomeDoAlvo(projeto, alvoId)}${doTrecho ? ', antes do transformador' : ''}`;
  };
  return (
    <ul className="verificacoes" aria-label={rotulo}>
      {itens.map(({ alvoId, mensagem }, i) => (
        <li key={`${alvoId} ${mensagem} ${i}`}>
          <span><strong>{nome(alvoId, mensagem)}:</strong> {mensagem}</span>
          {aoIr && <button type="button" aria-label={`Ir para ${nome(alvoId, mensagem)}`} onClick={() => aoIr(alvoId)}>Ir</button>}
        </li>
      ))}
    </ul>
  );
}

export function Verificacoes({ projeto, rascunhos, resultado, aoIr }: {
  projeto: Projeto; rascunhos: Rascunhos; resultado: ResultadoNaTela; aoIr?: (alvoId: string | null) => void;
}) {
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
      <ul className="pendencias">{PREMISSAS.map((t) => <li key={t}>{t}</li>)}</ul>
      <h3>O que o app não verifica</h3>
      <ul className="pendencias">{NAO_VERIFICA.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="aviso">{AVISO_DIMENSIONAMENTO}</p>
    </>
  );
}
