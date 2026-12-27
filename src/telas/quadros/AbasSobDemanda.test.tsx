import { render, screen, waitFor } from '@testing-library/react';

// Cada caso segura ou derruba o carregamento do detalhe à vontade.
const rolados: (string | null)[] = [];
beforeEach(() => {
  vi.resetModules();
  rolados.length = 0;
  Element.prototype.scrollIntoView = function rolar() { rolados.push(this.textContent); };
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView;
  vi.doUnmock('./DetalheTrecho');
  vi.doUnmock('./Projeto');
});

async function abrir(chegada: Promise<void>) {
  vi.doMock('./DetalheTrecho', async () => {
    await chegada;
    return { DetalheTrecho: ({ focar }: { focar: boolean }) => <p>chegou, focar: {String(focar)}</p> };
  });
  const { DetalheTrecho } = await import('./AbasSobDemanda');
  const Detalhe = DetalheTrecho as unknown as (p: { salvamento: unknown }) => React.ReactNode;
  const botao = document.body.appendChild(document.createElement('button'));
  botao.focus();
  render(<><input aria-label="outro campo" /><Detalhe salvamento={{}} /></>);
  return botao;
}

test('a mensagem de carregando vem à vista, e o detalhe recebe o foco de quem continua esperando', async () => {
  let chegar!: () => void;
  const botao = await abrir(new Promise<void>((pronto) => { chegar = pronto; }));
  expect(rolados).toEqual(['Carregando o detalhe…']);
  chegar();
  expect(await screen.findByText('chegou, focar: true')).toBeInTheDocument();
  botao.remove();
});

test('quem passou para outro campo enquanto carregava não perde o foco', async () => {
  let chegar!: () => void;
  const botao = await abrir(new Promise<void>((pronto) => { chegar = pronto; }));
  screen.getByLabelText('outro campo').focus();
  chegar();
  expect(await screen.findByText('chegou, focar: false')).toBeInTheDocument();
  botao.remove();
});

test('a mensagem de falha também vem à vista', async () => {
  const botao = await abrir(Promise.reject(new Error('sem rede')));
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o detalhe.');
  // A rolagem é de um efeito, que pode vir depois de a mensagem estar na tela.
  await waitFor(() => expect(rolados.at(-1)).toContain('Não foi possível carregar o detalhe.'));
  botao.remove();
});

async function projeto() {
  const { AbaProjeto, precarregarProjeto } = await import('./AbasSobDemanda');
  const Aba = AbaProjeto as unknown as (p: { salvamento: unknown }) => React.ReactNode;
  return { precarregarProjeto, mostrar: () => render(<Aba salvamento={{}} />) };
}

test('o projeto buscado desde o começo aparece sem “Carregando”', async () => {
  vi.doMock('./Projeto', () => ({ Projeto: () => <p>o projeto</p> }));
  const { precarregarProjeto, mostrar } = await projeto();
  precarregarProjeto();
  await new Promise((pronto) => setTimeout(pronto, 50));
  mostrar();
  expect(screen.getByText('o projeto')).toBeInTheDocument();
});

test('sem o arquivo do projeto, a busca antecipada não estoura, e quem o abre é avisado', async () => {
  vi.doMock('./Projeto', () => Promise.reject(new Error('sem rede')));
  const { precarregarProjeto, mostrar } = await projeto();
  precarregarProjeto();
  mostrar();
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o projeto.');
});
