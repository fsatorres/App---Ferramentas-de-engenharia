// Verificações: tudo o que está pendente ou pede atenção, e o que o app não confere.
import type { Projeto } from '../../modulos/quadros/projeto';
import type { ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { AVISO_DIMENSIONAMENTO } from '../../modulos/quadros/dimensionamento';
import { nomeDoAlvo } from './rotulos';

const PREMISSAS = [
  'A queda no alimentador considera a demanda provável e cada circuito ligado sozinho. Não considera todos os circuitos '
    + 'de uma fase ligados enquanto os das outras estão desligados.',
  'As correntes supõem alimentação trifásica em estrela, com a tensão de linha igual a √3 vezes a de fase. Alimentação '
    + 'monofásica a três fios, como 220/110 V, não é atendida.',
  'Num eletroduto com seções espalhadas por mais de três tamanhos consecutivos, a capacidade de todos usa o fator 1/√n.',
  'Cabos de 70 °C e de 90 °C no mesmo eletroduto são calculados a 70 °C.',
];
const NAO_VERIFICA = [
  'Curto-circuito e capacidade de interrupção dos disjuntores', 'Seletividade entre proteções (a curva é só registrada)',
  'Partida de motores', 'Proteção contra choques e escolha de dispositivo DR', 'Dimensionamento do eletroduto',
  'Harmônicas', 'Categoria de atendimento da concessionária',
];

function avisosDo(p: Projeto, r: ResultadoNaTela): { alvoId: string | null; mensagem: string }[] {
  // Só os da demanda que vale: com uma carga por terminar, os do que está gravado são de valores antigos.
  const { demanda } = r;
  const doProjeto = [
    ...(demanda?.avisos ?? []),
    ...(demanda?.parcelas.filter((x) => x.tabelaMudou)
      .map((x) => `${x.descricao || 'Carga específica'}: o fator da tabela mudou desde a alteração.`) ?? []),
  ];
  return [
    ...doProjeto.map((mensagem) => ({ alvoId: null, mensagem })),
    ...[...p.quadros, ...p.circuitos].flatMap(({ id }) => ((r.quadros[id] ?? r.circuitos[id])?.avisos ?? [])
      .map((mensagem) => ({ alvoId: id, mensagem }))),
  ];
}

// Sem `aoIr`, é a consulta do celular.
function Lista({ itens, projeto, aoIr, rotulo }: {
  itens: { alvoId: string | null; mensagem: string }[]; projeto: Projeto; aoIr?: (alvoId: string | null) => void; rotulo: string;
}) {
  return (
    <ul className="verificacoes" aria-label={rotulo}>
      {itens.map(({ alvoId, mensagem }, i) => (
        <li key={`${alvoId} ${mensagem} ${i}`}>
          <span><strong>{nomeDoAlvo(projeto, alvoId)}:</strong> {mensagem}</span>
          {aoIr && <button type="button" aria-label={`Ir para ${nomeDoAlvo(projeto, alvoId)}`} onClick={() => aoIr(alvoId)}>Ir</button>}
        </li>
      ))}
    </ul>
  );
}

export function Verificacoes({ projeto, resultado, aoIr }: {
  projeto: Projeto; resultado: ResultadoNaTela; aoIr?: (alvoId: string | null) => void;
}) {
  const avisos = avisosDo(projeto, resultado);
  return (
    <>
      <h3>Pendências</h3>
      {resultado.pendencias.length
        ? <Lista itens={resultado.pendencias} projeto={projeto} aoIr={aoIr} rotulo="Pendências" />
        : <p className="ajuda">Nenhuma pendência.</p>}
      <h3>Avisos</h3>
      {avisos.length ? <Lista itens={avisos} projeto={projeto} aoIr={aoIr} rotulo="Avisos" /> : <p className="ajuda">Nenhum aviso.</p>}
      <h3>Premissas do cálculo</h3>
      <ul className="pendencias">{PREMISSAS.map((t) => <li key={t}>{t}</li>)}</ul>
      <h3>O que o app não verifica</h3>
      <ul className="pendencias">{NAO_VERIFICA.map((t) => <li key={t}>{t}</li>)}</ul>
      <p className="aviso">{AVISO_DIMENSIONAMENTO}</p>
    </>
  );
}
