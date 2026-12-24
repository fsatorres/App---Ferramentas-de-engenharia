import { act, renderHook } from '@testing-library/react';
import * as estudos from '../estudos/estudos';
import { estudo } from '../testes/dados';
import { useSalvamento } from './useSalvamento';

const montar = () => renderHook(() => useSalvamento()).result;

afterEach(() => vi.restoreAllMocks());

test('gravarTudo só responde depois da gravação que já estava em andamento', async () => {
  let concluir!: () => void;
  vi.spyOn(estudos, 'salvarEstudo').mockImplementation((e) => new Promise((ok) => { concluir = () => ok(e); }));
  const s = montar();
  act(() => s.current.agendar(estudo()));
  act(() => void s.current.descarregar()); // o relógio disparou: não há mais nada pendente, só em andamento
  let resposta: boolean | undefined;
  act(() => void s.current.gravarTudo().then((r) => { resposta = r; }));
  await act(async () => {});
  expect(resposta).toBeUndefined();
  await act(async () => concluir());
  expect(resposta).toBe(true);
});

test('gravarTudo grava o pendente, tenta de novo o que falhou e diz se ficou tudo gravado', async () => {
  const salvar = vi.spyOn(estudos, 'salvarEstudo').mockRejectedValue(new Error('disco cheio'));
  const s = montar();
  act(() => s.current.agendar(estudo()));
  await act(async () => expect(await s.current.gravarTudo()).toBe(false));
  expect(s.current.falhas.map((f) => f.mensagem)).toEqual(['disco cheio']);
  salvar.mockImplementation(async (e) => e);
  await act(async () => expect(await s.current.gravarTudo()).toBe(true));
  expect(s.current.falhas).toEqual([]);
});
