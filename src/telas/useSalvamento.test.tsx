import { act, renderHook } from '@testing-library/react';
import { banco } from '../estudos/banco';
import * as estudos from '../estudos/estudos';
import { MODULOS } from '../estudos/modulos';
import type { Estudo } from '../estudos/tipos';
import { calcularComRascunhos } from '../modulos/quadros/rascunhos';
import { ValorInvalido } from '../estudos/validacao';
import { estudo } from '../testes/dados';
import { estudoQuadros, projetoComCurto } from '../testes/quadros';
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

test('tentar de novo com uma gravação mais nova a caminho não regrava a que tinha falhado', async () => {
  const gravadas: string[] = [];
  let concluir!: () => void;
  const salvar = vi.spyOn(estudos, 'salvarEstudo').mockRejectedValueOnce(new Error('disco cheio'));
  const s = montar();
  act(() => s.current.agendar(estudo({ nome: 'velha' })));
  await act(async () => { await s.current.descarregar(); });
  salvar.mockImplementationOnce((e) => new Promise((ok) => { concluir = () => { gravadas.push(e.nome); ok(e); }; }));
  act(() => s.current.agendar(estudo({ nome: 'nova' })));
  act(() => void s.current.descarregar()); // o relógio disparou: a nova está a caminho do banco
  salvar.mockImplementation(async (e) => { gravadas.push(e.nome); return e; });
  let resposta: boolean | undefined;
  act(() => void s.current.gravarTudo().then((r) => { resposta = r; }));
  await act(async () => concluir());
  expect([resposta, gravadas.at(-1), gravadas.includes('velha')]).toEqual([true, 'nova', false]);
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
  const gravar = banco.estudos.put.bind(banco.estudos);
  vi.spyOn(banco.estudos, 'put').mockImplementation(((e: Estudo) =>
    (e.nome.startsWith('Retida') ? Promise.reject(new Error('disco cheio')) : gravar(e))) as never);
  const s = montar();
  await act(async () => s.current.recuperar());
  expect(s.current.falhas).toMatchObject([{ nome: 'Retida', mensagem: expect.stringContaining('disco cheio') }]);
  expect(await banco.estudos.get('outro')).toMatchObject({ nome: 'Outra' });
  expect(lerPendentes().map((p) => p.nome)).toEqual(['Retida']);
});

test('duas janelas, ou uma queda entre gravar e esquecer, não criam duas cópias nem passam por cima da primeira', async () => {
  localStorage.clear();
  await Promise.all(banco.tables.map((t) => t.clear()));
  await banco.estudos.put(estudo());
  const quando = new Date().toISOString();
  const deNovo = () => reterPendente(estudo({ nome: 'Retida' }), quando);
  const copias = async () => (await banco.estudos.toArray()).filter((e) => e.id !== 'estudo-1');
  deNovo();
  const [a, b] = [montar(), montar()];
  await act(async () => { await Promise.all([a.current.recuperar(), b.current.recuperar()]); });
  const [copia, ...outras] = await copias();
  expect(outras).toEqual([]);
  expect(copia.nome).toBe('Retida (edição recuperada)');

  await banco.estudos.put({ ...copia, nome: 'Já trabalhada' });
  deNovo(); // a página caiu antes de esquecer a edição
  const c = montar();
  await act(async () => c.current.recuperar());
  expect((await copias()).map((e) => e.nome)).toEqual(['Já trabalhada']);
  expect(lerPendentes()).toEqual([]);
});

describe('estudo que se danificou durante a edição', () => {
  const danificado = () => ({ ...estudo(), textos: null }) as never;
  beforeEach(async () => {
    localStorage.clear();
    await Promise.all(banco.tables.map((t) => t.clear()));
    await banco.estudos.put(danificado());
  });

  test('o que se digitou por último, ainda por gravar, vai na cópia feita antes de excluir', async () => {
    const s = montar();
    act(() => s.current.agendar(estudo({ nome: 'Primeira' })));
    await act(async () => s.current.descarregar());
    act(() => s.current.agendar(estudo({ nome: 'Última' })));
    await act(async () => s.current.excluir('estudo-1', () => estudos.excluirEstudo('estudo-1')));
    expect((await banco.estudos.toArray()).map((e) => e.nome)).toEqual(['Última (edição recuperada)']);
    expect(lerPendentes()).toEqual([]);
    expect(s.current.falhas).toEqual([]);
  });

  test('sem onde guardar a edição, não diz que ela está guardada: segue por gravar', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    const s = montar();
    act(() => s.current.agendar(estudo({ nome: 'Editado' })));
    await act(async () => expect(await s.current.gravarTudo()).toBe(false));
    expect(s.current.falhas).toHaveLength(1);
    expect(s.current.falhas[0].acao).toBeUndefined();
    expect(s.current.falhas[0].mensagem).not.toMatch(/continua guardada/);
  });
});

describe('edição que a 0.7.0 deixou por gravar', () => {
  // c1 com 3 kA próprios, num quadro de 6,6 kA: a 0.7.0 o reprovava, e não marcava quem é analisado.
  const da070 = (nome = 'Editado') => {
    const projeto = projetoComCurto();
    delete projeto.curto!.verificarDisparo;
    projeto.curto!.particulares = { c1: { capacidade: { ka: 3, tensao: 380 } } };
    return estudoQuadros({ nome, rascunhos: {}, emissoes: [], projeto });
  };
  beforeEach(async () => {
    localStorage.clear();
    await Promise.all(banco.tables.map((t) => t.clear()));
  });

  test('a gravação falha: o que se abre vem analisado, e não ATENDE', async () => {
    await banco.estudos.put(da070('No banco'));
    anotarPendente(da070());
    vi.spyOn(banco.estudos, 'put').mockRejectedValue(new Error('disco cheio'));
    const s = montar();
    await act(async () => s.current.recuperar());
    expect(s.current.falhas).toMatchObject([{ mensagem: 'disco cheio' }]);
    const aberto = await s.current.abrir('quadros-1') as ReturnType<typeof da070>;
    expect(aberto.nome).toBe('Editado');
    expect(aberto.projeto.curto!.particulares.c1).toEqual({ analisar: true, capacidade: { ka: 3, tensao: 380 } });
    const r = calcularComRascunhos(aberto.projeto, aberto.rascunhos);
    expect(r.curto!.linhas.c1.interrupcao.classe).toBe('nao-atende');
    expect(r.atende).toBe(false);
  });

  test('igual à do banco: não é gravada de novo nem vira cópia, sozinha ou com outra mais nova em conflito', async () => {
    const e = da070();
    await banco.estudos.put(structuredClone(e));
    const guardar = (chave: string, quando: string, estudoGuardado: Estudo, vistas: string[] = []) =>
      localStorage.setItem(`ferramentas-eng:pendente:quadros-1:${chave}`, JSON.stringify({ quando, estudo: estudoGuardado, vistas }));
    guardar('a', '2026-01-12T10:00:00.000Z', e);
    const gravar = vi.spyOn(estudos, 'salvarEstudo');
    const a = montar();
    await act(async () => a.current.recuperar());
    expect([gravar.mock.calls.length, lerPendentes(), await banco.estudos.toArray()]).toEqual([0, [], [e]]);

    guardar('a', '2026-01-12T10:00:00.000Z', e);
    guardar('b', '2026-01-12T11:00:00.000Z', { ...e, cliente: 'outro' }, ['de antes de outra janela gravar']);
    const b = montar();
    await act(async () => b.current.recuperar());
    expect((await banco.estudos.toArray()).map((x) => x.id)).toEqual(['quadros-1']);
    expect(lerPendentes().filter((x) => x.chave.endsWith(':a'))).toEqual([]);
  });
});
