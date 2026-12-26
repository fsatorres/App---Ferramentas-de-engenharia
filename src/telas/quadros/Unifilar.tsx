// O unifilar do quadro escolhido: as folhas na tela, a impressão e o arquivo SVG. O desenho não se edita.
import { useEffect, useMemo, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { normalizarRevisao } from '../../estudos/emissao';
import { detalharDivergenciasQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { nomeDoQuadro, ordemDosQuadros } from '../../modulos/quadros/projeto';
import { nomesDosQuadros } from '../../modulos/quadros/resumo';
import { unifilarPorTerminar, type ResultadoNaTela } from '../../modulos/quadros/rascunhos';
import { areasDasSaidas, desenharFolha, FOLHA } from '../../modulos/quadros/unifilar/desenho';
import { COLUNAS, montarFolhas, type Folha, type Saida } from '../../modulos/quadros/unifilar/folhas';
import { distinguir, nomeSeguro } from '../../nucleo/nomes';
import { baixar } from '../arquivos';
import { Selecao } from '../Campo';
import { noProjeto } from './edicao';
import { Marca } from './Entradas';
import { ArvoreDeQuadros } from './Quadros';
import type { Editar } from './useProjeto';

// Deitadas, em mm. O tamanho vai em números porque o CSS não conhece “A1”.
const PAPEIS = { A3: [420, 297], A1: [841, 594] } as const;
type Papel = keyof typeof PAPEIS;

const pct = (valor: number, todo: number) => `${(valor / todo) * 100}%`;

// Com o tamanho em mm, o arquivo abre no tamanho da folha.
const comoArquivo = (desenho: string) => desenho.replace('<svg ', `<svg width="${FOLHA.largura}mm" height="${FOLHA.altura}mm" `);

const oQueAbre = ({ tipo, numero, destino }: Saida, quadro: string | undefined) =>
  (tipo === 'quadro' ? `o quadro ${quadro ?? destino}` : `o circuito ${numero}, ${destino},`);

function FolhaNaTela({ folha, desenho, quadros, aoAbrir }: {
  folha: Folha; desenho: string; quadros: ReadonlyMap<string, string>; aoAbrir?: (alvoId: string) => void;
}) {
  return (
    <div className="folha">
      {/* Só o SVG de `desenharFolha`, que escapa o que foi digitado. */}
      <div role="img" dangerouslySetInnerHTML={{ __html: desenho }}
        aria-label={`Unifilar do quadro ${folha.quadro}, folha ${folha.numero} de ${folha.total}. Situação: ${folha.situacao.texto}`} />
      {aoAbrir && areasDasSaidas(folha).map(({ saida, alvoId, x, y, largura, altura }) => (
        <button key={alvoId} type="button" className="saida" title="Abrir em Quadros" aria-label={`Abrir ${oQueAbre(saida, quadros.get(alvoId))} em Quadros`}
          style={{ left: pct(x, FOLHA.largura), top: pct(y, FOLHA.altura), width: pct(largura, FOLHA.largura), height: pct(altura, FOLHA.altura) }}
          onClick={() => aoAbrir(alvoId)} />
      ))}
    </div>
  );
}

const textoDaSaida = (s: Saida) => (s.tipo === 'reserva' ? s.destino : [
  [s.numero, s.destino].filter(Boolean).join(', '), s.fases && `fases ${s.fases}`, s.disjuntor, s.cabo, s.eletroduto, s.via,
  // A observação e a marca da saída já vão à parte.
  ...(s.trafo?.dados.map((x) => x.texto).filter((t) => t !== s.marca && !t.startsWith('Obs.: ')) ?? []), s.observacao, s.marca,
].filter(Boolean).join(' · '));

// O que o desenho diz, em texto: para o leitor de tela e para quem não consegue ler a folha reduzida.
function Descricao({ folha: f }: { folha: Folha }) {
  const e = f.entrada;
  // Depois da entrada vêm o transformador e o trecho depois dele.
  const t = e?.trafo;
  return (
    <section>
      <h4>Folha {f.numero}: {f.quadro}</h4>
      <p>{[`Situação do quadro: ${f.situacao.texto}`, ...f.resumo, f.continuacaoDa, f.continuaNa].filter(Boolean).join(' · ')}</p>
      {e && (
        <p>
          Entrada: {[e.origem, e.tensoes, e.medidor && 'com medidor', e.disjuntor, e.disjuntorEm, e.cabo, ...e.detalhes, e.observacao,
            e.marca, ...(t ? [...t.linhas, t.marca, t.depois.tensoes, t.depois.cabo, ...t.depois.detalhes,
            t.depois.disjuntor && `disjuntor geral ${t.depois.disjuntor}`, t.depois.marca] : []), f.barramento, ...(f.dps ?? [])].filter(Boolean).join(' · ')}
        </p>
      )}
      <ul aria-label={`Saídas da folha ${f.numero}`}>{f.saidas.map((s, i) => <li key={i}>{textoDaSaida(s)}</li>)}</ul>
      <div className="rolagem" role="region" aria-label={`Rolagem da tabela da folha ${f.numero}`} tabIndex={0}>
        <table aria-label={`Tabela da folha ${f.numero}`}>
          <thead><tr>{COLUNAS.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>
            {f.linhas.map((l) => (
              <tr key={l.alvoId}>
                {l.celulas.map((t, i) => <td key={i}>{i === 1 ? [t, l.marca, l.extra].filter(Boolean).join(' · ') : t}</td>)}
              </tr>
            ))}
            {f.totais.map((t) => (
              <tr key={t.rotulo}>
                <th scope="row" colSpan={2}>{[t.rotulo, t.nota].filter(Boolean).join(' · ')}</th>
                {t.celulas.slice(2).map((v, i) => <td key={i}>{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul>{f.notas.map((n) => <li key={n.texto}>{n.texto}</li>)}</ul>
    </section>
  );
}

// Fora do app, só para o papel: na impressão o resto da página some (estilos.css).
function Impressao({ desenhos, papel }: { desenhos: string[]; papel: Papel }) {
  const [largura, altura] = PAPEIS[papel];
  return createPortal(
    <div className="impressao" aria-hidden="true">
      <style>{`@media print { @page { size: ${largura}mm ${altura}mm; margin: 0; } }`}</style>
      {/* Um fio a menos na altura: a folha exata pode transbordar numa página em branco. */}
      {desenhos.map((desenho, i) => (
        <div key={i} style={{ width: `${largura}mm`, height: `${altura - 0.5}mm` }} dangerouslySetInnerHTML={{ __html: desenho }} />
      ))}
    </div>,
    document.body,
  );
}

export function Unifilar({ estudo, resultado, quadroId, aoEscolher, editar, aoAbrir, aoVerificar, aoRelatorio }: {
  estudo: EstudoQuadros; resultado: ResultadoNaTela; quadroId: string; aoEscolher: (id: string) => void;
  editar?: Editar; aoAbrir?: (alvoId: string) => void; aoVerificar: () => void;
  aoRelatorio?: () => void; // sem `editar`, `aoAbrir` e `aoRelatorio`, é a consulta do celular
}) {
  const { projeto, rascunhos } = estudo;
  const [real, definirReal] = useState(false);
  const [papel, definirPapel] = useState<Papel>('A3');
  const [quais, definirQuais] = useState<'quadro' | 'todos'>('quadro');
  const [imprimindo, preparar] = useState(false);

  const [quando, definirQuando] = useState(() => new Date()); // a data do carimbo

  const todas = useMemo(() => montarFolhas(estudo, resultado, quando), [estudo, resultado, quando]);
  const folhas = useMemo(() => todas.filter((f) => f.quadroId === quadroId), [todas, quadroId]);
  const desenhos = useMemo(() => folhas.map(desenharFolha), [folhas]);
  // Só se desenha o que sai no papel depois de pedida a impressão.
  const paraImprimir = useMemo(
    () => (!imprimindo ? [] : quais === 'todos' ? todas.map(desenharFolha) : desenhos),
    [imprimindo, quais, todas, desenhos],
  );
  // A data é a de quando se imprime.
  const prepararImpressao = () => flushSync(() => {
    definirQuando(new Date());
    preparar(true);
  });
  // Também o Ctrl+P do navegador imprime só as folhas.
  useEffect(() => {
    const antes = () => prepararImpressao();
    window.addEventListener('beforeprint', antes);
    return () => window.removeEventListener('beforeprint', antes);
  }, []);

  // As folhas continuam prontas depois: no celular, `print` volta antes de o papel ser montado.
  function imprimir() {
    prepararImpressao();
    window.print();
  }

  // Quadros de nomes iguais, na tela ou já como nome de arquivo, não podem se confundir.
  const emOrdem = ordemDosQuadros(projeto) ?? projeto.quadros;
  const distintos = (nomes: string[]) => new Map(distinguir(nomes).map((nome, i) => [emOrdem[i].id, nome]));
  const nomesNaTela = nomesDosQuadros(projeto);

  function baixarSvg() {
    const nome = distintos(emOrdem.map((q) => nomeSeguro(nomeDoQuadro(q)) || 'quadro')).get(quadroId);
    // Desenhadas agora: a data é a do download.
    montarFolhas(estudo, resultado, new Date()).filter((f) => f.quadroId === quadroId).map(desenharFolha).forEach((desenho, i) => {
      baixar(new File([comoArquivo(desenho)], `unifilar-${nome}-${i + 1}.svg`, { type: 'image/svg+xml' }));
    });
  }

  // A folha com o número de uma revisão já emitida tem de ser a que se emitiu.
  const emitida = normalizarRevisao(estudo.emissoes.at(-1)?.revisao ?? '');
  const mudouDepois = useMemo(
    () => emitida !== '' && emitida === normalizarRevisao(estudo.revisao) && detalharDivergenciasQuadros(estudo, resultado).length > 0,
    [emitida, estudo, resultado],
  );
  const porTerminar = unifilarPorTerminar(projeto, rascunhos);
  const { situacao } = folhas[0].carimbo;

  return (
    <>
      <ArvoreDeQuadros projeto={projeto} rascunhos={rascunhos} resultado={resultado} escolhido={quadroId} aoEscolher={aoEscolher} />
      <h3 data-titulo-do-quadro="" tabIndex={-1}>Unifilar do quadro {nomesNaTela.get(quadroId)}</h3>
      {editar && (
        <Marca rotulo="Mostrar o medidor na entrada" marcada={!projeto.semMedidor}
          aoMudar={(mostrar) => editar(noProjeto(({ semMedidor: _, ...p }) => (mostrar ? p : { ...p, semMedidor: true })))} />
      )}
      <div className="botoes">
        <Selecao rotulo="Tamanho do papel" valor={papel} opcoes={[['A3', 'A3'], ['A1', 'A1']]} aoMudar={(v) => definirPapel(v as Papel)} />
        <Selecao rotulo="O que imprimir" valor={quais} opcoes={[['quadro', 'Este quadro'], ['todos', 'Todos os quadros']]}
          aoMudar={(v) => definirQuais(v as 'quadro' | 'todos')} />
        <button type="button" onClick={imprimir}>Imprimir ou salvar em PDF</button>
        <button type="button" onClick={baixarSvg}>Baixar SVG</button>
      </div>
      {situacao.alerta && (
        <p className="aviso">
          Situação do projeto: {situacao.texto}. Confira antes de usar: o desenho marca o que não está certo.
          <button type="button" onClick={aoVerificar}>Ver em Verificações</button>
        </p>
      )}
      {mudouDepois && (
        <p className="aviso">
          As folhas saem com a revisão {emitida}, já emitida, mas o projeto mudou depois dela.
          {aoRelatorio && <button type="button" onClick={aoRelatorio}>Ver em Relatório</button>}
        </p>
      )}
      {porTerminar.length > 0 && (
        <div className="aviso">
          Campos do desenho por terminar, que saem como “–”:
          <ul aria-label="Campos do desenho por terminar">{porTerminar.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      )}
      <div className="botoes zoom" role="group" aria-label="Zoom">
        <button type="button" aria-pressed={!real} onClick={() => definirReal(false)}>Ajustar à largura</button>
        <button type="button" aria-pressed={real} onClick={() => definirReal(true)}>Tamanho real</button>
      </div>
      {/* Com foco, as setas rolam a folha. */}
      <div className={real ? 'folhas real' : 'folhas'} role="region" aria-label="Folhas do unifilar" tabIndex={0}>
        {folhas.map((f, i) => <FolhaNaTela key={f.numero} folha={f} desenho={desenhos[i]} quadros={nomesNaTela} aoAbrir={aoAbrir} />)}
      </div>
      <details>
        <summary>Descrição em texto das folhas</summary>
        <div className="formulario">{folhas.map((f) => <Descricao key={f.numero} folha={f} />)}</div>
      </details>
      {imprimindo && <Impressao desenhos={paraImprimir} papel={papel} />}
    </>
  );
}
