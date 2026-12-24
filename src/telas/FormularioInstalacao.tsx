import { useState, type ReactNode } from 'react';
import { lerDescricoes } from '../estudos/estudos';
import { Campo, Selecao } from './Campo';
import type { Campos } from './campos';
import {
  avisoDe, avisosDaInstalacao, dispensarAviso, metodoEscolhido, NOMES, opcoesDeMetodo, opcoesInst, referencias,
  resumoDaInstalacao, temTroca, valorInst, visivel, type CampoInst,
} from './camposInstalacao';
import { useConsulta } from './useConsulta';

type Props = {
  campos: Campos;
  erros: Record<string, string>;
  largo: boolean;
  aoMudar: (mudanca: Campos) => void;
};

const UM_POR_ELETRODUTO = 'O fator supõe um cabo multipolar, ou um condutor, por eletroduto. Com vários circuitos no '
  + 'mesmo eletroduto, escolha “Mesmo eletroduto ou feixe”.';
const CONTAGEM = 'Conte este circuito e cada conjunto em paralelo. Circuitos com corrente até 30% da capacidade podem '
  + 'ficar fora da conta (NBR 5410, 6.2.5.5.2).';

// A descrição importada ou, sem ela, o rótulo; e sempre a referência.
function ajudaDoMetodo(campos: Campos, descricoes: Record<string, string>): string | undefined {
  const metodo = metodoEscolhido(campos);
  if (!metodo) return undefined;
  const descricao = Object.hasOwn(descricoes, metodo.numero) ? descricoes[metodo.numero] : metodo.rotulo;
  const refs = referencias(campos);
  return [
    `${descricao.replace(/\.$/, '')}.`,
    metodo.condicao && 'V é a altura do vão; De, o diâmetro externo do cabo ou do conduto.',
    `Referência: ${refs.join(' ou ') || 'não há para este tipo de cabo'}.`,
  ].filter(Boolean).join(' ');
}

function Conteudo({ campos, erros, aoMudar }: Omit<Props, 'largo'>) {
  const { valor: descricoes } = useConsulta(lerDescricoes);
  const aviso = (campo: CampoInst) => {
    const texto = avisoDe(campo, campos);
    return texto && (
      <div className="aviso" role="status">
        {texto}
        {temTroca(campo, campos) && (
          <button type="button" aria-label={`Conferi: ${NOMES[campo]}`} onClick={() => aoMudar(dispensarAviso(campo))}>
            Conferi
          </button>
        )}
      </div>
    );
  };
  const lista = (campo: CampoInst, rotulo = NOMES[campo], ajuda?: string) => visivel(campo, campos) && (
    <div>
      <Selecao rotulo={rotulo} ajuda={ajuda} valor={valorInst(campo, campos)} opcoes={opcoesInst(campo, campos)}
        erro={erros[campo]} aoMudar={(v) => aoMudar({ [campo]: v })} />
      {aviso(campo)}
    </div>
  );
  const numero = (campo: CampoInst, unidade?: string, ajuda?: string) => visivel(campo, campos) && (
    <div>
      <Campo rotulo={NOMES[campo]} unidade={unidade} ajuda={ajuda} numerico valor={valorInst(campo, campos)}
        erro={erros[campo]} aoMudar={(v) => aoMudar({ [campo]: v })} />
      {aviso(campo)}
    </div>
  );
  const metodo = (
    <Selecao rotulo="Método (Tabela 33)" valor={campos.instMetodo} opcoes={opcoesDeMetodo(campos)} erro={erros.instMetodo}
      ajuda={ajudaDoMetodo(campos, descricoes ?? {})} aoMudar={(instMetodo) => aoMudar({ instMetodo })} />
  );
  if (!metodoEscolhido(campos)) return metodo;

  const agrupamento = valorInst('instAgrupamento', campos);
  const classe = valorInst('instClasse', campos);
  return (
    <>
      {lista('instTipoCabo')}
      {metodo}
      {visivel('instClasse', campos) ? lista('instClasse') : (
        <>
          <p className="ajuda">Classe da isolação: {classe} °C ({campos.isolacao.trim()}).</p>
          {aviso('instClasse')}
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
function Recolhivel({ campos, erros, children }: { campos: Campos; erros: Record<string, string>; children: ReactNode }) {
  const [aberta, definirAberta] = useState(false);
  const pendencias = [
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
  const conteudo = <Conteudo campos={campos} erros={erros} aoMudar={aoMudar} />;
  return largo
    ? <fieldset><legend>Instalação</legend>{conteudo}</fieldset>
    : <Recolhivel campos={campos} erros={erros}>{conteudo}</Recolhivel>;
}
