// O relatório Word do projeto de quadros: situação, revisões emitidas, o que mudou desde a última e os textos.
import { useState } from 'react';
import { normalizarRevisao } from '../../estudos/emissao';
import { detalharDivergenciasQuadros, VERSAO_DA_QUEDA, VERSAO_DAS_DUAS_FASES, type DivergenciaQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { conclusaoSugerida, objetivoSugerido, resumoDosResultados, situacaoDoProjeto } from '../../modulos/quadros/relatorio';
import type { ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { PainelRelatorio } from '../Relatorio';
import type { EstudoAberto } from '../useEstudoAberto';
import { Marca } from './Entradas';
import { nomeDoAlvo, nomeDoQuadro } from './rotulos';

const CAMPOS: Record<DivergenciaQuadros['campos'][number], string> = {
  secao: 'seção', in: 'disjuntor', ib: 'corrente de projeto', iz: 'capacidade do cabo', quedaAcumuladaPct: 'queda acumulada',
  demandaKva: 'demanda',
  // Do desenho.
  numero: 'número', nome: 'nome', quadroId: 'quadro', fases: 'fases', neutro: 'neutro', curva: 'curva do disjuntor', eletroduto: 'eletroduto',
  condutoresPorFase: 'condutores por fase', observacao: 'observação no unifilar', local: 'local', paiId: 'quadro de origem',
  saidas: 'ordem das saídas', barramento: 'barramento', dps: 'DPS', reservas: 'espaços de reserva', entrada: 'observação na entrada', geral: 'disjuntor geral na entrada',
  comprimento: 'comprimento', isolacao: 'isolação', reservaPct: 'reserva para crescimento', instalada: 'potência instalada', demanda: 'demanda',
  medidor: 'medidor no unifilar', tensaoLinha: 'tensão de linha', tensaoFase: 'tensão de fase', aDistribuir: 'cargas a distribuir',
  raizes: 'ordem dos quadros',
  neutroDepois: 'neutro depois do transformador', isolacaoDepois: 'isolação depois do transformador',
  quedaInterna: 'queda interna no desenho', tensaoFaseNoPrimario: 'tensão de fase no primário',
  comNeutro: 'neutro depois do transformador', cargaKva: 'potência das cargas', tensaoNoPrimario: 'tensão no primário',
  // Do transformador e do trecho depois dele.
  recomecarNoTransformador: 'contagem da queda depois do transformador', tipo: 'tipo', ligacao: 'ligação', potencia: 'potência', impedancia: 'impedância',
  perdasVazio: 'perdas em vazio', perdasTotais: 'perdas totais', carregamentoPct: 'carregamento', quedaPct: 'queda interna', perdas: 'perdas calculadas',
  origemCabo: 'cabo', arranjo: 'arranjo dos cabos', tempCondutor: 'temperatura do condutor', secaoFixada: 'escolha da seção',
  disjuntorFixado: 'escolha do disjuntor', tipoDisjuntor: 'tipo do disjuntor', circuitosInformados: 'circuitos agrupados',
  paralelosConferidos: 'conferência dos condutores em paralelo', neutroCarregado: 'neutro carregado', neutroReduzido: 'neutro reduzido',
  metodo: 'método de instalação', tipoCabo: 'tipo de cabo', classe: 'classe da isolação', agrupamento: 'agrupamento',
  temperatura: 'temperatura da instalação', resistividadeSolo: 'resistividade do solo', disposicao: 'disposição', distancia: 'distância entre cabos',
};

function textoDaDivergencia({ presenca, campos, curto = [], situacao, geralNovo }: DivergenciaQuadros, quadro: string): string {
  if (presenca === 'novo') return 'incluído depois da emissão.';
  if (presenca === 'excluido') return 'excluído depois da emissão.';
  const mudou = [...campos.map((c) => CAMPOS[c]), ...curto];
  return [
    mudou.length > 0 && `mudou ${mudou.join(', ')}.`,
    geralNovo && `disjuntor geral na entrada de ${quadro}, que não havia na revisão emitida.`,
    situacao && (situacao.atual ? 'Passou a atender.' : 'Deixou de atender: há pendência ou reprovação.'),
  ].filter(Boolean).join(' ');
}

function Revisoes({ estudo }: { estudo: EstudoQuadros }) {
  const ultima = estudo.emissoes.at(-1);
  if (!ultima) return <p className="ajuda">Nenhuma revisão emitida.</p>;
  const mudancas = detalharDivergenciasQuadros(estudo);
  return (
    <>
      <div className="rolagem">
        <table aria-label="Revisões emitidas">
          <thead><tr><th scope="col">Revisão</th><th scope="col">Data</th><th scope="col">Descrição</th></tr></thead>
          <tbody>
            {estudo.emissoes.map((x) => (
              <tr key={x.revisao}>
                <th scope="row">{normalizarRevisao(x.revisao)}</th>
                <td>{x.data.split('-').reverse().join('/')}</td>
                <td>{x.descricao || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mudancas.length > 0 && (
        <div className="aviso">
          Desde a revisão {normalizarRevisao(ultima.revisao)}:
          <ul aria-label="Mudou desde a última emissão">
            {mudancas.map((d) => (
              <li key={d.alvoId ?? 'projeto'}>
                <strong>{d.alvoId === null || d.presenca === 'excluido' ? d.nome : nomeDoAlvo(estudo.projeto, d.alvoId)}:</strong>{' '}
                {textoDaDivergencia(d, d.geralNovo ? nomeDoQuadro(estudo.projeto.quadros.find((q) => q.id === d.alvoId)!) : '')}
              </li>
            ))}
          </ul>
          {mudancas.some((d) => d.quedaCorrigida) && <p>O cálculo da queda dos alimentadores foi corrigido na versão {VERSAO_DA_QUEDA}.</p>}
          {mudancas.some((d) => d.duasFasesCorrigida) && (
            <p>A queda dos circuitos de duas fases com neutro e cargas de fatores de potência diferentes foi corrigida na versão {VERSAO_DAS_DUAS_FASES}.</p>
          )}
        </div>
      )}
    </>
  );
}

export function RelatorioQuadros({ aberto, estudo, resultado, aoFalhar }: {
  aberto: EstudoAberto; estudo: EstudoQuadros; resultado: ResultadoNaTela; aoFalhar: (mensagem: string) => void;
}) {
  const [memoriaCompleta, definirMemoriaCompleta] = useState(false);
  const [comUnifilar, definirComUnifilar] = useState(true);
  const { texto } = situacaoDoProjeto(estudo.projeto, resultado);
  return (
    <PainelRelatorio aberto={aberto} estudo={estudo} aoFalhar={aoFalhar} modelo={{
      rascunho: conclusaoSugerida(estudo),
      resumo: () => resumoDosResultados(estudo),
      objetivo: objetivoSugerido(estudo.projeto),
      semRascunho: '',
      antesDoRascunho: 'Em branco, sai este rascunho:',
      conferir: () => {
        if (!normalizarRevisao(estudo.revisao)) throw new Error('Informe a revisão em “Dados do estudo” antes de gerar o relatório.');
      },
      avisoAoConferir: `Situação calculada: ${texto}.`,
      carregar: async () => {
        const { gerarRelatorioQuadros } = await import('../gerarRelatorio');
        return (descricao) => gerarRelatorioQuadros(estudo, descricao, { memoriaCompleta, comUnifilar });
      },
    }}>
      {texto !== 'ATENDE' && (
        <p className="aviso">O documento sai como {texto}{resultado.pendencias.length > 0 && ', com as pendências listadas'}.</p>
      )}
      <Revisoes estudo={estudo} />
      <Marca rotulo="Incluir o diagrama unifilar" marcada={comUnifilar} aoMudar={definirComUnifilar} />
      <Marca rotulo="Memória completa, de todos os circuitos" marcada={memoriaCompleta} aoMudar={definirMemoriaCompleta} />
      <p className="ajuda">
        Sem marcar, saem os alimentadores e um circuito de cada tipo. Com a memória completa o documento fica longo.
      </p>
    </PainelRelatorio>
  );
}
