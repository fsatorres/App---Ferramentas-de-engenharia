// O que se digita entre pedir outro estudo e ele chegar não pode cair no que está saindo.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../estudos/banco';
import { estudoQuadros } from '../testes/quadros';
import { campo, limparBanco } from '../testes/tela';
import { App } from './App';

beforeEach(async () => {
  await limparBanco();
  await banco.estudos.put(estudoQuadros({ id: 'antigo', nome: 'Antigo' }));
});

test.each([['Quadros e demanda', 'Nome do projeto'], ['Queda de tensão', 'Nome do estudo']])(
  'novo estudo (%s): o que se digita até a tela mudar não renomeia o anterior', async (tipo, rotulo) => {
    const usuario = userEvent.setup();
    render(<App />);
    await screen.findByLabelText('Nome do projeto', {}, { timeout: 5000 });
    await usuario.click(screen.getByRole('button', { name: 'Novo estudo' }));
    // Sem esperar nada: a tela ainda é a do anterior.
    fireEvent.click(screen.getByRole('button', { name: tipo }));
    fireEvent.change(campo('Nome do projeto'), { target: { value: 'RENOMEADO' } });
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>(rotulo).value).not.toMatch(/Antigo|RENOMEADO/), { timeout: 5000 });
    await new Promise((pronto) => setTimeout(pronto, 800)); // o salvamento automático já teria gravado
    expect((await banco.estudos.get('antigo'))!.nome).toBe('Antigo');
  });
