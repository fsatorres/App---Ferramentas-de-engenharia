import { act, renderHook } from '@testing-library/react';
import { banco } from '../estudos/banco';
import { lerPerfil } from '../estudos/estudos';
import { limparBanco } from '../testes/tela';
import { gravarPerfil, useFalhaDoPerfil } from './perfilPendente';

beforeEach(async () => {
  await limparBanco();
});
afterEach(() => vi.restoreAllMocks());

test('o erro de uma gravação some quando a seguinte, já pedida, dá certo', async () => {
  const falha = renderHook(() => useFalhaDoPerfil());
  vi.spyOn(banco.config, 'put').mockRejectedValueOnce(new Error('Sem espaço.'));
  await act(async () => {
    const primeira = gravarPerfil({ responsavel: 'Ana' });
    const segunda = gravarPerfil({ registro: 'CREA 1' });
    await expect(primeira).rejects.toThrow('Sem espaço.');
    await segunda;
  });
  expect(await lerPerfil()).toMatchObject({ responsavel: 'Ana', registro: 'CREA 1' });
  expect(falha.result.current).toBe('');
});
