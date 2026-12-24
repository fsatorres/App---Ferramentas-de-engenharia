import type { DescricoesMetodos } from '../estudos/tipos';
import { METODOS } from '../modulos/ampacidade/metodos';
import { AVISO_CORROMPIDO, corrompido, separar, type ErroCsv } from './csv';

const COLUNAS = ['numero', 'descricao'];
const NUMEROS = new Set(METODOS.map((m) => m.numero));

// Descrições da Tabela 33, digitadas pelo usuário a partir da cópia dele da norma. Um erro recusa o arquivo todo.
export function lerMetodosCsv(
  texto: string,
): { ok: true; descricoes: DescricoesMetodos } | { ok: false; erros: ErroCsv[] } {
  const falha = (linha: number, mensagem: string) => ({ ok: false as const, erros: [{ linha, mensagem }] });
  const [cabecalho, ...linhas] = separar(texto.replace(/^\uFEFF/, ''));
  if (!cabecalho) return falha(1, 'arquivo vazio');
  const nomes = cabecalho.campos.map((n) => n.trim().toLowerCase());
  const ausente = COLUNAS.find((coluna) => !nomes.includes(coluna));
  if (ausente) return falha(cabecalho.linha, `coluna obrigatória ausente: ${ausente} (o separador é ";")`);
  const repetida = COLUNAS.find((coluna) => nomes.indexOf(coluna) !== nomes.lastIndexOf(coluna));
  if (repetida) return falha(cabecalho.linha, `coluna repetida no cabeçalho: ${repetida}`);
  if (!linhas.length) return falha(cabecalho.linha, 'o arquivo só tem o cabeçalho, sem nenhuma descrição');

  const lidas = new Map<string, { linha: number; descricao: string }>();
  const erros: ErroCsv[] = [];
  for (const registro of linhas) {
    const { linha, campos, erro } = registro;
    const recusar = (mensagem: string) => { erros.push({ linha, mensagem }); };
    const ler = (coluna: string) => (campos[nomes.indexOf(coluna)] ?? '').trim().replace(/\s+/g, ' ');
    const numero = ler('numero').toUpperCase();
    const descricao = ler('descricao');
    const anterior = lidas.get(numero);
    if (corrompido(registro)) recusar(AVISO_CORROMPIDO);
    else if (erro) recusar(erro);
    else if (campos.slice(nomes.length).some((c) => c.trim() !== '')) recusar('há mais valores que colunas no cabeçalho');
    else if (!NUMEROS.has(numero)) recusar(`o número "${numero}" não está na lista de métodos da Tabela 33`);
    else if (anterior) recusar(`o método ${numero} já está na linha ${anterior.linha}`);
    else if (descricao === '') recusar(`a descrição do método ${numero} está vazia`);
    else lidas.set(numero, { linha, descricao });
  }
  if (erros.length) return { ok: false, erros };
  return { ok: true, descricoes: Object.fromEntries([...lidas].map(([numero, { descricao }]) => [numero, descricao])) };
}
