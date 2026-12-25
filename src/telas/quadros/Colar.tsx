// Colar circuitos do Excel: o texto, a prévia linha a linha e o desfazer.
import { useRef, useState } from 'react';
import type { EstudoQuadros } from '../../estudos/tipos';
import {
  CABECALHO, COLUNAS, conferirCabecalho, lerColagem, modeloDoQuadro, numerosRepetidos, type LinhaColada,
} from '../../modulos/quadros/colar';
import { paraCampo } from '../../nucleo/numeros';
import { Dialogo } from '../Dialogo';
import { colarCircuitos, excluirCircuitos } from './edicao';
import { nomeDoCircuito, TIPOS_DE_CARGA, textoDasFases } from './rotulos';
import type { Editar } from './useProjeto';

const contar = (n: number) => `${n} ${n === 1 ? 'circuito' : 'circuitos'}`;

// `projeto` e `rascunhos`: como ficaram depois de colar; outra edição os troca e o desfazer some.
type Colado = { ids: string[]; depois?: Pick<EstudoQuadros, 'projeto' | 'rascunhos'> };

export function Colar({ estudo, quadroId, editar }: { estudo: EstudoQuadros; quadroId: string; editar: Editar }) {
  const { projeto, rascunhos } = estudo;
  const [aberto, definirAberto] = useState(false);
  const [colado, definirColado] = useState<Colado>();
  if (colado && !colado.depois && projeto.circuitos.some((c) => c.id === colado.ids[0])) {
    definirColado({ ...colado, depois: { projeto, rascunhos } });
  }
  const desfazivel = colado?.depois?.projeto === projeto && colado.depois.rascunhos === rascunhos;

  return (
    <>
      <button type="button" className="ao-inicio" onClick={() => definirAberto(true)}>Colar do Excel</button>
      {desfazivel && (
        <p className="aviso" role="status">
          {colado.ids.length === 1 ? '1 circuito colado.' : `${colado.ids.length} circuitos colados.`}
          <button type="button" onClick={() => {
            definirColado(undefined);
            editar(excluirCircuitos(colado.ids));
          }}>Desfazer</button>
        </p>
      )}
      {aberto && (
        <JanelaDeColagem estudo={estudo} quadroId={quadroId} aoCancelar={() => definirAberto(false)}
          aoAdicionar={(dados) => {
            const ids = dados.map(() => crypto.randomUUID());
            definirAberto(false);
            definirColado({ ids });
            editar(colarCircuitos(quadroId, dados, ids));
          }} />
      )}
    </>
  );
}

function JanelaDeColagem({ estudo: { projeto }, quadroId, aoCancelar, aoAdicionar }: {
  estudo: EstudoQuadros; quadroId: string; aoCancelar: () => void;
  aoAdicionar: (dados: Extract<LinhaColada, { ok: true }>['circuito'][]) => void;
}) {
  const [texto, definirTexto] = useState('');
  const cabecalho = useRef<HTMLInputElement>(null);
  const [copiado, definirCopiado] = useState('');
  const { modelo, proprio } = modeloDoQuadro(projeto, quadroId);
  const linhas = lerColagem(texto, modelo);
  const { temCabecalho, avisos } = conferirCabecalho(texto);
  // Com o modelo num eletroduto com nome, ou sem número guardado, a linha sem eletroduto fica sem o número.
  const nomeado = Boolean(modelo.trecho.eletroduto.trim());
  const agrupados = nomeado ? null : modelo.trecho.circuitosInformados;
  const semEletroduto = agrupados !== null ? `vale o número de circuitos agrupados do modelo (${agrupados})`
    : `${!proprio ? 'como o quadro não tem circuitos' : nomeado ? 'como o modelo está num eletroduto com nome'
      : 'como o modelo não tem o número'}: linha sem eletroduto entra sem o número de circuitos agrupados, `
      + 'que precisa ser informado';
  const boas = linhas.flatMap((l) => (l.ok ? [l.circuito] : []));
  const repetidos = numerosRepetidos(projeto, quadroId, linhas);
  const recusadas = linhas.length - boas.length;

  // Sem acesso à área de transferência, o texto fica selecionado para o Ctrl+C.
  async function copiar() {
    try {
      await navigator.clipboard.writeText(CABECALHO);
      definirCopiado('Cabeçalho copiado: cole na primeira linha da planilha.');
    } catch {
      cabecalho.current!.focus();
      cabecalho.current!.select();
      definirCopiado('Pressione Ctrl+C para copiar o cabeçalho selecionado.');
    }
  }

  return (
    <Dialogo titulo="Colar circuitos do Excel" larga aoCancelar={aoCancelar}
      acoes={[{ texto: `Adicionar ${contar(boas.length)}`, desativada: !boas.length, aoEscolher: () => aoAdicionar(boas) }]}>
      <div className="colagem">
        <p className="ajuda">Colunas, nesta ordem: {COLUNAS.join(', ')}.</p>
        <div className="controle">
          <input type="text" readOnly aria-label="Cabeçalho" ref={cabecalho} value={CABECALHO} />
          <button type="button" onClick={copiar}>Copiar cabeçalho</button>
        </div>
        <p className="ajuda" aria-live="polite">{copiado}</p>
        <p className="ajuda">
          Cabo, instalação, curva e tipo de disjuntor vêm {proprio
            ? `do ${nomeDoCircuito(modelo).replace('Circuito', 'circuito')}, o último do quadro`
            : 'do padrão de um circuito novo, porque o quadro não tem circuitos'}. Seção e disjuntor entram
          automáticos, com um condutor por fase. Todos entram com neutro, inclusive os de duas e três fases; a marca de
          neutro carregado vem do modelo. Uso em branco vem do tipo de carga: Iluminação entra como I, os demais como F.
          Com nome de eletroduto, o agrupamento é em feixe; sem ele, {semEletroduto}.
        </p>
        <label className="campo">
          Linhas coladas do Excel
          <textarea wrap="off" value={texto} onChange={(e) => definirTexto(e.target.value)} />
        </label>
        {linhas.length > 0 && (
          <>
            <p role="status">
              {boas.length === 1 ? '1 linha pronta' : `${boas.length} linhas prontas`}
              {recusadas > 0 && `, ${recusadas === 1 ? '1 recusada' : `${recusadas} recusadas`}`}.
            </p>
            {!temCabecalho && <p className="aviso">Sem cabeçalho: a potência é lida em W e o comprimento em m.</p>}
            {avisos.map((a) => <p key={a} className="aviso">{a}</p>)}
            {repetidos.length > 0 && (
              <p className="aviso">Número repetido no quadro: {repetidos.join(', ')}. Entra assim mesmo.</p>
            )}
            <div className="rolagem">
              <table aria-label="Prévia">
                <thead>
                  <tr>{['Linha', 'Nº', 'Descrição', 'Uso', 'Tipo de carga', 'Qtd', 'Potência (W)', 'FP', 'Fases', 'Eletroduto',
                    'Compr. (m)'].map((c) => <th key={c} scope="col">{c}</th>)}</tr>
                </thead>
                <tbody>
                  {linhas.map((l) => <Previa key={l.linha} linha={l} />)}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Dialogo>
  );
}

function Previa({ linha }: { linha: LinhaColada }) {
  if (!linha.ok) {
    return <tr className="recusada"><td>{linha.linha}</td><td colSpan={10}>Recusada. {linha.motivo}</td></tr>;
  }
  const { circuito: c } = linha;
  const [carga] = c.cargas;
  return (
    <tr>
      <td>{linha.linha}</td>
      <td>{c.numero}</td>
      <td className="texto">{c.nome}</td>
      <td>{c.uso === 'forca' ? 'Força' : 'Iluminação'}</td>
      <td>
        {TIPOS_DE_CARGA[carga.tipo]}
        {carga.tipo.startsWith('motor') && (
          <span className="ajuda"> A potência em W é a do eixo: depois de adicionar, informe o cv ou o rendimento no detalhe do circuito; até lá ele fica pendente.</span>
        )}
      </td>
      <td>{carga.quantidade}</td>
      <td>{paraCampo(carga.potencia)}</td>
      <td>{paraCampo(carga.fp)}</td>
      <td>{textoDasFases(c.fases)}</td>
      <td className="texto">{c.trecho.eletroduto || '–'}</td>
      <td>{c.trecho.comprimento === null ? 'por preencher' : paraCampo(c.trecho.comprimento)}</td>
    </tr>
  );
}
