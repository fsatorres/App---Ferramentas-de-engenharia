// Quem divide o eletroduto com quem, e o que isso muda na capacidade (NBR 5410, 6.2.5.5).
import { semCaixa } from '../../nucleo/nomes';
import { agrupamentosDoMetodo } from '../ampacidade/calculo';
import { METODOS } from '../ampacidade/metodos';
import { SERIE } from './dimensionamento';
import type { Trecho } from './projeto';

// Nomes que se leem iguais são o mesmo: não contam caixa, acentos, espaços, largura nem caracteres invisíveis.
export const chaveDoEletroduto = (nome: string) =>
  semCaixa(nome.normalize('NFKC').replace(/\p{Cf}/gu, '')).replace(/\s/g, '');

// Um número inválido é pendência do próprio trecho; para os vizinhos, conta por cima.
const conjuntosDe = ({ condutoresPorFase: n }: Trecho) => (Number.isFinite(n) && n > 0 ? Math.ceil(n) : 1);

// O nome diz que os condutores estão juntos, em feixe; os outros agrupamentos supõem distância entre eles.
export function pendenciaDoNome({ eletroduto, instalacao }: Trecho): string | null {
  if (!chaveDoEletroduto(eletroduto) || !instalacao) return null;
  const admitidos = agrupamentosDoMetodo(instalacao.metodo, instalacao.tipoCabo);
  if (admitidos.length && !admitidos.includes('feixe')) {
    return 'O nome de eletroduto não se aplica a este método de instalação: apague o nome e informe o número de circuitos agrupados.';
  }
  return instalacao.agrupamento === 'feixe' ? null
    : 'Circuitos no mesmo eletroduto ficam em feixe: escolha o agrupamento em feixe, ou apague o nome do eletroduto e informe o número de circuitos.';
}

const enterradoEmFeixe = ({ instalacao }: Trecho) => instalacao?.agrupamento === 'feixe'
  && METODOS.find((m) => m.id === instalacao.metodo)?.referencia[instalacao.tipoCabo] === 'D';

export type Membro = { trecho: Trecho; grupo: string; classe: 70 | 90 | null };
// grupo '' = sem eletroduto com nome; classe null = por escolher, com pendência no próprio trecho

// Todo trecho com o nome conta, mesmo pendente ou só com reservas.
export function agruparEletrodutos<M extends Membro>(membros: Iterable<M>) {
  const grupos = new Map<string, M[]>();
  for (const m of membros) if (m.grupo) grupos.set(m.grupo, [...(grupos.get(m.grupo) ?? []), m]);
  const quais = (teste: (doGrupo: M[]) => boolean) =>
    new Set([...grupos].filter(([, doGrupo]) => teste(doGrupo)).map(([grupo]) => grupo));
  const contar = (leves: Set<M>) => new Map([...grupos].map(([grupo, doGrupo]) =>
    [grupo, doGrupo.reduce((total, m) => total + (leves.has(m) ? 0 : conjuntosDe(m.trecho)), 0)]));

  const cheia = contar(new Set());
  const mistos = quais((doGrupo) => new Set(doGrupo.flatMap((m) => m.classe ?? [])).size > 1); // com isolações de 70 e de 90 °C

  // Quantos circuitos cada trecho vê: os pouco carregados veem todos; os demais não os contam.
  function contagem(leves: Set<M>): (m: M) => number {
    const semLeves = contar(leves);
    return (m) => (m.grupo ? (leves.has(m) ? cheia : semLeves).get(m.grupo)! : m.trecho.circuitosInformados ?? 0);
  }

  // Os que têm seções fora de três consecutivas da série.
  function espalhados(secaoDe: (m: M) => number | undefined): Set<string> {
    return quais((doGrupo) => {
      const posicoes = doGrupo.map(secaoDe).filter((s) => s !== undefined).map((secao) => SERIE.findIndex((s) => s >= secao));
      return Math.max(...posicoes) - Math.min(...posicoes) > 2;
    });
  }

  function avisos(m: M, leves: Set<M>, comFatorMenor: Set<string>, desprezarLeves: boolean): string[] {
    const saida = enterradoEmFeixe(m.trecho)
      ? ['A capacidade não considera eletrodutos enterrados vizinhos: o agrupamento conta só os circuitos do mesmo eletroduto.'] : [];
    const doGrupo = grupos.get(m.grupo);
    if (!doGrupo || doGrupo.length < 2) return saida;
    const nome = `eletroduto ${m.trecho.eletroduto.trim()}`;
    const quantos = doGrupo.filter((outro) => leves.has(outro)).length;
    if (leves.has(m)) {
      saida.push(`Tratado como pouco carregado, com até 30% da capacidade: não conta para os demais do ${nome}. Reveja se a carga crescer.`);
    } else if (quantos) {
      saida.push(`${quantos === 1 ? '1 circuito pouco carregado' : `${quantos} circuitos pouco carregados`} do ${nome} não `
        + `${quantos === 1 ? 'entrou' : 'entraram'} na contagem. Reveja se a carga deles crescer.`);
    }
    if (mistos.has(m.grupo)) {
      saida.push(`Há isolações de 70 °C e de 90 °C no ${nome}: a capacidade de todos foi calculada com 70 °C.`);
    }
    if (comFatorMenor.has(m.grupo)) {
      saida.push(`As seções no ${nome} não cabem em três seções consecutivas da série: a capacidade de todos usa o fator 1/√${cheia.get(m.grupo)} (6.2.5.5.5).`);
      if (desprezarLeves) saida.push(`A opção de desprezar circuitos pouco carregados não foi aplicada no ${nome}, por causa das seções diferentes.`);
    }
    const difere = (campo: 'metodo' | 'temperatura') => new Set(doGrupo.map((o) => o.trecho.instalacao?.[campo])).size > 1;
    if (difere('metodo') || difere('temperatura')) {
      saida.push(`Há temperaturas ambientes ou métodos de instalação diferentes no ${nome}: confira se os trechos estão mesmo juntos.`);
    }
    return saida;
  }

  return { mistos, contagem, espalhados, avisos };
}
