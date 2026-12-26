import pacote from '../../package.json';
import { calcular, type Entrada } from '../modulos/queda-tensao/calculo';
import { salvarCabo } from '../catalogo/catalogo';
import { cabo, comInstalacao, comoQueda, entrada, estudo, familia, instalacao } from '../testes/dados';
import { banco } from './banco';
import {
  abrirEstudo, backupPendente, EstudoMaisNovo, excluirEstudo, lerPerfil, listarEstudos, novoEstudo,
  registrarBackup, salvarEstudo, salvarPerfil,
} from './estudos';
import { detalharDivergencias } from './emissao';
import type { Cenario, Emissao, Estudo } from './tipos';

const divergencias = (e: Estudo) => detalharDivergencias(comoQueda(e)).map((d) => d.cenarioId);

beforeEach(() => Promise.all(banco.tables.map((t) => t.clear())));
afterEach(() => vi.useRealTimers());

const agoraE = (iso: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });

test('novoEstudo devolve um estudo vazio, com um cenário, sem gravar', async () => {
  agoraE('2026-02-01T10:00:00.000Z');
  const e = novoEstudo();
  expect(e).toEqual({
    id: expect.any(String), modulo: 'queda-tensao', nome: 'Novo estudo', cliente: '', local: '',
    responsavel: '', registro: '', art: '', revisao: '00', criadoEm: '2026-02-01T10:00:00.000Z',
    alteradoEm: '2026-02-01T10:00:00.000Z', versaoApp: pacote.version,
    cenarios: [{ id: expect.any(String), nome: 'Cenário 1', entrada: null, rascunho: {} }],
    textos: { objetivo: '', conclusao: '' }, emissoes: [],
  });
  expect(novoEstudo().id).not.toBe(e.id);
  expect(await listarEstudos()).toEqual([]);
});

test('salvar atualiza a data e a versão e guarda uma cópia', async () => {
  agoraE('2026-03-01T10:00:00.000Z');
  const original = estudo();
  const salvo = await salvarEstudo(original);
  expect(salvo).toEqual({ ...estudo(), alteradoEm: '2026-03-01T10:00:00.000Z', versaoApp: pacote.version });
  expect(original).toEqual(estudo());
  original.cenarios[0].entrada!.cabo.r = 99;
  expect(salvo.cenarios[0].entrada!.cabo.r).toBe(0.9);
  expect(await abrirEstudo(salvo.id)).toEqual(salvo);
});

test('cenário com rascunho incompleto é salvo e reaberto sem perda', async () => {
  const cenario: Cenario = { id: 'c', nome: 'Incompleto', entrada: null, rascunho: { tensao: '2,', fp: '' } };
  await salvarEstudo(estudo({ cenarios: [cenario] }));
  expect(comoQueda(await abrirEstudo('estudo-1')).cenarios).toEqual([cenario]);
});

test('o quinto cenário é recusado e o estudo gravado não muda', async () => {
  const quatro = [1, 2, 3, 4].map((n): Cenario => ({ id: `c${n}`, nome: `C${n}`, entrada: null, rascunho: {} }));
  const salvo = await salvarEstudo(estudo({ cenarios: quatro }));
  await expect(salvarEstudo({ ...salvo, cenarios: [...quatro, { ...quatro[0], id: 'c5' }] }))
    .rejects.toThrow('no máximo 4 cenários');
  expect(await abrirEstudo(salvo.id)).toEqual(salvo);
});

test('lista do alterado mais recentemente para o mais antigo, e exclui', async () => {
  agoraE('2026-03-01T10:00:00.000Z');
  await salvarEstudo(estudo({ id: 'b' }));
  vi.setSystemTime(new Date('2026-03-03T10:00:00.000Z'));
  await salvarEstudo(estudo({ id: 'a' }));
  vi.setSystemTime(new Date('2026-03-02T10:00:00.000Z'));
  await salvarEstudo(estudo({ id: 'c' }));
  expect((await listarEstudos()).map((e) => e.id)).toEqual(['a', 'c', 'b']);
  await excluirEstudo('c');
  expect((await listarEstudos()).map((e) => e.id)).toEqual(['a', 'b']);
  expect(await abrirEstudo('c')).toBeUndefined();
});

test('editar um cabo do catálogo não muda o estudo', async () => {
  const c = cabo();
  await salvarCabo(c);
  await salvarEstudo(estudo({ cenarios: [{ id: 'c1', nome: 'C', entrada: entrada({ cabo: c }), rascunho: null }] }));
  await salvarCabo({ ...c, r: 5 });
  expect(comoQueda(await abrirEstudo('estudo-1')).cenarios[0].entrada!.cabo).toEqual(cabo());
});

describe('salvar recusa o que não poderia voltar de um arquivo, sem gravar nada', () => {
  const com = (mudar: (e: any) => void) => {
    const e = estudo();
    mudar(e);
    return e;
  };
  const cc = (mudar: (entrada: any) => void) => com((e) => {
    e.cenarios[0].entrada.sistema = 'cc';
    mudar(e.cenarios[0].entrada);
  });
  const noCenario = (nome: string, campo: string) =>
    `Não foi possível salvar. O estudo "Alimentador QGBT" tem um valor inválido no "${nome}", campo ${campo}.`;
  const quantidade =
    'Não foi possível salvar. O estudo "Alimentador QGBT" precisa ter no mínimo 1 e no máximo 4 cenários.';

  test.each([
    ['nenhum cenário', com((e) => { e.cenarios = []; }), quantidade],
    ['ids de cenário repetidos', com((e) => { e.cenarios[1].id = 'c1'; }), noCenario('Cenário 2', 'id')],
    ['NaN', com((e) => { e.cenarios[1].entrada.tensao = NaN; }), noCenario('Cenário 2', 'entrada.tensao')],
    ['infinito', com((e) => { e.cenarios[0].entrada.comprimento = Infinity; }), noCenario('Cenário 1', 'entrada.comprimento')],
    ['fp NaN em CC', cc((x) => { x.fp = NaN; }), noCenario('Cenário 1', 'entrada.fp')],
    ['X NaN em CC', cc((x) => { x.cabo.x = NaN; }), noCenario('Cenário 1', 'entrada.cabo.x')],
    [
      'quedaPct emitida NaN', com((e) => { e.emissoes[0].resultados[0].quedaPct = NaN; }),
      'Não foi possível salvar. O estudo "Alimentador QGBT" tem um valor inválido no campo emissoes[0].resultados[0].quedaPct.',
    ],
  ])('%s', async (_, ruim, mensagem) => {
    await banco.estudos.put(estudo());
    await expect(salvarEstudo(ruim)).rejects.toThrow(new Error(mensagem));
    expect(await banco.estudos.toArray()).toEqual([estudo()]);
  });

  test('logotipo que não é PNG nem JPEG', async () => {
    const bom = { responsavel: 'Ana', registro: '', logotipo: null };
    await salvarPerfil(bom);
    await expect(salvarPerfil({ ...bom, logotipo: 'data:image/svg+xml;base64,AAAA' })).rejects.toThrow(
      new Error('Não foi possível salvar o perfil: o logotipo precisa ser uma imagem PNG ou JPEG.'),
    );
    expect(await lerPerfil()).toEqual(bom);
  });
});

describe('divergencias', () => {
  const saida = calcular(entrada());
  const pct = saida.ok ? saida.resultado.quedaPct : NaN;
  const cenario = (id: string, e = entrada()): Cenario => ({ id, nome: id, entrada: e, rascunho: null });
  const emitido = (resultados: [string, number][]) => ({
    revisao: '00', data: '2026-01-10', descricao: '', versaoApp: '0.1.0',
    resultados: resultados.map(([cenarioId, quedaPct]) => ({ cenarioId, quedaPct })),
  });

  test('sem emissões não há divergência', () => {
    expect(divergencias(estudo({ emissoes: [] }))).toEqual([]);
  });

  test('aponta diferença maior que 1e-9 em relação à última emissão', () => {
    const e = estudo({
      cenarios: [cenario('igual'), cenario('folga'), cenario('mais'), cenario('menos'), cenario('novo')],
      emissoes: [
        emitido([['igual', 99]]),
        emitido([['igual', pct], ['folga', pct + 5e-10], ['mais', pct + 2e-9], ['menos', pct - 2e-9]]),
      ],
    });
    expect(divergencias(e)).toEqual(['mais', 'menos']);
  });

  test('o emitido que já não calcula diverge; sem entrada é ignorado', () => {
    const e = estudo({
      cenarios: [cenario('invalido', entrada({ tensao: -1 })), { id: 'vazio', nome: 'v', entrada: null, rascunho: {} }],
      emissoes: [emitido([['invalido', pct], ['vazio', pct], ['excluido', pct]])],
    });
    expect(divergencias(e)).toEqual(['invalido']);
  });
});

describe('divergencias de limite e situação', () => {
  const saida = calcular(entrada());
  const quedaPct = saida.ok ? saida.resultado.quedaPct : NaN;
  const com = (limitePct: number, emitido: { limitePct?: number; atende?: boolean }) => estudo({
    cenarios: [{ id: 'c1', nome: 'A', entrada: entrada({ limitePct }), rascunho: null }],
    emissoes: [{ revisao: '00', data: '2026-01-10', descricao: '', versaoApp: '0.1.0',
      resultados: [{ cenarioId: 'c1', quedaPct, ...emitido }] }],
  });

  test('mudar só o limite diverge, com a mesma queda', () => {
    expect(divergencias(com(1, { limitePct: 4, atende: true }))).toEqual(['c1']);
    expect(divergencias(com(5, { limitePct: 4, atende: true }))).toEqual(['c1']);
    expect(divergencias(com(4, { limitePct: 4, atende: true }))).toEqual([]);
  });

  test('situação diferente diverge', () => {
    expect(divergencias(com(4, { limitePct: 4, atende: false }))).toEqual(['c1']);
  });

  test('emissão antiga, sem limite nem situação, compara só a queda', () => {
    expect(divergencias(com(1, {}))).toEqual([]);
  });
});

test('o perfil ausente vem vazio; o salvo volta igual', async () => {
  expect(await lerPerfil()).toEqual({ responsavel: '', registro: '', logotipo: null });
  const perfil = { responsavel: 'Ana', registro: 'CREA 1', logotipo: 'data:image/png;base64,AAAA' };
  await salvarPerfil(perfil);
  expect(await lerPerfil()).toEqual(perfil);
  expect(await banco.config.get('perfil')).toEqual({ chave: 'perfil', valor: perfil });
});

describe('backupPendente', () => {
  const dia = (n: number, ms = 0) => new Date(Date.UTC(2026, 0, 1 + n, 0, 0, 0, ms));

  test('sem estudos não há o que lembrar', async () => {
    await registrarBackup(dia(0));
    expect(await backupPendente(dia(100))).toBe(false);
  });

  test('sem backup, conta do estudo mais antigo', async () => {
    await banco.estudos.bulkPut([
      estudo({ id: 'novo', criadoEm: dia(20).toISOString() }),
      estudo({ id: 'velho', criadoEm: dia(0).toISOString() }),
    ]);
    expect(await backupPendente(dia(30))).toBe(false);
    expect(await backupPendente(dia(30, 1))).toBe(true);
  });

  test('último backup no futuro vale como nenhum', async () => {
    await banco.estudos.put(estudo({ criadoEm: dia(0).toISOString() }));
    await registrarBackup(dia(400));
    expect(await backupPendente(dia(31))).toBe(true);
    expect(await backupPendente(dia(30))).toBe(false);
  });

  test('com backup, conta do último', async () => {
    await banco.estudos.put(estudo({ criadoEm: dia(0).toISOString() }));
    await registrarBackup(dia(40));
    expect(await banco.config.get('ultimoBackup')).toEqual({ chave: 'ultimoBackup', valor: dia(40).toISOString() });
    expect(await backupPendente(dia(70))).toBe(false);
    expect(await backupPendente(dia(70, 1))).toBe(true);
  });
});

test('a mensagem de erro chama o cenário sem nome pelo mesmo rótulo da tela', async () => {
  const c = (id: string, nome: string, tensao = 380): Cenario => ({ id, nome, entrada: entrada({ tensao }), rascunho: null });
  await expect(salvarEstudo(estudo({ cenarios: [c('a', 'Cenário 2'), c('b', '', NaN)] })))
    .rejects.toThrow('no "Cenário 3", campo entrada.tensao');
  await expect(salvarEstudo(estudo({ cenarios: [c('a', 'Bomba', NaN)] })))
    .rejects.toThrow('no cenário "Bomba", campo entrada.tensao');
});

describe('divergencias de ampacidade', () => {
  const emissao = (e: Entrada, mudar: Partial<Emissao['resultados'][number]> = {}) => {
    const saida = calcular(e);
    if (!saida.ok) throw new Error('entrada inválida');
    const { quedaPct, atende, ampacidade } = saida.resultado;
    return { revisao: '00', data: '2026-01-10', descricao: '', versaoApp: '0.1.0',
      resultados: [{ cenarioId: 'c1', quedaPct, limitePct: e.limitePct, atende, iz: ampacidade?.iz, ...mudar }] };
  };
  const com = (e: Entrada, emitida: Emissao) =>
    estudo({ cenarios: [{ id: 'c1', nome: 'A', entrada: e, rascunho: null }], emissoes: [emitida] });
  const grande = comInstalacao({ cabo: familia[4] });

  test('nada mudou', () => {
    expect(detalharDivergencias(com(grande, emissao(grande)))).toEqual([]);
  });

  test('Iz mudou sem mudar a situação', () => {
    const depois = { ...grande, instalacao: instalacao({ circuitos: 16 }) };
    expect(detalharDivergencias(com(depois, emissao(grande))))
      .toEqual([{ cenarioId: 'c1', resultado: true, limite: null, situacao: null }]);
  });

  test('a instalação foi retirada depois de emitida com Iz', () => {
    expect(divergencias(com({ ...grande, instalacao: undefined }, emissao(grande)))).toEqual(['c1']);
  });

  test('a situação mudou pela ampacidade', () => {
    const depois = comInstalacao();
    expect(detalharDivergencias(com(depois, emissao({ ...depois, instalacao: undefined })))).toEqual([
      { cenarioId: 'c1', resultado: false, limite: null, situacao: { emitida: true, atual: false } },
    ]);
  });

  test('a instalação passou a ser recusada pelo cálculo', () => {
    const depois = { ...grande, instalacao: instalacao({ circuitos: 0 }) };
    expect(divergencias(com(depois, emissao(grande)))).toEqual(['c1']);
  });

  test('emissão antiga, sem iz nem situação, não gera aviso novo', () => {
    const antiga = emissao(comInstalacao(), { iz: undefined, atende: undefined });
    expect(divergencias(com(comInstalacao(), antiga))).toEqual([]);
  });
});

test('um estudo com instalação que o cálculo recusa é gravado e reaberto como está', async () => {
  const e = estudo({ cenarios: [{ id: 'c1', nome: 'A', rascunho: null,
    entrada: comInstalacao({ instalacao: instalacao({ circuitos: 0 }) }) }] });
  await salvarEstudo(e);
  expect(comoQueda(await abrirEstudo(e.id)).cenarios).toEqual(e.cenarios);
});

test('abrir e listar um estudo antigo não o regrava', async () => {
  await banco.estudos.put(estudo());
  await abrirEstudo('estudo-1');
  divergencias((await listarEstudos())[0]);
  expect(await banco.estudos.toArray()).toEqual([estudo()]);
});

describe('estudo gravado por uma versão mais nova', () => {
  const guardar = (mudar: (e: Record<string, any>) => void) => {
    const e = structuredClone(estudo({ cenarios: [{ id: 'c1', nome: 'A', entrada: comInstalacao(), rascunho: null }] }));
    mudar(e);
    return banco.estudos.put(e);
  };
  test.each<[string, (e: Record<string, any>) => void]>([
    ['campo novo na entrada', (e) => { e.cenarios[0].entrada.protecao = { in: 20 }; }],
    ['campo novo no estudo', (e) => { e.quadros = []; }],
    ['opção nova', (e) => { e.cenarios[0].entrada.instalacao.metodo = '99'; }],
  ])('%s: não abre nem é regravado', async (_, mudar) => {
    await guardar(mudar);
    const antes = await banco.estudos.get('estudo-1');
    await expect(abrirEstudo('estudo-1')).rejects.toThrow(/versão mais nova do app/);
    await expect(salvarEstudo(estudo())).rejects.toThrow(EstudoMaisNovo);
    expect(await banco.estudos.get('estudo-1')).toEqual(antes);
  });
  test('o que este app grava, com ou sem instalação, abre e é regravado', async () => {
    for (const e of [estudo(), estudo({ cenarios: [{ id: 'c', nome: '', entrada: comInstalacao(), rascunho: null }] })]) {
      await salvarEstudo(e);
      await expect(salvarEstudo((await abrirEstudo(e.id))!)).resolves.toBeTruthy();
    }
  });
});

test('um registro com as datas danificadas não cala o lembrete nem fica à frente dos bons', async () => {
  const ruim = { ...estudo({ id: 'ruim' }), criadoEm: 'x', alteradoEm: 'x' };
  await banco.estudos.bulkPut([ruim, estudo({ id: 'bom', criadoEm: '2020-01-01T00:00:00.000Z' })]);
  expect(await backupPendente(new Date('2026-01-01T00:00:00.000Z'))).toBe(true);
  expect((await listarEstudos()).map((e) => e.id)).toEqual(['bom', 'ruim']);
});
