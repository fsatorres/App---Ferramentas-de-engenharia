import { render, screen } from '@testing-library/react';
import { GraficoQueda } from './GraficoQueda';

const serie = (nome: string, pct: number) => ({
  nome, pontos: [{ comprimento: 0, quedaPct: 0 }, { comprimento: 100, quedaPct: pct }],
});

test('limite rotulado, eixos com unidade e séries distintas sem depender de cor', () => {
  const { container } = render(<GraficoQueda series={[serie('A', 2), serie('B', 5)]} limitePct={4} />);
  expect(screen.getByRole('img', { name: /queda de tensão por distância/i })).toBeInTheDocument();
  expect(screen.getByText('Limite 4%')).toBeInTheDocument();
  expect(screen.getByText('Distância (m)')).toBeInTheDocument();
  expect(screen.getByText('Queda (%)')).toBeInTheDocument();
  const tracos = [...container.querySelectorAll('path.serie')].map((p) => p.getAttribute('stroke-dasharray'));
  expect(tracos).toHaveLength(2);
  expect(new Set(tracos).size).toBe(2);
  expect(screen.getByText('A')).toBeInTheDocument();
});

test('elevação: desenha o limite dos dois lados e não sai da área', () => {
  const { container } = render(<GraficoQueda series={[serie('A', -6)]} limitePct={4} />);
  expect(screen.getByText('Limite -4%')).toBeInTheDocument();
  expect(container.innerHTML).not.toContain('NaN');
});

test('cada marcador é uma forma centrada no fim da sua linha', () => {
  const { container } = render(<GraficoQueda series={[1, 2, 3, 4].map((i) => serie(`S${i}`, i))} limitePct={5} />);
  const figura = container.querySelector('figure > svg')!;
  const pares = (d: string) => d.split(/(?=[MLAZ])/).map((c) => c.slice(1).trim().split(/[\s,]+/).slice(-2).map(Number))
    .filter((p) => p.length === 2);
  const marcas = [...figura.querySelectorAll('path.marca')];
  expect(marcas).toHaveLength(4);
  expect(new Set(marcas.map((m) => m.getAttribute('d')!.replace(/[\d.\s-]/g, ''))).size).toBeGreaterThanOrEqual(3);
  marcas.forEach((marca, i) => {
    const fim = pares(figura.querySelectorAll('path.serie')[i].getAttribute('d')!).at(-1)!;
    const pontos = pares(marca.getAttribute('d')!);
    for (const eixo of [0, 1]) {
      const valores = pontos.map((p) => p[eixo]);
      expect((Math.min(...valores) + Math.max(...valores)) / 2).toBeCloseTo(fim[eixo], 6);
    }
  });
});
