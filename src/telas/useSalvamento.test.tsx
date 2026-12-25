import { act, renderHook } from '@testing-library/react';
import { banco } from '../estudos/banco';
import * as estudos from '../estudos/estudos';
import { MODULOS } from '../estudos/modulos';
import { ValorInvalido } from '../estudos/validacao';
import { estudo } from '../testes/dados';
import { estudoQuadros } from '../testes/quadros';
import { anotarPendente, lerPendentes, reterPendente } from './pendentes';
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

test('estudo de uma versão mais nova: avisa, não guarda a edição para depois e não impede a atualização', async () => {
  vi.spyOn(estudos, 'salvarEstudo').mockRejectedValue(new estudos.EstudoMaisNovo('X'));
  const s = montar();
  act(() => s.current.agendar(estudo()));
  await act(async () => expect(await s.current.gravarTudo()).toBe(true));
  expect(s.current.falhas).toHaveLength(1);
  expect(s.current.falhas[0].mensagem).toMatch(/versão mais nova/);
  expect(lerPendentes()).toEqual([]); // recuperada depois, passaria por cima do estudo novo
});

test('ao abrir, a edição pendente de um estudo mais novo é descartada', async () => {
  anotarPendente(estudo());
  vi.spyOn(estudos, 'abrirEstudo').mockRejectedValue(new estudos.EstudoMaisNovo('X'));
  const salvar = vi.spyOn(estudos, 'salvarEstudo');
  const s = montar();
  await act(async () => s.current.recuperar());
  expect(salvar).not.toHaveBeenCalled();
  expect(lerPendentes()).toEqual([]);
});

test('a edição que uma versão não lia é gravada pela que passa a ler', async () => {
  await Promise.all(banco.tables.map((t) => t.clear()));
  const doAppNovo = estudoQuadros({ nome: 'Editado' });
  anotarPendente(doAppNovo);
  const chave = Object.keys(localStorage)[0];
  // Este app faz as vezes do antigo, que não conhece o tipo de uma carga.
  const ler = vi.spyOn(MODULOS.quadros, 'ler').mockImplementation(() => {
    throw new ValorInvalido('projeto.circuitos[0].cargas[0].tipo');
  });
  const antigo = montar();
  await act(async () => antigo.current.recuperar());
  expect(antigo.current.falhas).toMatchObject([{ id: 'quadros-1', nome: 'Editado', acao: 'descartar' }]);
  expect(antigo.current.falhas[0].mensagem).toContain('circuito 1 “c1”, carga 1: tipo da carga (valor inválido)');
  await act(async () => expect(await antigo.current.gravarTudo()).toBe(true)); // não impede a atualização
  expect(localStorage.getItem(chave)).toBeTruthy();
  ler.mockRestore();
  const novo = montar();
  await act(async () => novo.current.recuperar());
  expect(novo.current.falhas).toEqual([]);
  expect(await banco.estudos.get('quadros-1')).toMatchObject({ nome: 'Editado', projeto: doAppNovo.projeto });
  expect(localStorage.length).toBe(0);
});

test('se o estudo do banco se danifica durante a edição, ela fica guardada e é dita', async () => {
  localStorage.clear();
  await banco.estudos.put({ ...estudo(), textos: null } as never);
  const s = montar();
  act(() => s.current.agendar(estudo({ nome: 'Editado' })));
  await act(async () => expect(await s.current.gravarTudo()).toBe(true));
  expect(s.current.falhas).toMatchObject([{ nome: 'Editado', acao: 'descartar' }]);
  expect(lerPendentes()).toMatchObject([{ nome: 'Editado', retida: true }]);
});

test('uma edição retida que não se consegue gravar como cópia não impede as outras', async () => {
  localStorage.clear();
  await Promise.all(banco.tables.map((t) => t.clear()));
  await banco.estudos.put(estudo());
  reterPendente(estudo({ nome: 'Retida' }), new Date().toISOString());
  anotarPendente(estudo({ id: 'outro', nome: 'Outra' }));
  const salvar = estudos.salvarEstudo;
  vi.spyOn(estudos, 'salvarEstudo').mockImplementation((e) =>
    (e.nome.startsWith('Retida') ? Promise.reject(new Error('disco cheio')) : salvar(e)));
  const s = montar();
  await act(async () => s.current.recuperar());
  expect(s.current.falhas).toMatchObject([{ nome: 'Retida', mensagem: expect.stringContaining('disco cheio') }]);
  expect(await banco.estudos.get('outro')).toMatchObject({ nome: 'Outra' });
  expect(lerPendentes().map((p) => p.nome)).toEqual(['Retida']);
});
