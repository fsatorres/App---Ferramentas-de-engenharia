import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { limparBanco } from '../testes/tela';
import { Configuracoes } from './Configuracoes';

beforeEach(limparBanco);

test('a página cobre a tela do iPhone e não é indexada', () => {
  const pagina = readFileSync('index.html', 'utf8');
  expect(pagina).toContain('viewport-fit=cover');
  expect(pagina).toContain('<meta name="robots" content="noindex" />');
  const estilos = readFileSync('src/telas/estilos.css', 'utf8');
  expect(estilos).toContain('safe-area-inset-bottom');
  expect(estilos).toMatch(/pointer: coarse[^{]*\{\s*input, select, textarea \{ font-size: 16px; \}/);
});

test('Configurações diz como instalar no iPhone e que os estudos ficam separados', async () => {
  render(<Configuracoes />);
  expect(await screen.findByText(/No iPhone: abra o app no Safari, toque em Compartilhar e em “Adicionar à Tela de Início”\. Os estudos do app instalado ficam separados dos do Safari\./)).toBeInTheDocument();
});
