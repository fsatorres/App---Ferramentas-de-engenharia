import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { semIlegais } from '../nucleo/nomes';
import { desenhoDaMarca, GraficoQueda, TRACOS } from './GraficoQueda';

type Props = Parameters<typeof GraficoQueda>[0];

const SVG = 'http://www.w3.org/2000/svg';
const LARGURA = 400; // a mesma do viewBox do gráfico
const ALTURA = 250;
const LINHA = 15; // altura de uma linha da legenda
const NOME_X = 112; // onde começa o nome na legenda
const LARGURA_DO_NOME = (LARGURA - NOME_X - 4) / 11; // em "em" (a letra tem 11 unidades)

// Cores fixas, claras, qualquer que seja o tema; na impressão em cinza, traço e marca distinguem os cenários.
const ESTILO = `
text { font-family: Calibri, Arial, sans-serif; font-size: 11px; fill: #1a1a1a; }
.grade-y { stroke: #d0d0d0; }
.eixo { stroke: #404040; }
.limite line { stroke: #8c8c8c; stroke-width: 2; }
.limite text { fill: #404040; font-weight: bold; paint-order: stroke; stroke: #ffffff; stroke-width: 3px; }
path.serie, path.amostra { stroke-width: 1.6; fill: none; }
.s0 path { stroke: #000000; } .s1 path { stroke: #1f5f8b; } .s2 path { stroke: #7a3b00; } .s3 path { stroke: #17663a; }
.s0 path.marca { fill: #000000; } .s1 path.marca { fill: #1f5f8b; }
.s2 path.marca { fill: #7a3b00; } .s3 path.marca { fill: #17663a; }
path.marca { stroke-width: 0; }
`;

// Largura aproximada de um caractere, em "em", com folga: não há como medir o texto antes de desenhar.
function largura(caractere: string): number {
  const c = caractere.normalize('NFD')[0]; // o acento não alarga a letra
  if (/[MW@%]/.test(c)) return 0.96;
  if (/[m—]/.test(c)) return 0.87;
  if (/[A-Zw<>&+=~]/.test(c)) return 0.76;
  if (/[ ijltfrI.,:;'!|()[\]-]/.test(c)) return 0.4;
  return c.charCodeAt(0) < 0x250 ? 0.6 : 1.2;
}

const medir = (texto: string) => [...texto].reduce((total, c) => total + largura(c), 0);

// Uma palavra que sozinha não cabe é partida.
function partir(palavra: string): string[] {
  const partes = [''];
  for (const c of palavra) {
    if (partes.at(-1) && medir(partes.at(-1) + c) > LARGURA_DO_NOME) partes.push(c);
    else partes[partes.length - 1] += c;
  }
  return partes;
}

function quebrar(nome: string): string[] {
  const linhas: string[] = [];
  for (const palavra of nome.split(/\s+/).filter(Boolean).flatMap(partir)) {
    const junta = linhas.length > 0 ? `${linhas.at(-1)} ${palavra}` : palavra;
    if (linhas.length > 0 && medir(junta) <= LARGURA_DO_NOME) linhas[linhas.length - 1] = junta;
    else linhas.push(palavra);
  }
  return linhas;
}

function novo(pai: Element, nome: string, atributos: Record<string, string | number>, texto?: string): Element {
  const no = pai.appendChild(document.createElementNS(SVG, nome));
  for (const [chave, valor] of Object.entries(atributos)) no.setAttribute(chave, String(valor));
  if (texto !== undefined) no.textContent = texto;
  return no;
}

// No papel há um rótulo por lado, à direita e acima de todas as linhas: nenhuma o atravessa.
function juntarRotulosDosLimites(svg: Element) {
  const textos = [...svg.querySelectorAll('.limite text')];
  const linha = (t: Element) => Number(t.parentElement!.querySelector('line')!.getAttribute('y1'));
  for (const negativo of [false, true]) {
    const lado = textos.filter((t) => t.textContent!.includes('-') === negativo)
      .sort((a, b) => Math.abs(linha(b) - ALTURA) - Math.abs(linha(a) - ALTURA)); // a linha mais alta primeiro
    if (lado.length === 0) continue;
    const [alto, ...outros] = lado;
    if (outros.length > 0) {
      const valores = lado.map((t) => t.textContent!.replace('Limite ', ''))
        .sort((a, b) => Math.abs(parseFloat(a.replace(',', '.'))) - Math.abs(parseFloat(b.replace(',', '.'))));
      alto.textContent = `Limites ${valores.slice(0, -1).join(', ')} e ${valores.at(-1)}`;
      for (const t of outros) t.remove();
    }
    alto.setAttribute('x', String(LARGURA - 20));
    alto.setAttribute('text-anchor', 'end');
  }
}

// O mesmo gráfico da tela, num SVG que se basta: com cores e legenda dentro.
export function graficoSvg(dados: Props): string {
  // Um caractere que o XML recusa impediria desenhar o gráfico.
  const props = { ...dados, series: dados.series.map((s) => ({ ...s, nome: semIlegais(s.nome) })) };
  const caixa = document.createElement('div');
  const raiz = createRoot(caixa);
  flushSync(() => raiz.render(<GraficoQueda {...props} />));
  const svg = caixa.querySelector('figure > svg')!.cloneNode(true) as SVGSVGElement;
  raiz.unmount();

  novo(svg, 'style', {}, ESTILO);
  juntarRotulosDosLimites(svg);
  let y = ALTURA + 12;
  props.series.forEach((serie, i) => {
    const grupo = novo(svg, 'g', { class: `s${i}` });
    novo(grupo, 'path', { class: 'amostra', d: `M52 ${y - 4}h44`, 'stroke-dasharray': TRACOS[i % 4] });
    novo(grupo, 'path', { class: 'marca', d: desenhoDaMarca(i, 103, y - 4) });
    for (const linha of quebrar(serie.nome)) {
      novo(grupo, 'text', { x: NOME_X, y }, linha);
      y += LINHA;
    }
  });
  svg.setAttribute('viewBox', `0 0 ${LARGURA} ${y}`);
  return new XMLSerializer().serializeToString(svg);
}
