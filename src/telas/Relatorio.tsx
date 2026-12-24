import { useId, useState } from 'react';
import { proximaRevisao } from '../estudos/emissao';
import type { Estudo } from '../estudos/tipos';
import { calcularCenarios, conclusaoSugerida, OBJETIVO_SUGERIDO } from '../modulos/queda-tensao/relatorio';
import { baixar, mensagemDe } from './arquivos';
import { Campo } from './Campo';
import { Dialogo } from './Dialogo';
import type { EstudoAberto } from './useEstudoAberto';

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

type Passo = { tipo: 'fechado' | 'reemitir' | 'gerando' } | { tipo: 'descricao'; texto: string };

function Texto({ rotulo, valor, aoMudar }: { rotulo: string; valor: string; aoMudar: (v: string) => void }) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <textarea id={id} value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </div>
  );
}

// Só no notebook: textos do relatório, revisão e o botão do Word.
export function Relatorio({ aberto, estudo, aoFalhar }: {
  aberto: EstudoAberto; estudo: Estudo; aoFalhar: (mensagem: string) => void;
}) {
  const [passo, definirPasso] = useState<Passo>({ tipo: 'fechado' });
  const { objetivo, conclusao } = estudo.textos;
  const rascunho = conclusaoSugerida(estudo);
  const emitida = estudo.emissoes.find((e) => e.revisao === estudo.revisao);
  const proxima = emitida ? proximaRevisao(estudo.revisao) : null;
  const fechar = () => definirPasso({ tipo: 'fechado' });
  const pedirDescricao = () => definirPasso({ tipo: 'descricao', texto: emitida?.descricao ?? '' });

  function comecar() {
    aoFalhar('');
    try {
      calcularCenarios(estudo);
      if (!estudo.revisao.trim()) throw new Error('Informe a revisão em “Dados do estudo” antes de gerar o relatório.');
    } catch (e) {
      aoFalhar(mensagemDe(e));
      return;
    }
    if (emitida) definirPasso({ tipo: 'reemitir' });
    else pedirDescricao();
  }

  // Gera, grava a emissão e só então baixa. Qualquer falha antes disso não deixa registro.
  async function gerar(descricao: string) {
    definirPasso({ tipo: 'gerando' });
    try {
      await aberto.salvamento.descarregar();
      const { gerarRelatorio } = await import('./gerarRelatorio');
      const { blob, emissao, nome } = await gerarRelatorio(estudo, descricao);
      await aberto.gravarEmissao(estudo.id, emissao);
      baixar(new File([blob], nome, { type: WORD }));
    } catch (e) {
      aoFalhar(`Não foi possível gerar o relatório. ${mensagemDe(e)}`);
    } finally {
      fechar();
    }
  }

  return (
    <section className="relatorio" aria-label="Relatório">
      <h3>Relatório</h3>
      <Texto rotulo="Objetivo" valor={objetivo} aoMudar={(v) => aberto.mudarTextos({ objetivo: v })} />
      {!objetivo.trim() && <p className="ajuda">Em branco, sai o texto sugerido: {OBJETIVO_SUGERIDO}</p>}
      <Texto rotulo="Conclusões" valor={conclusao} aoMudar={(v) => aberto.mudarTextos({ conclusao: v })} />
      {conclusao.trim() ? (
        <p className="ajuda">Texto escrito por você: não muda com os cálculos. Confira os números antes de gerar.</p>
      ) : rascunho ? (
        <>
          <p className="ajuda">Em branco, sai este rascunho, seguido do aviso sobre o critério:</p>
          <p className="ajuda rascunho">{rascunho}</p>
          <button type="button" onClick={() => aberto.mudarTextos({ conclusao: rascunho })}>
            Editar o rascunho da conclusão
          </button>
        </>
      ) : (
        <p className="ajuda">O rascunho da conclusão aparece quando todos os cenários estiverem completos.</p>
      )}

      {emitida && <p className="ajuda">A revisão {estudo.revisao} já foi emitida.</p>}
      {proxima && (
        <button type="button" onClick={() => aberto.mudarMeta({ revisao: proxima })}>
          Passar para a revisão {proxima}
        </button>
      )}
      <button type="button" className="principal" onClick={comecar} disabled={passo.tipo === 'gerando'}>
        Gerar Word
      </button>

      {passo.tipo === 'reemitir' && (
        <Dialogo titulo="Reemitir a revisão" aoCancelar={fechar}
          acoes={[{ texto: 'Reemitir', aoEscolher: pedirDescricao }]}>
          <p>A revisão {estudo.revisao} já foi emitida. Reemitir substitui o registro dela.</p>
        </Dialogo>
      )}
      {passo.tipo === 'descricao' && (
        <Dialogo titulo={`Emitir a revisão ${estudo.revisao}`} aoCancelar={fechar}
          acoes={[{ texto: 'Gerar', aoEscolher: () => void gerar(passo.texto) }]}>
          <form onSubmit={(e) => { e.preventDefault(); void gerar(passo.texto); }}>
            <Campo rotulo="Descrição da revisão" valor={passo.texto}
              aoMudar={(texto) => definirPasso({ tipo: 'descricao', texto })} />
          </form>
        </Dialogo>
      )}
      {passo.tipo === 'gerando' && (
        <div className="fundo"><p className="gerando" role="status">Gerando o relatório…</p></div>
      )}
    </section>
  );
}
