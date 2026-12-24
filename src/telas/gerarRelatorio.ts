import { listarCabos } from '../catalogo/catalogo';
import { comEmissao, novaEmissao } from '../estudos/emissao';
import { lerDescricoes, lerPerfil } from '../estudos/estudos';
import type { Estudo } from '../estudos/tipos';
import { curva } from '../modulos/queda-tensao/calculo';
import { calcularCenarios, montarConteudo } from '../modulos/queda-tensao/relatorio';
import { svgParaPng } from '../relatorio/grafico';
import { gerarWord, nomeArquivo } from '../relatorio/modelo';
import { graficoSvg } from './graficoRelatorio';

// Carregado só quando se pede o relatório: o celular não paga por ele.

const LARGURA_PNG = 2000;

// Gera o arquivo e o registro da emissão, sem gravar nada.
export async function gerarRelatorio(estudo: Estudo, descricao: string) {
  const [primeiro, ...outros] = calcularCenarios(estudo);
  const calculos = [primeiro, ...outros];
  const svg = graficoSvg({
    series: calculos.map(({ citado, entrada }) => ({ nome: citado, pontos: curva(entrada) })),
    limitePct: primeiro.entrada.limitePct,
    outrosLimites: outros.map((c) => c.entrada.limitePct),
  });
  const eleva = calculos.some((c) => c.resultado.quedaV < 0);
  const legenda = `Queda de tensão em função da distância${eleva ? ' (valores negativos indicam elevação)' : ''}`;
  // Sem conseguir ler o catálogo, como na tela, a menor seção fica sem avaliação.
  const catalogo = await listarCabos().catch(() => []);
  // Sem as descrições importadas, valem os rótulos do app.
  const descricoes = await lerDescricoes().catch(() => undefined);
  const conteudo = montarConteudo(estudo, [{ legenda, png: await svgParaPng(svg, LARGURA_PNG) }], catalogo, descricoes);
  const emissao = novaEmissao(estudo, descricao, new Date());
  const blob = await gerarWord(conteudo, comEmissao(estudo, emissao), await lerPerfil());
  return { blob, emissao, nome: nomeArquivo(estudo) };
}
