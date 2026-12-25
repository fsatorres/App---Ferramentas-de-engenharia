import { useId, useState, type ReactNode } from 'react';
import { emissaoDaRevisao, normalizarRevisao, proximaRevisao } from '../estudos/emissao';
import type { Emissao, EmissaoQuadros, Estudo, EstudoQueda } from '../estudos/tipos';
import {
  avisoDaAmpacidade, calcularCenarios, conclusaoSugerida, objetivoSugerido, resumoDosResultados,
} from '../modulos/queda-tensao/relatorio';
import type { Cabo } from '../nucleo/tipos';
import { baixar, mensagemDe } from './arquivos';
import { Campo } from './Campo';
import { Dialogo } from './Dialogo';
import { FalhaAoCarregar } from './FalhaAoCarregar';
import type { EstudoAberto } from './useEstudoAberto';

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const ID_RELATORIO = 'relatorio';
// Na janela estreita o relatório fica abaixo da memória de cálculo.
export function irParaORelatorio() {
  const gerar = document.querySelector<HTMLElement>(`#${ID_RELATORIO} > button.principal`);
  gerar?.scrollIntoView({ block: 'center' });
  gerar?.focus({ preventScroll: true });
}

type Passo =
  | { tipo: 'fechado' | 'reemitir' | 'gerando' }
  | { tipo: 'descricao'; texto: string; conferido: boolean };

function Texto({ rotulo, valor, aoMudar }: { rotulo: string; valor: string; aoMudar: (v: string) => void }) {
  const id = useId();
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <textarea id={id} value={valor} onChange={(e) => aoMudar(e.target.value)} />
    </div>
  );
}

// O que muda de um módulo para outro.
type Modulo = {
  rascunho: string; // a conclusão sugerida; vazia: ainda não há
  resumo: () => string; // o que um texto sobre o estudo pode citar
  objetivo: string; // o sugerido
  semRascunho: string;
  antesDoRascunho: string;
  conferir: () => void; // lança quando o estudo não pode ser emitido
  avisoAoConferir: string;
  // Traz o gerador, que só é carregado na hora, e devolve a geração.
  carregar: () => Promise<(descricao: string) => Promise<{ blob: Blob; emissao: Emissao | EmissaoQuadros; nome: string }>>;
};

// Só em quem pode gerar o Word (useNotebook): textos do relatório, revisão e o botão do Word.
export function PainelRelatorio({ aberto, estudo, modelo, aoFalhar, children }: {
  aberto: EstudoAberto; estudo: Estudo; modelo: Modulo; aoFalhar: (mensagem: string) => void; children?: ReactNode;
}) {
  const [passo, definirPasso] = useState<Passo>({ tipo: 'fechado' });
  const [semGerador, definirSemGerador] = useState(false);
  // O rascunho aberto para edição continua sendo rascunho até ser alterado.
  const [mostrarRascunho, definirMostrarRascunho] = useState(false);
  const { objetivo, conclusao } = estudo.textos;
  const { rascunho } = modelo;
  const revisao = normalizarRevisao(estudo.revisao);
  const emitida = emissaoDaRevisao(estudo);
  const proxima = emitida ? proximaRevisao(revisao) : null;
  const fechar = () => definirPasso({ tipo: 'fechado' });
  const pedirDescricao = () =>
    definirPasso({ tipo: 'descricao', texto: emitida?.descricao ?? '', conferido: false });

  // Texto próprio pede conferência, a não ser que se saiba que os resultados não mudaram desde a escrita.
  const proprio = conclusao.trim() !== '' && conclusao.trim() !== rascunho;
  const resumo = proprio ? modelo.resumo() : '';
  const escrita = aberto.conclusaoEscrita.current.get(estudo.id);
  const precisaConferir = proprio && !(escrita?.texto === conclusao && escrita.resumo === resumo);

  function mudarConclusao(valor: string) {
    const guardado = valor === rascunho ? '' : valor;
    definirMostrarRascunho(valor === rascunho && valor !== '');
    const escritas = aberto.conclusaoEscrita.current;
    if (guardado && !conclusao) {
      escritas.set(estudo.id, { texto: guardado, resumo: modelo.resumo() });
    } else if (guardado && escrita?.texto === conclusao) {
      // Retocar o texto não quer dizer que os números foram conferidos.
      escritas.set(estudo.id, { ...escrita, texto: guardado });
    } else {
      escritas.delete(estudo.id);
    }
    aberto.mudarTextos({ conclusao: guardado });
  }

  function comecar() {
    aoFalhar('');
    try {
      modelo.conferir();
      if (!revisao) throw new Error('Informe a revisão em “Dados do estudo” antes de gerar o relatório.');
    } catch (e) {
      aoFalhar(mensagemDe(e));
      return;
    }
    if (emitida) definirPasso({ tipo: 'reemitir' });
    else pedirDescricao();
  }

  // Gera, grava a emissão e só então baixa. Qualquer falha antes disso não deixa registro.
  async function gerar(descricao: string, conferido: boolean) {
    if (precisaConferir && !conferido) return;
    definirPasso({ tipo: 'gerando' });
    try {
      // Texto igual ao rascunho não é do usuário: guardado, ficaria para trás quando os números mudassem.
      if (conclusao && !proprio) aberto.mudarTextos({ conclusao: '' });
      await aberto.salvamento.descarregar();
      let gerarArquivo: Awaited<ReturnType<Modulo['carregar']>>;
      try {
        gerarArquivo = await modelo.carregar();
      } catch {
        definirSemGerador(true);
        return;
      }
      const { blob, emissao, nome } = await gerarArquivo(descricao);
      await aberto.gravarEmissao(estudo.id, emissao);
      if (proprio) aberto.conclusaoEscrita.current.set(estudo.id, { texto: conclusao, resumo });
      baixar(new File([blob], nome, { type: WORD }));
    } catch (e) {
      aoFalhar(`Não foi possível gerar o relatório. ${mensagemDe(e)}`);
    } finally {
      fechar();
    }
  }

  return (
    <section id={ID_RELATORIO} className="relatorio" aria-label="Relatório">
      <h3>Relatório</h3>
      {children}
      {semGerador && <FalhaAoCarregar oQue="o gerador do Word" salvamento={aberto.salvamento} />}
      <Texto rotulo="Objetivo" valor={objetivo} aoMudar={(v) => aberto.mudarTextos({ objetivo: v })} />
      {!objetivo.trim() && <p className="ajuda">Em branco, sai o texto sugerido: {modelo.objetivo}</p>}
      <Texto rotulo="Conclusões" valor={conclusao || (mostrarRascunho ? rascunho : '')} aoMudar={mudarConclusao} />
      {conclusao.trim() ? (
        <p className="ajuda">Texto escrito por você: não muda com os cálculos. Confira os números antes de gerar.</p>
      ) : !rascunho ? (
        <p className="ajuda">{modelo.semRascunho}</p>
      ) : mostrarRascunho ? (
        <p className="ajuda">Este é o rascunho: acompanha os cálculos enquanto não for alterado.</p>
      ) : (
        <>
          <p className="ajuda">{modelo.antesDoRascunho}</p>
          <p className="ajuda rascunho">{rascunho}</p>
          <button type="button" onClick={() => definirMostrarRascunho(true)}>
            Editar o rascunho da conclusão
          </button>
        </>
      )}

      {emitida && <p className="ajuda">A revisão {revisao} já foi emitida.</p>}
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
          <p>A revisão {revisao} já foi emitida. Reemitir substitui o registro dela.</p>
        </Dialogo>
      )}
      {passo.tipo === 'descricao' && (
        <Dialogo titulo={`Emitir a revisão ${revisao}`} aoCancelar={fechar} larga={proprio}
          acoes={[{
            texto: 'Gerar', desativada: precisaConferir && !passo.conferido,
            aoEscolher: () => void gerar(passo.texto, passo.conferido),
          }]}>
          <form onSubmit={(e) => { e.preventDefault(); void gerar(passo.texto, passo.conferido); }}>
            <Campo rotulo="Descrição da revisão" valor={passo.texto}
              aoMudar={(texto) => definirPasso({ ...passo, texto })} />
          </form>
          {proprio && (
            <>
              <p className="aviso">A conclusão escrita por você será usada como está.</p>
              <div className="comparacao">
                <div>
                  <h3>Sua conclusão</h3>
                  <p className="ajuda rascunho">{conclusao}</p>
                </div>
                <div>
                  <h3>Rascunho com os resultados atuais</h3>
                  <p className="ajuda rascunho">{rascunho}</p>
                </div>
              </div>
            </>
          )}
          {precisaConferir && modelo.avisoAoConferir && <p className="aviso">{modelo.avisoAoConferir}</p>}
          {precisaConferir && (
            <label className="confirmacao">
              <input type="checkbox" checked={passo.conferido}
                onChange={(e) => definirPasso({ ...passo, conferido: e.target.checked })} />
              Conferi: a minha conclusão vale para os resultados atuais.
            </label>
          )}
        </Dialogo>
      )}
      {passo.tipo === 'gerando' && (
        <div className="fundo"><p className="gerando" role="status">Gerando o relatório…</p></div>
      )}
    </section>
  );
}

export function Relatorio({ aberto, estudo, catalogo, aoFalhar }: {
  aberto: EstudoAberto; estudo: EstudoQueda; catalogo: Cabo[]; aoFalhar: (mensagem: string) => void;
}) {
  return (
    <PainelRelatorio aberto={aberto} estudo={estudo} aoFalhar={aoFalhar} modelo={{
      rascunho: conclusaoSugerida(estudo, catalogo),
      resumo: () => resumoDosResultados(estudo, catalogo),
      objetivo: objetivoSugerido(estudo),
      semRascunho: 'O rascunho da conclusão aparece quando todos os cenários estiverem completos.',
      antesDoRascunho: 'Em branco, sai este rascunho, seguido do aviso sobre o critério:',
      conferir: () => void calcularCenarios(estudo),
      avisoAoConferir: avisoDaAmpacidade(estudo),
      carregar: async () => {
        const { gerarRelatorio } = await import('./gerarRelatorio');
        return (descricao) => gerarRelatorio(estudo, descricao);
      },
    }} />
  );
}
