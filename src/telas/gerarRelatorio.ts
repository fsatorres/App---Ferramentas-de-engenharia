import { listarCabos } from '../catalogo/catalogo';
import { comEmissao, novaEmissao } from '../estudos/emissao';
import { novaEmissaoQuadros } from '../estudos/emissaoQuadros';
import { lerDescricoes, lerPerfil } from '../estudos/estudos';
import type { EstudoQuadros, EstudoQueda } from '../estudos/tipos';
import { calcularComRascunhos, type ResultadoNaTela } from '../modulos/quadros/rascunhos';
import { montarConteudo as conteudoDosQuadros, type Imagem } from '../modulos/quadros/relatorio';
import { desenharDiagrama } from '../modulos/quadros/unifilar/desenho';
import { montarFolhas } from '../modulos/quadros/unifilar/folhas';
import { curva } from '../modulos/queda-tensao/calculo';
import { calcularCenarios, montarConteudo } from '../modulos/queda-tensao/relatorio';
import { svgParaPng } from '../relatorio/grafico';
import { gerarWord, nomeArquivo } from '../relatorio/modelo';
import { graficoSvg } from './graficoRelatorio';

// Carregado só quando se pede o relatório: o celular não paga por ele.

const LARGURA_PNG = 2000;

// Gera o arquivo e o registro da emissão, sem gravar nada.
export async function gerarRelatorio(estudo: EstudoQueda, descricao: string) {
  const [primeiro, ...outros] = calcularCenarios(estudo);
  const calculos = [primeiro, ...outros];
  const svg = graficoSvg({
    series: calculos.map(({ citado, entrada }) => ({ nome: citado, pontos: curva(entrada) })),
    limitePct: primeiro.entrada.limitePct,
    outrosLimites: outros.map((c) => c.entrada.limitePct),
  });
  const eleva = calculos.some((c) => c.resultado.quedaV < 0);
  const legenda = `Queda de tensão em função da distância${eleva ? ' (valores negativos indicam elevação)' : ''}`;
  // Uma falha de leitura interrompe a geração: o documento sairia sem a seção mínima, ou com outra descrição, sem dizer.
  const [catalogo, descricoes] = await Promise.all([listarCabos(), lerDescricoes()]);
  const conteudo = montarConteudo(estudo, [{ legenda, png: await svgParaPng(svg, LARGURA_PNG) }], catalogo, descricoes);
  const emissao = novaEmissao(estudo, descricao, new Date());
  const blob = await gerarWord(conteudo, comEmissao(estudo, emissao), await lerPerfil());
  return { blob, emissao, nome: nomeArquivo(estudo) };
}

// Cerca de 240 dpi nos 257 mm em que o diagrama é impresso.
const LARGURA_DO_UNIFILAR = 2400;

// Uma imagem por folha. Sem alguma delas não há relatório: a falha diz qual e como emitir sem o diagrama.
async function imagensDoUnifilar(estudo: EstudoQuadros, resultado: ResultadoNaTela): Promise<Imagem[]> {
  let onde = '';
  try {
    const imagens: Imagem[] = [];
    // Uma de cada vez: são imagens grandes.
    for (const f of montarFolhas(estudo, resultado, new Date())) {
      onde = ` do quadro ${f.quadro} (folha ${f.numero})`;
      imagens.push({
        nome: `Unifilar do quadro ${f.quadro}, folha ${f.numero} de ${f.total}`,
        bytes: await svgParaPng(desenharDiagrama(f), LARGURA_DO_UNIFILAR),
      });
    }
    return imagens;
  } catch (causa) {
    throw new Error(`Falha ao desenhar o diagrama unifilar${onde}. Para emitir sem ele, desmarque “Incluir o diagrama unifilar”.`,
      { cause: causa });
  }
}

export async function gerarRelatorioQuadros(
  estudo: EstudoQuadros, descricao: string, { memoriaCompleta, comUnifilar }: { memoriaCompleta: boolean; comUnifilar: boolean },
) {
  const emissao = novaEmissaoQuadros(estudo, descricao, new Date(), comUnifilar);
  const resultado = calcularComRascunhos(estudo.projeto, estudo.rascunhos);
  const diagrama = comUnifilar ? await imagensDoUnifilar(estudo, resultado) : undefined;
  const conteudo = conteudoDosQuadros(estudo, { memoriaCompleta, diagrama, resultado });
  const blob = await gerarWord(conteudo, comEmissao(estudo, emissao), await lerPerfil());
  return { blob, emissao, nome: nomeArquivo(estudo) };
}
