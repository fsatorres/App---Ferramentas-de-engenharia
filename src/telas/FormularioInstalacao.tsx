import { useId, useState, type ReactNode } from 'react';
import { lerDescricoes } from '../estudos/estudos';
import { explicarVao } from '../modulos/ampacidade/rotulos';
import type { TipoCabo } from '../modulos/ampacidade/metodos';
import { Aviso, Campo, Selecao, type TextoDoAviso } from './Campo';
import type { Campos } from './campos';
import {
  avisoDe, avisosDaInstalacao, dispensarAviso, metodoEscolhido, NOMES, opcoesDeMetodo, opcoesInst, referencias,
  podeConferir, resumoDaInstalacao, valorInst, visivel, type CampoInst,
} from './camposInstalacao';
import { useConsulta } from './useConsulta';

type Props = {
  campos: Campos;
  erros: Record<string, string>;
  largo: boolean;
  aoMudar: (mudanca: Campos) => void;
};

export const UM_POR_ELETRODUTO = 'O fator supõe um cabo multipolar, ou um condutor, por eletroduto. Com vários circuitos no '
  + 'mesmo eletroduto, escolha “Mesmo eletroduto ou feixe”.';
const CONTAGEM = 'Conte este circuito e cada conjunto em paralelo. Circuitos com corrente até 30% da capacidade podem '
  + 'ficar fora da conta (NBR 5410, 6.2.5.5.2).';
export const CLASSE_DO_GRUPO = 'Use 70 °C se houver circuitos de 70 °C no mesmo grupo: a capacidade de todos é limitada pelo de menor '
  + 'temperatura (NBR 5410, 6.2.5.5.1).';

// A descrição importada ou, sem ela, o rótulo; e sempre a referência.
export function ajudaDoMetodo(campos: Campos, descricoes: Record<string, string>): string | undefined {
  const metodo = metodoEscolhido(campos);
  if (!metodo) return undefined;
  const descricao = Object.hasOwn(descricoes, metodo.numero) ? descricoes[metodo.numero] : metodo.rotulo;
  const refs = referencias(campos);
  return [
    `${descricao.replace(/\.$/, '')}.`,
    explicarVao(metodo, (valorInst('instTipoCabo', campos) || undefined) as TipoCabo | undefined),
    `Referência: ${refs.join(' ou ') || 'não há para este tipo de cabo'}.`,
  ].filter(Boolean).join(' ');
}

type Descricoes = { valor: Record<string, string> | undefined; erro: string };

const falhaNasDescricoes = ({ erro }: Descricoes) =>
  erro && `As descrições da Tabela 33 não puderam ser lidas; o método aparece só com o nome. ${erro}`;

function Conteudo({ campos, erros, aoMudar, descricoes }: Omit<Props, 'largo'> & { descricoes: Descricoes }) {
  const idDaClasse = useId();
  const aviso = (campo: CampoInst): TextoDoAviso | undefined => {
    const texto = avisoDe(campo, campos);
    return texto ? {
      texto, nome: NOMES[campo],
      ...(podeConferir(campo, campos) && { aoConferir: () => aoMudar(dispensarAviso(campo)) }),
    } : undefined;
  };
  const lista = (campo: CampoInst, rotulo = NOMES[campo], ajuda?: string) => visivel(campo, campos) && (
    <Selecao rotulo={rotulo} ajuda={ajuda} valor={valorInst(campo, campos)} opcoes={opcoesInst(campo, campos)}
      erro={erros[campo]} aviso={aviso(campo)} aoMudar={(v) => aoMudar({ [campo]: v })} />
  );
  const numero = (campo: CampoInst, unidade?: string, ajuda?: string) => visivel(campo, campos) && (
    <Campo rotulo={NOMES[campo]} unidade={unidade} ajuda={ajuda} numerico valor={valorInst(campo, campos)}
      erro={erros[campo]} aviso={aviso(campo)} aoMudar={(v) => aoMudar({ [campo]: v })} />
  );
  const falha = falhaNasDescricoes(descricoes);
  const metodo = (
    <>
      <Selecao rotulo="Método (Tabela 33)" valor={campos.instMetodo} opcoes={opcoesDeMetodo(campos)} erro={erros.instMetodo}
        ajuda={ajudaDoMetodo(campos, descricoes.valor ?? {})} aoMudar={(instMetodo) => aoMudar({ instMetodo })} />
      {falha && <p className="alerta" role="alert">{falha}</p>}
    </>
  );
  if (!metodoEscolhido(campos)) return metodo;

  const agrupamento = valorInst('instAgrupamento', campos);
  const classe = valorInst('instClasse', campos);
  const avisoDaClasse = aviso('instClasse');
  return (
    <>
      {lista('instTipoCabo')}
      {metodo}
      {visivel('instClasse', campos) ? lista('instClasse', undefined, CLASSE_DO_GRUPO) : (
        <>
          <p className="ajuda" id={idDaClasse} tabIndex={-1}>Classe da isolação: {classe} °C ({campos.isolacao.trim()}).</p>
          {avisoDaClasse && <Aviso aviso={avisoDaClasse} alvo={idDaClasse} />}
        </>
      )}
      {lista('instCarregados')}
      {lista('instDisposicao')}
      {lista('instAgrupamento', undefined, agrupamento === 'eletrodutos-enterrados' ? UM_POR_ELETRODUTO : undefined)}
      {lista('instDistancia', agrupamento === 'eletrodutos-enterrados' ? 'Distância entre eletrodutos' : 'Distância entre cabos')}
      {numero('instCircuitos', undefined, CONTAGEM)}
      <div className="grade">
        {numero('instTemperaturaAr', '°C')}
        {numero('instTemperaturaSolo', '°C')}
        {numero('instResistividade', 'K·m/W')}
      </div>
    </>
  );
}

// No celular a parte fica recolhida: o resumo, os erros e os avisos continuam à vista.
function Recolhivel({ campos, erros, falha, children }: {
  campos: Campos; erros: Record<string, string>; falha: string; children: ReactNode;
}) {
  const [aberta, definirAberta] = useState(false);
  const pendencias = [
    ...(falha ? [{ nome: 'descricoes', texto: falha, tipo: 'alerta' }] : []),
    ...Object.entries(erros).filter(([nome]) => nome.startsWith('inst')).map(([nome, texto]) => ({ nome, texto, tipo: 'alerta' })),
    ...avisosDaInstalacao(campos).map((campo) => ({ nome: `${campo}-aviso`, texto: avisoDe(campo, campos), tipo: 'aviso' })),
  ];
  return (
    <div className="recolhivel">
      <details open={aberta} onToggle={(e) => definirAberta(e.currentTarget.open)}>
        <summary>
          <span>
            <strong>Instalação</strong>
            <span className="ajuda">{resumoDaInstalacao(campos)}</span>
          </span>
        </summary>
        <div className="conteudo">{children}</div>
      </details>
      {!aberta && pendencias.length > 0 && (
        <ul aria-label="Pendências da instalação">
          {pendencias.map(({ nome, texto, tipo }) => <li key={nome} className={tipo}>{texto}</li>)}
        </ul>
      )}
    </div>
  );
}

export function FormularioInstalacao({ campos, erros, largo, aoMudar }: Props) {
  const descricoes = useConsulta(lerDescricoes);
  const conteudo = <Conteudo campos={campos} erros={erros} aoMudar={aoMudar} descricoes={descricoes} />;
  return largo
    ? <fieldset><legend>Instalação</legend>{conteudo}</fieldset>
    : <Recolhivel campos={campos} erros={erros} falha={falhaNasDescricoes(descricoes)}>{conteudo}</Recolhivel>;
}
