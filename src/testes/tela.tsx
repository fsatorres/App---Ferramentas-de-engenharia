import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VERSAO_DADOS } from '../catalogo/fabrica';
import { banco } from '../estudos/banco';
import { App } from '../telas/App';
import { esquecerPerfilPendente } from '../telas/perfilPendente';

// Os cabos de fábrica ficam marcados como já carregados: cada teste monta o catálogo que quiser.
export async function limparBanco() {
  localStorage.clear();
  esquecerPerfilPendente();
  await Promise.all(banco.tables.map((t) => t.clear()));
  await banco.config.put({ chave: 'cabosDeFabrica', valor: VERSAO_DADOS });
}

// jsdom não tem matchMedia; sem ele o app assume o notebook.
export function simularTela({ largo = false, ponteiroFino = false }) {
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: consulta.includes('min-width') ? largo : consulta.includes('pointer: fine') && ponteiroFino,
    media: consulta, addEventListener: () => {}, removeEventListener: () => {},
  }));
}
export const simularCelular = () => simularTela({});

export async function abrirApp() {
  const usuario = userEvent.setup();
  const saida = render(<App />);
  await screen.findByRole('heading', { name: 'Entradas' });
  // No notebook, o relatório chega depois.
  await waitFor(() => expect(screen.queryByText('Carregando o relatório…')).not.toBeInTheDocument(), { timeout: 5000 });
  return { usuario, ...saida };
}

export const campo = (rotulo: string) => screen.getByLabelText<HTMLInputElement>(rotulo);

export async function escrever(usuario: ReturnType<typeof userEvent.setup>, rotulo: string, texto: string) {
  await usuario.clear(campo(rotulo));
  if (texto) await usuario.type(campo(rotulo), texto);
}
