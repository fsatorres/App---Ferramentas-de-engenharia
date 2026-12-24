import { useState } from 'react';
import { excluirCabo, importarCabos } from '../catalogo/catalogo';
import { decodificarCsv, gerarCsv, lerCsv, type ErroCsv } from '../catalogo/csv';
import { restaurarCabosDeFabrica } from '../catalogo/fabrica';
import { formatar, paraCampo } from '../nucleo/numeros';
import type { Cabo } from '../nucleo/tipos';
import { entregarArquivo, mensagemDe } from './arquivos';
import { Arquivo, Selecao } from './Campo';
import { DescartarCabo } from './DescartarCabo';
import { Dialogo } from './Dialogo';
import { FormularioCabo } from './FormularioCabo';
import { haRascunho } from './pendencias';
import { pedirPersistencia } from './preferencias';
import { nomeMaterial } from './SeletorCabo';

const MAXIMO = 100; // linhas na tela

export function Catalogo({ cabos, aoRestaurar }: { cabos: Cabo[]; aoRestaurar: () => void }) {
  const [origem, definirOrigem] = useState('');
  const [arranjo, definirArranjo] = useState('');
  const [editando, definirEditando] = useState<Cabo | null>();
  const [excluindo, definirExcluindo] = useState<Cabo>();
  const [trocarPara, definirTrocarPara] = useState<{ cabo: Cabo | null }>();
  const [erros, definirErros] = useState<ErroCsv[]>([]);
  const [falha, definirFalha] = useState('');
  const [feito, definirFeito] = useState('');

  const daOrigem = cabos.filter((c) => c.origem === origem);
  const filtrados = daOrigem.filter((c) => c.arranjo === arranjo);
  const opcoes = (valores: string[]): [string, string][] =>
    [['', 'Escolha…'], ...[...new Set(valores)].map((v): [string, string] => [v, v])];

  // Abrir outro formulário desmonta o que está aberto: com algo digitado, pergunta antes.
  function editar(cabo: Cabo | null) {
    const mesmo = editando !== undefined && editando?.id === cabo?.id;
    if (!mesmo && haRascunho()) definirTrocarPara({ cabo });
    else definirEditando(cabo);
  }

  async function importarCsv(arquivo: File) {
    definirErros([]);
    definirFalha('');
    definirFeito('');
    try {
      const lido = lerCsv(decodificarCsv(await arquivo.arrayBuffer()));
      if (!lido.ok) return definirErros(lido.erros);
      await importarCabos(lido.cabos);
      pedirPersistencia();
      const n = lido.cabos.length;
      definirFeito(n === 1 ? '1 cabo importado.' : `${n} cabos importados.`);
    } catch (e) {
      definirFalha(mensagemDe(e));
    }
  }

  async function restaurar() {
    definirErros([]);
    definirFalha('');
    definirFeito('');
    try {
      const n = await restaurarCabosDeFabrica();
      aoRestaurar();
      definirFeito(n === 0 ? 'Nenhum cabo de fábrica estava faltando.'
        : n === 1 ? '1 cabo restaurado.' : `${n} cabos restaurados.`);
    } catch (e) {
      definirFalha(mensagemDe(e));
    }
  }

  async function exportarCsv() {
    definirFalha('');
    try {
      await entregarArquivo('cabos.csv', gerarCsv(cabos), 'text/csv');
    } catch (e) {
      definirFalha(mensagemDe(e));
    }
  }

  return (
    <section className="pagina">
      <h2>Catálogo de cabos</h2>
      <p className="ajuda">
        {cabos.length === 1 ? '1 cabo' : `${cabos.length} cabos`} neste aparelho. A planilha CSV usa “;” e vírgula
        decimal; cabos com a mesma origem, material, isolação, arranjo e seção são atualizados.
      </p>
      <div className="botoes">
        <button type="button" className="principal" onClick={() => editar(null)}>Novo cabo</button>
        <Arquivo rotulo="Importar CSV" aceita=".csv,text/csv,text/comma-separated-values" aoEscolher={importarCsv} />
        <button type="button" onClick={() => void exportarCsv()}>
          Exportar CSV
        </button>
        <button type="button" onClick={() => void restaurar()}>Restaurar cabos de fábrica</button>
      </div>
      {feito && <p className="ajuda" role="status">{feito}</p>}
      {falha && <p className="alerta" role="alert">{falha}</p>}
      {erros.length > 0 && (
        <div className="alerta" role="alert">
          <p>Nada foi importado. Corrija a planilha:</p>
          <ul>
            {erros.slice(0, 20).map((e, i) => <li key={i}>Linha {e.linha}: {e.mensagem}</li>)}
          </ul>
          {erros.length > 20 && <p>… e mais {erros.length - 20} erros.</p>}
        </div>
      )}
      {editando !== undefined && (
        <FormularioCabo key={editando?.id ?? 'novo'} cabo={editando} aoFechar={(salvo) => {
          definirEditando(undefined);
          // A lista passa a mostrar onde o cabo ficou.
          if (salvo) {
            definirOrigem(salvo.origem.trim());
            definirArranjo(salvo.arranjo.trim());
          }
        }} />
      )}

      <div className="grade larga">
        <Selecao rotulo="Filtrar por origem" valor={origem} opcoes={opcoes(cabos.map((c) => c.origem))}
          aoMudar={(v) => { definirOrigem(v); definirArranjo(''); }} />
        <Selecao rotulo="Filtrar por arranjo" valor={arranjo} disabled={!origem} aoMudar={definirArranjo}
          opcoes={opcoes(daOrigem.map((c) => c.arranjo))} />
      </div>
      {filtrados.length === 0 ? (
        <p className="ajuda">Escolha a origem e o arranjo para ver os cabos.</p>
      ) : (
        <div className="rolagem">
          <table className="cabos" aria-label="Cabos">
            <thead>
              <tr>
                <th>Seção (mm²)</th><th>Cabo</th><th>R (Ω/km)</th><th>X (Ω/km)</th><th>Temp. (°C)</th><th>Fonte</th><th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.slice(0, MAXIMO).map((c) => (
                <tr key={c.id}>
                  <th scope="row">{paraCampo(c.secao)}<span className="so-celular"> mm²</span></th>
                  <td data-rotulo="Cabo">{c.nome} <span className="ajuda">{nomeMaterial(c.material)}, {c.isolacao}</span></td>
                  <td data-rotulo="R (Ω/km)">{formatar(c.r, 4)}</td>
                  <td data-rotulo="X (Ω/km)">{formatar(c.x, 4)}</td>
                  <td data-rotulo="Temp. (°C)">{paraCampo(c.tempRef)}</td>
                  <td data-rotulo="Fonte">{c.fonte}</td>
                  <td className="acoes">
                    <button type="button" aria-label={`Editar ${c.nome} ${paraCampo(c.secao)} mm²`}
                      onClick={() => editar(c)}>Editar</button>
                    <button type="button" aria-label={`Excluir ${c.nome} ${paraCampo(c.secao)} mm²`}
                      onClick={() => definirExcluindo(c)}>Excluir</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filtrados.length > MAXIMO && (
        <p className="ajuda">Mostrando {MAXIMO} de {filtrados.length} cabos, em ordem de seção.</p>
      )}
      {trocarPara && (
        <DescartarCabo acao="editar outro" aoCancelar={() => definirTrocarPara(undefined)}
          aoDescartar={() => {
            definirEditando(trocarPara.cabo);
            definirTrocarPara(undefined);
          }} />
      )}
      {excluindo && (
        <Dialogo titulo="Excluir cabo" aoCancelar={() => definirExcluindo(undefined)}
          acoes={[{
            texto: 'Excluir', perigo: true,
            aoEscolher: () => {
              definirExcluindo(undefined);
              excluirCabo(excluindo.id).catch((e) => definirFalha(mensagemDe(e)));
            },
          }]}>
          <p>
            Excluir “{excluindo.nome}”, {paraCampo(excluindo.secao)} mm²? Os estudos guardam a própria cópia e não mudam.
          </p>
        </Dialogo>
      )}
    </section>
  );
}
