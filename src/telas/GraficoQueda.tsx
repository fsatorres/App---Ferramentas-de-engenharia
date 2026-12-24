import { formatar, paraCampo } from '../nucleo/numeros';

type Serie = { nome: string; pontos: { comprimento: number; quedaPct: number }[] };

const L = 400;
const A = 250;
const MARGEM = { esq: 52, dir: 16, topo: 12, base: 48 };
// Traço e marcador distinguem os cenários sem depender de cor.
export const TRACOS = ['none', '8 4', '2 4', '10 3 2 3'];

// Formas desenhadas em volta do ponto: um caractere não ficaria centrado no fim da linha.
export function desenhoDaMarca(i: number, x: number, y: number): string {
  const ponto = (dx: number, dy: number) => `${x + dx} ${y + dy}`;
  const poligono = (...cantos: [number, number][]) => `M${cantos.map(([dx, dy]) => ponto(dx, dy)).join('L')}Z`;
  switch (i % 4) {
    case 0: return `M${ponto(-4, 0)}A4 4 0 1 0 ${ponto(4, 0)}A4 4 0 1 0 ${ponto(-4, 0)}Z`;
    case 1: return poligono([-3.5, -3.5], [3.5, -3.5], [3.5, 3.5], [-3.5, 3.5]);
    case 2: return poligono([0, -4], [4.5, 4], [-4.5, 4]);
    default: return poligono([0, -5], [5, 0], [0, 5], [-5, 0]);
  }
}

// Passo "redondo" (1, 2 ou 5 × 10ⁿ) para cerca de 4 divisões.
function marcacoes(min: number, max: number): number[] {
  const bruto = (max - min) / 4 || 1;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = potencia * ([1, 2, 5, 10].find((m) => m * potencia >= bruto) ?? 10);
  const inicio = Math.floor(min / passo);
  const fim = Math.ceil(max / passo);
  return Array.from({ length: fim - inicio + 1 }, (_, i) => (inicio + i) * passo);
}

const rotulo = (v: number) => formatar(v, Number.isInteger(v) ? 0 : Math.abs(v) < 0.1 ? 3 : Math.abs(v * 10 % 1) > 1e-9 ? 2 : 1);

type Props = { series: Serie[]; limitePct: number; outrosLimites?: number[] };

export function GraficoQueda({ series, limitePct, outrosLimites = [] }: Props) {
  const todos = [...new Set([limitePct, ...outrosLimites])];
  const maior = Math.max(...todos);
  const pontos = series.flatMap((s) => s.pontos);
  const quedas = pontos.map((p) => p.quedaPct);
  const eleva = quedas.some((q) => q < 0);
  const y = marcacoes(eleva ? Math.min(...quedas, -maior) : 0, Math.max(...quedas, maior) * 1.08);
  const x = marcacoes(0, Math.max(...pontos.map((p) => p.comprimento), 1));
  const px = (c: number) => MARGEM.esq + (c / x.at(-1)!) * (L - MARGEM.esq - MARGEM.dir);
  const py = (q: number) => MARGEM.topo + ((y.at(-1)! - q) / (y.at(-1)! - y[0])) * (A - MARGEM.topo - MARGEM.base);
  const limites = eleva ? todos.flatMap((l) => [l, -l]) : todos;

  return (
    <figure className="grafico">
      <svg viewBox={`0 0 ${L} ${A}`} role="img"
        aria-label={`Queda de tensão por distância, com o limite de ${todos.map(paraCampo).join('% e ')}%`}>
        {y.map((v) => (
          <g key={v}>
            <line className="grade-y" x1={MARGEM.esq} x2={L - MARGEM.dir} y1={py(v)} y2={py(v)} />
            <text x={MARGEM.esq - 6} y={py(v) + 4} textAnchor="end">{rotulo(v)}</text>
          </g>
        ))}
        {x.map((v) => <text key={v} x={px(v)} y={A - MARGEM.base + 18} textAnchor="middle">{rotulo(v)}</text>)}
        <line className="eixo" x1={MARGEM.esq} x2={MARGEM.esq} y1={MARGEM.topo} y2={A - MARGEM.base} />
        <line className="eixo" x1={MARGEM.esq} x2={L - MARGEM.dir} y1={py(0)} y2={py(0)} />
        <text x={(L + MARGEM.esq) / 2} y={A - 6} textAnchor="middle">Distância (m)</text>
        <text transform={`translate(13 ${(A - MARGEM.base) / 2}) rotate(-90)`} textAnchor="middle">Queda (%)</text>
        {limites.map((l) => (
          <g key={l} className="limite">
            <line x1={MARGEM.esq} x2={L - MARGEM.dir} y1={py(l)} y2={py(l)} />
            <text x={MARGEM.esq + 6} y={py(l) - 5}>Limite {paraCampo(l)}%</text>
          </g>
        ))}
        {series.map((s, i) => {
          const ultimo = s.pontos.at(-1);
          return (
            <g key={i} className={`s${i}`}>
              <path className="serie" strokeDasharray={TRACOS[i % 4]} fill="none"
                d={s.pontos.map((p, j) => `${j ? 'L' : 'M'}${px(p.comprimento)} ${py(p.quedaPct)}`).join(' ')} />
              {ultimo && (
                <path className="marca" d={desenhoDaMarca(i, px(ultimo.comprimento), py(ultimo.quedaPct))} />
              )}
            </g>
          );
        })}
      </svg>
      <figcaption>
        {series.map((s, i) => (
          <span key={i} className={`s${i}`}>
            <svg width="44" height="12" aria-hidden="true">
              <path className="amostra" d="M0 6H30" strokeDasharray={TRACOS[i % 4]} fill="none" />
              <path className="marca" d={desenhoDaMarca(i, 37, 6)} />
            </svg>
            <span>{s.nome}</span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
