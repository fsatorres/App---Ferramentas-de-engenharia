// O que só o desenho usa: barramento, DPS, espaços de reserva e a observação da entrada. Nada aqui muda o cálculo.
import type { EstudoQuadros } from '../../estudos/tipos';
import type { ResultadoProjeto } from '../../modulos/quadros/calculo';
import { circuitosDoQuadro, CLASSES_DE_DPS, reservasMinimas, type Dps, type Quadro } from '../../modulos/quadros/projeto';
import { DO_UNIFILAR, doUnifilar } from '../../modulos/quadros/rascunhos';
import { avisoDoBarramento } from '../../modulos/quadros/resumo';
import { lerNumero } from '../../nucleo/numeros';
import { Campo, Selecao, type TextoDoAviso } from '../Campo';
import {
  escreverEntrada, escreverNoUnifilar, marcarDps, mudarClasseDoDps, recusaNoUnifilar, type CampoDoUnifilar,
} from './edicao';
import { Marca, mensagemDoRascunho, useTexto } from './Entradas';
import type { Editar } from './useProjeto';

export const NOMES_DO_UNIFILAR: Record<CampoDoUnifilar, string> = {
  barramento: 'Corrente do barramento', reservas: 'Espaços de reserva', quantidade: 'Quantidade de DPS', tensao: 'Tensão do DPS',
  corrente: 'Corrente nominal do DPS',
};

function Numero({ quadroId, campo, valor, rascunho, editar, ...resto }: {
  quadroId: string; campo: CampoDoUnifilar; valor: number | null; rascunho: string | undefined; editar: Editar;
  unidade?: string; ajuda?: string; aviso?: TextoDoAviso; placeholder?: string;
}) {
  const texto = useTexto({ valor, rascunho, aoEscrever: (t) => editar(escreverNoUnifilar(quadroId, campo, t)) });
  const lido = lerNumero(rascunho ?? '');
  const erro = lido === null ? mensagemDoRascunho(rascunho) : recusaNoUnifilar(campo, lido) ?? undefined;
  return <Campo rotulo={NOMES_DO_UNIFILAR[campo]} numerico erro={erro} {...resto} {...texto} />;
}

export function DadosDoUnifilar({ quadro, estudo, resultado, editar }: {
  quadro: Quadro; estudo: EstudoQuadros; resultado: ResultadoProjeto; editar: Editar;
}) {
  const { id, unifilar } = quadro;
  const dps = unifilar?.dps ?? null;
  const rascunho = (campo: CampoDoUnifilar) => estudo.rascunhos[id]?.[DO_UNIFILAR + campo];
  const comum = (campo: CampoDoUnifilar) => ({ quadroId: id, campo, rascunho: rascunho(campo), editar });
  const menor = avisoDoBarramento(quadro, resultado, estudo.rascunhos);
  const minimo = reservasMinimas(circuitosDoQuadro(estudo.projeto, id));
  const reservas = unifilar?.reservas ?? null;
  const abaixo = reservas !== null && reservas < minimo && rascunho('reservas') === undefined;

  const porTerminar = Object.keys(estudo.rascunhos[id] ?? {}).some(doUnifilar);

  return (
    <details>
      <summary>Dados para o unifilar{porTerminar && ' · campo por terminar'}</summary>
      <div className="formulario">
        <div className="grade larga">
          <Numero {...comum('barramento')} unidade="A" valor={unifilar?.barramento ?? null}
            aviso={menor ? { texto: menor, nome: 'corrente do barramento' } : undefined} />
          <Numero {...comum('reservas')} valor={reservas} placeholder={String(minimo)}
            ajuda={abaixo ? `A Tabela 59 da NBR 5410 pede ao menos ${minimo}.`
              : `Em branco, vale o mínimo da Tabela 59 da NBR 5410: ${minimo}.`} />
          <p className="ajuda">
            Os espaços só aparecem no desenho. A capacidade para eles entra no alimentador pelo campo “Reserva para crescimento”.
          </p>
        </div>
        <Marca rotulo="Tem DPS" marcada={dps !== null} aoMudar={(tem) => editar(marcarDps(id, tem))} />
        {dps && (
          <div className="grade">
            <Numero {...comum('quantidade')} valor={dps.quantidade} />
            <Numero {...comum('tensao')} unidade="V" valor={dps.tensao} />
            <Selecao rotulo="Classe do DPS" valor={dps.classe} opcoes={CLASSES_DE_DPS.map((c) => [c, c])}
              aoMudar={(classe) => editar(mudarClasseDoDps(id, classe as Dps['classe']))} />
            <Numero {...comum('corrente')} unidade="kA" valor={dps.corrente} />
          </div>
        )}
        <Campo rotulo="Observação na entrada" valor={unifilar?.entrada ?? ''} aoMudar={(t) => editar(escreverEntrada(id, t))} />
      </div>
    </details>
  );
}
