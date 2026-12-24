import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../estudos/banco';
import { App } from '../telas/App';
import { esquecerPerfilPendente } from '../telas/perfilPendente';

export function limparBanco() {
  localStorage.clear();
  esquecerPerfilPendente();
  return Promise.all(banco.tables.map((t) => t.clear()));
}

// jsdom não tem matchMedia; sem ele o app assume o notebook.
export function simularCelular() {
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: false, media: consulta, addEventListener: () => {}, removeEventListener: () => {},
  }));
}

export async function abrirApp() {
  const usuario = userEvent.setup();
  const saida = render(<App />);
  await screen.findByRole('heading', { name: 'Entradas' });
  return { usuario, ...saida };
}

export const campo = (rotulo: string) => screen.getByLabelText<HTMLInputElement>(rotulo);

export async function escrever(usuario: ReturnType<typeof userEvent.setup>, rotulo: string, texto: string) {
  await usuario.clear(campo(rotulo));
  if (texto) await usuario.type(campo(rotulo), texto);
}
