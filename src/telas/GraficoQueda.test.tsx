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
