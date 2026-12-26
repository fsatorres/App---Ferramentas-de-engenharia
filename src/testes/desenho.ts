// Leitura do SVG do unifilar e medida de sobreposição, para os testes do desenho.
import { larguraDoTexto } from '../modulos/quadros/unifilar/simbolos';

export function ler(svg: string): Element {
  const documento = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(documento.querySelector('parsererror')).toBeNull();
  return documento.documentElement;
}
export type Caixa = { x1: number; y1: number; x2: number; y2: number; que: string };
export const n = (e: Element, a: string) => Number(e.getAttribute(a));

// Largura por excesso; altura do acento da maiúscula até a perna do “g”.
export function caixas(raiz: Element): { textos: Caixa[]; tracos: Caixa[] } {
  const saida = { textos: [] as Caixa[], tracos: [] as Caixa[] };
  const traco = (que: string, x1: number, y1: number, x2: number, y2: number) => saida.tracos.push({ x1, y1, x2, y2, que });
  for (const e of raiz.querySelectorAll('text, line, rect, path, circle')) {
    expect(e.closest('[transform]')).toBeNull();
    if (e.tagName === 'text') {
      const tamanho = n(e, 'font-size');
      const largura = larguraDoTexto(e.textContent!, tamanho, e.getAttribute('font-weight') === 'bold');
      const inicio = { start: 0, middle: 0.5, end: 1 }[e.getAttribute('text-anchor') ?? 'start']!;
      const x1 = n(e, 'x') - largura * inicio;
      saida.textos.push({ x1, x2: x1 + largura, y1: n(e, 'y') - 0.9 * tamanho, y2: n(e, 'y') + 0.22 * tamanho, que: e.textContent! });
    } else if (e.tagName === 'line') traco('linha', n(e, 'x1'), n(e, 'y1'), n(e, 'x2'), n(e, 'y2'));
    else if (e.tagName === 'circle') traco('círculo', n(e, 'cx') - n(e, 'r'), n(e, 'cy') - n(e, 'r'), n(e, 'cx') + n(e, 'r'), n(e, 'cy') + n(e, 'r'));
    else if (e.tagName === 'path') {
      const v = e.getAttribute('d')!.match(/-?[\d.]+/g)!.map(Number);
      const xs = v.filter((_, i) => i % 2 === 0);
      const ys = v.filter((_, i) => i % 2);
      traco('seta', Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    } else if (!e.hasAttribute('data-fundo')) {
      const [x, y, l, a] = ['x', 'y', 'width', 'height'].map((k) => n(e, k));
      for (const [x1, y1, x2, y2] of [[x, y, x + l, y], [x, y + a, x + l, y + a], [x, y, x, y + a], [x + l, y, x + l, y + a]]) traco('borda', x1, y1, x2, y2);
    }
  }
  return saida;
}
const cruzam = (a: Caixa, b: Caixa) => {
  const [x1, x2, y1, y2] = [Math.min(b.x1, b.x2), Math.max(b.x1, b.x2), Math.min(b.y1, b.y2), Math.max(b.y1, b.y2)];
  const folga = 1e-6;
  return a.x1 < x2 - folga && x1 < a.x2 - folga && a.y1 < y2 - folga && y1 < a.y2 - folga
    // Linhas horizontais e verticais não têm espessura.
    || (x1 === x2 && x1 > a.x1 && x1 < a.x2 && y1 < a.y2 && y2 > a.y1) || (y1 === y2 && y1 > a.y1 && y1 < a.y2 && x1 < a.x2 && x2 > a.x1);
};
export function sobreposicoes(svg: string): string[] {
  const raiz = ler(svg);
  const [x, y, l, a] = raiz.getAttribute('viewBox')!.split(' ').map(Number);
  const c = caixas(raiz);
  return [
    ...c.textos.flatMap((t, i) => c.textos.slice(i + 1).filter((o) => cruzam(t, o)).map((o) => `“${t.que}” e “${o.que}”`)),
    ...c.textos.flatMap((t) => c.tracos.filter((o) => cruzam(t, o)).map((o) => `“${t.que}” e ${o.que} ${o.x1},${o.y1}`)),
    ...[...c.textos, ...c.tracos].filter((t) => t.x1 < x || t.y1 < y || t.x2 > x + l || t.y2 > y + a).map((t) => `fora da folha: ${t.que}`),
  ];
}
