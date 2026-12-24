import { cabo, estudo } from '../testes/dados';
import type { Cabo } from '../nucleo/tipos';
import { exportarBackup, exportarEstudo, importar, lerArquivo } from './arquivo';
import { banco } from './banco';
import { lerPerfil, registrarBackup, salvarPerfil } from './estudos';
import type { Conteudo, Estudo, Perfil } from './tipos';

const limpar = () => Promise.all(banco.tables.map((t) => t.clear()));
beforeEach(limpar);

const perfil: Perfil = { responsavel: 'Ana', registro: 'CREA 1', logotipo: 'data:image/jpeg;base64,/9j/4A==' };

// Tudo o que há no banco, para comparar antes e depois.
const retrato = async () => ({
  estudos: await banco.estudos.toArray(),
  cabos: await banco.cabos.toArray(),
  config: await banco.config.toArray(),
});

function ler(texto: string): Conteudo {
  const r = lerArquivo(texto);
  if (!r.ok) throw new Error(r.mensagem);
  return r.conteudo;
}

function mensagem(texto: string): string {
  const r = lerArquivo(texto);
  return r.ok ? 'aceito' : r.mensagem;
}

const backup = (dados: { estudos?: Estudo[]; cabos?: Cabo[]; perfil?: Perfil } = {}) =>
  JSON.stringify({
    formato: 'ferramentas-eng', versao: 1, tipo: 'backup', criadoEm: '2026-02-01T00:00:00.000Z',
    estudos: [estudo()], cabos: [cabo()], perfil, ...dados,
  });

test('exportar o estudo, limpar o banco e importar devolve o estudo idêntico', async () => {
  const texto = exportarEstudo(estudo());
  expect(JSON.parse(texto)).toEqual({ formato: 'ferramentas-eng', versao: 1, tipo: 'estudo', estudo: estudo() });
  await importar(ler(texto), 'substituir');
  expect(await banco.estudos.toArray()).toEqual([estudo()]);
  expect(await banco.cabos.toArray()).toEqual([]);
  expect(await banco.config.toArray()).toEqual([]);
});

test('o backup leva estudos, cabos e perfil, e volta idêntico', async () => {
  await banco.estudos.bulkPut([estudo(), estudo({ id: 'estudo-2' })]);
  await banco.cabos.bulkPut([cabo(), cabo({ id: 'cabo-2', secao: 35, material: 'aluminio' })]);
  await salvarPerfil(perfil);
  await registrarBackup(new Date('2026-01-01T00:00:00.000Z'));
  const antes = await retrato();

  const texto = await exportarBackup();
  expect(await retrato()).toEqual(antes); // exportar não registra o backup
  expect(JSON.parse(texto)).toEqual({
    formato: 'ferramentas-eng', versao: 1, tipo: 'backup', criadoEm: expect.any(String),
    estudos: antes.estudos, cabos: antes.cabos, perfil,
  });

  await limpar();
  await importar(ler(texto), 'substituir');
  expect(await retrato()).toEqual({ ...antes, config: [{ chave: 'perfil', valor: perfil }] });
});

test('importar nunca muda a data do último backup', async () => {
  await registrarBackup(new Date('2026-01-01T00:00:00.000Z'));
  await importar(ler(backup()), 'substituir');
  await importar(ler(backup()), 'manter-ambos');
  expect((await banco.config.get('ultimoBackup'))!.valor).toBe('2026-01-01T00:00:00.000Z');
});

test('substituir: sobrescreve os coincidentes, soma os demais e não exclui nada', async () => {
  const soLocal = estudo({ id: 'local' });
  const caboLocal = cabo({ id: 'so-local', secao: 95 });
  await banco.estudos.bulkPut([estudo({ nome: 'Antigo' }), soLocal]);
  await banco.cabos.bulkPut([
    cabo({ id: 'mesmo-id', secao: 10 }),
    cabo({ id: 'id-local', secao: 16, r: 1 }),
    caboLocal,
  ]);
  await salvarPerfil({ responsavel: 'Outro', registro: '', logotipo: null });

  await importar(ler(backup({
    estudos: [estudo(), estudo({ id: 'do-arquivo' })],
    cabos: [
      cabo({ id: 'mesmo-id', secao: 50 }), // coincide pelo id
      cabo({ id: 'id-arquivo', secao: 16, r: 2, origem: ' FABRICANTE X ' }), // coincide pela chave
      cabo({ id: 'novo', secao: 70 }),
    ],
  })), 'substituir');

  expect(await banco.estudos.orderBy('id').toArray())
    .toEqual([estudo({ id: 'do-arquivo' }), estudo(), soLocal]);
  expect(await banco.cabos.orderBy('id').toArray()).toEqual([
    cabo({ id: 'id-local', secao: 16, r: 2, origem: ' FABRICANTE X ' }),
    cabo({ id: 'mesmo-id', secao: 50 }),
    cabo({ id: 'novo', secao: 70 }),
    caboLocal,
  ]);
  expect(await lerPerfil()).toEqual(perfil);
});

test('substituir: id e chave apontando cabos diferentes não duplicam a chave nem perdem cabo', async () => {
  await banco.cabos.put(cabo({ id: 'um', secao: 10 }));
  await importar(ler(backup({
    cabos: [
      cabo({ id: 'um', secao: 16 }), // mesmo id, outra chave
      cabo({ id: 'outro', secao: 10, r: 3 }), // mesma chave do local "um"
    ],
  })), 'substituir');
  const cabos = await banco.cabos.toArray();
  expect(cabos.map((c) => [c.secao, c.r]).sort()).toEqual([[10, 3], [16, 0.9]]);
  expect(cabos.find((c) => c.secao === 10)!.id).toBe('um');
});

test.each(['substituir', 'manter-ambos'] as const)(
  '%s: um cabo do arquivo que coincide com dois locais, um pelo id e outro pela chave',
  async (conflito) => {
    const porId = cabo({ id: 'um', secao: 10 });
    const porChave = cabo({ id: 'dois', secao: 16 });
    await banco.cabos.bulkPut([porId, porChave]);
    await importar(ler(backup({ cabos: [cabo({ id: 'um', secao: 16, r: 2 })] })), conflito);
    expect(await banco.cabos.orderBy('id').toArray()).toEqual([
      conflito === 'substituir' ? { ...porChave, r: 2 } : porChave,
      porId,
    ]);
  },
);

const semPerfil: Perfil = { responsavel: '', registro: '', logotipo: null };

test.each(['substituir', 'manter-ambos'] as const)('%s: perfil vazio no arquivo é ignorado', async (conflito) => {
  await importar(ler(backup({ perfil: semPerfil })), conflito);
  expect(await banco.config.toArray()).toEqual([]);

  await salvarPerfil(perfil);
  await importar(ler(backup({ perfil: semPerfil })), conflito);
  expect(await lerPerfil()).toEqual(perfil);
});

test('substituir: um perfil parcialmente preenchido substitui o local por inteiro', async () => {
  await salvarPerfil(perfil);
  const parcial = { ...semPerfil, registro: 'CREA 2' };
  await importar(ler(backup({ perfil: parcial })), 'substituir');
  expect(await lerPerfil()).toEqual(parcial);
});

test('manter-ambos: duplica o estudo coincidente e preserva cabos e perfil locais', async () => {
  const local = estudo({ nome: 'Local' });
  const perfilLocal = { responsavel: 'Outro', registro: '', logotipo: null };
  await banco.estudos.put(local);
  await banco.cabos.bulkPut([cabo({ id: 'mesmo-id', secao: 10 }), cabo({ id: 'id-local', secao: 16 })]);
  await salvarPerfil(perfilLocal);

  await importar(ler(backup({
    estudos: [estudo(), estudo({ id: 'do-arquivo' })],
    cabos: [
      cabo({ id: 'mesmo-id', secao: 50 }),
      cabo({ id: 'id-arquivo', secao: 16, r: 2 }),
      cabo({ id: 'novo', secao: 70 }),
    ],
  })), 'manter-ambos');

  const estudos = await banco.estudos.toArray();
  expect(estudos).toHaveLength(3);
  expect(estudos).toContainEqual(local);
  expect(estudos).toContainEqual(estudo({ id: 'do-arquivo' }));
  const copia = estudos.find((e) => e.nome.endsWith(' (cópia)'))!;
  expect(copia.id).not.toBe(local.id);
  expect(copia).toEqual(estudo({ id: copia.id, nome: 'Alimentador QGBT (cópia)' }));
  expect(await banco.cabos.orderBy('id').toArray()).toEqual([
    cabo({ id: 'id-local', secao: 16 }),
    cabo({ id: 'mesmo-id', secao: 10 }),
    cabo({ id: 'novo', secao: 70 }),
  ]);
  expect(await lerPerfil()).toEqual(perfilLocal);
});

test('manter-ambos sem perfil local recebe o do arquivo', async () => {
  await importar(ler(backup()), 'manter-ambos');
  expect(await lerPerfil()).toEqual(perfil);
});

test.each(['substituir', 'manter-ambos'] as const)('%s: cabos repetidos no arquivo não duplicam a chave', async (conflito) => {
  await importar(ler(backup({ cabos: [cabo({ id: 'a' }), cabo({ id: 'b', r: 2 })] })), conflito);
  expect(await banco.cabos.toArray()).toEqual([cabo({ id: 'b', r: 2 })]);
});

test.each(['substituir', 'manter-ambos'] as const)('%s: falha no meio não altera nada', async (conflito) => {
  await banco.estudos.put(estudo({ nome: 'Local' }));
  await banco.cabos.put(cabo({ secao: 10 }));
  const antes = await retrato();
  const conteudo = ler(backup({ cabos: [cabo({ id: 'novo', secao: 70 })] }));
  // Função não pode ser gravada: falha depois de estudos e cabos já terem entrado.
  if (conteudo.tipo === 'backup') conteudo.perfil = { ...perfil, logotipo: (() => '') as unknown as string };
  await expect(importar(conteudo, conflito)).rejects.toThrow();
  expect(await retrato()).toEqual(antes);
});

describe('arquivos recusados', () => {
  const texto = () => exportarEstudo(estudo());
  const alterado = (mudar: (arquivo: any) => void, base = texto()) => {
    const arquivo = JSON.parse(base);
    mudar(arquivo);
    return JSON.stringify(arquivo);
  };

  test('aceita BOM no início', () => {
    expect(mensagem(`\uFEFF${texto()}`)).toBe('aceito');
  });

  test.each([
    ['', 'vazio'], ['isto não é JSON', 'texto'], ['[1,2]', 'lista'], ['null', 'nulo'],
    ['{"formato":"outro","versao":1}', 'outro formato'],
  ])('não é um arquivo do app: %j (%s)', (t) => {
    expect(mensagem(t)).toContain('não é um arquivo deste app');
  });

  test('versão mais nova pede para atualizar o app', () => {
    expect(mensagem(alterado((a) => { a.versao = 2; a.estudo = { formatoNovo: true }; })))
      .toContain('atualize o app');
  });

  test('JSON truncado é danificado', () => {
    expect(mensagem(texto().slice(0, -20))).toContain('danificado');
  });

  test.each<[string, (a: any) => void]>([
    ['versao', (a) => { a.versao = '1'; }],
    ['tipo', (a) => { a.tipo = 'outro'; }],
    ['estudo', (a) => { delete a.estudo; }],
    ['estudo.id', (a) => { a.estudo.id = ''; }],
    ['estudo.modulo', (a) => { a.estudo.modulo = 'curto'; }],
    ['estudo.cliente', (a) => { delete a.estudo.cliente; }],
    ['estudo.criadoEm', (a) => { a.estudo.criadoEm = 'ontem'; }],
    ['estudo.cenarios', (a) => { a.estudo.cenarios = []; }],
    ['estudo.cenarios', (a) => { a.estudo.cenarios = [1, 2, 3, 4, 5].map((n) => ({ ...a.estudo.cenarios[0], id: `${n}` })); }],
    ['estudo.cenarios[1].id', (a) => { a.estudo.cenarios[1].id = 'c1'; }],
    ['estudo.cenarios[0].entrada', (a) => { delete a.estudo.cenarios[0].entrada; }],
    ['estudo.cenarios[0].entrada.tensao', (a) => { a.estudo.cenarios[0].entrada.tensao = '380'; }],
    ['estudo.cenarios[0].entrada.fp', (a) => { a.estudo.cenarios[0].entrada.fp = null; }],
    ['estudo.cenarios[0].entrada.sistema', (a) => { a.estudo.cenarios[0].entrada.sistema = 'hexa'; }],
    ['estudo.cenarios[0].entrada.natureza', (a) => { a.estudo.cenarios[0].entrada.natureza = 'x'; }],
    ['estudo.cenarios[0].entrada.carga.tipo', (a) => { a.estudo.cenarios[0].entrada.carga.tipo = 'x'; }],
    ['estudo.cenarios[1].entrada.carga.rendimento', (a) => { delete a.estudo.cenarios[1].entrada.carga.rendimento; }],
    ['estudo.cenarios[0].entrada.cabo.material', (a) => { a.estudo.cenarios[0].entrada.cabo.material = 'ouro'; }],
    ['estudo.cenarios[2].rascunho.tensao', (a) => { a.estudo.cenarios[2].rascunho.tensao = 38; }],
    ['estudo.textos.conclusao', (a) => { a.estudo.textos.conclusao = null; }],
    ['estudo.emissoes[0].resultados[0].quedaPct', (a) => { a.estudo.emissoes[0].resultados[0].quedaPct = '1'; }],
  ])('conteúdo danificado em %s', (caminho, mudar) => {
    expect(mensagem(alterado(mudar))).toBe(`O arquivo está danificado: valor inválido em "${caminho}".`);
  });

  test('número que estoura para infinito é recusado', () => {
    expect(mensagem(texto().replace('"tensao":380', '"tensao":1e999'))).toContain('entrada.tensao');
  });

  test.each<[string, (a: any) => void]>([
    ['criadoEm', (a) => { a.criadoEm = 0; }],
    ['estudos[1].id', (a) => { a.estudos.push(a.estudos[0]); }],
    ['cabos[1].id', (a) => { a.cabos.push(a.cabos[0]); }],
    ['cabos[0].r', (a) => { a.cabos[0].r = '0,9'; }],
    ['perfil', (a) => { a.perfil = null; }],
    ['perfil.logotipo', (a) => { a.perfil.logotipo = 'data:image/svg+xml;base64,AAAA'; }],
    ['perfil.logotipo', (a) => { a.perfil.logotipo = 'https://exemplo.invalid/logo.png'; }],
    ['perfil.logotipo', (a) => { a.perfil.logotipo = 'data:image/png;base64,<script>'; }],
  ])('backup danificado em %s', (caminho, mudar) => {
    expect(mensagem(alterado(mudar, backup()))).toContain(`em "${caminho}"`);
  });

  test.each(['1', 'cenario 5', '2026-02-31', '2026-02-31T00:00:00.000Z', '2026-01-10', '2026-01-10T12:00:00Z'])(
    'data que o app não escreve: %j',
    (valor) => {
      for (const campo of ['criadoEm', 'alteradoEm']) {
        expect(mensagem(alterado((a) => { a.estudo[campo] = valor; }))).toContain(`"estudo.${campo}"`);
      }
      expect(mensagem(alterado((a) => { a.criadoEm = valor; }, backup()))).toContain('"criadoEm"');
    },
  );

  test.each<[string, () => string]>([
    ['versão 2', () => alterado((a) => { a.versao = 2; })],
    ['JSON truncado', () => texto().slice(0, -20)],
    ['tensão em texto', () => alterado((a) => { a.estudo.cenarios[0].entrada.tensao = '380'; })],
  ])('%s: recusado e o banco fica igual', async (_, arquivo) => {
    await banco.estudos.put(estudo({ nome: 'Local' }));
    await banco.cabos.put(cabo());
    await salvarPerfil(perfil);
    const antes = await retrato();
    const lido = lerArquivo(arquivo());
    if (lido.ok) await importar(lido.conteudo, 'substituir');
    expect(lido.ok).toBe(false);
    expect(await retrato()).toEqual(antes);
  });

  test('campos desconhecidos são descartados', () => {
    const t = alterado((a) => {
      a.extra = 1;
      a.estudo.extra = 1;
      a.estudo.cenarios[0].entrada.cabo.extra = 1;
    });
    expect(ler(t)).toEqual(JSON.parse(texto()));
  });

  test('entrada bem formada mas fisicamente inválida é importável', () => {
    expect(mensagem(alterado((a) => { a.estudo.cenarios[0].entrada.tensao = -5; }))).toBe('aceito');
  });
});

describe('não gera arquivo que não possa ser lido de volta, e diz onde está o problema', () => {
  const erro = (onde: string) => new Error(`O arquivo não foi gerado. ${onde}`);
  const doEstudo = erro('O estudo "Alimentador QGBT" tem um valor inválido no cenário "Cenário 2", campo entrada.fp.');
  const ruim = () => {
    const e = estudo({ id: 'ruim' });
    e.cenarios[1].entrada!.fp = NaN;
    return e;
  };

  test('estudo', () => {
    expect(() => exportarEstudo(ruim())).toThrow(doEstudo);
  });

  test('backup: nomeia o estudo afetado', async () => {
    await banco.estudos.bulkPut([estudo({ id: 'bom', nome: 'Bom' }), ruim()]);
    await expect(exportarBackup()).rejects.toThrow(doEstudo);
  });

  test('backup: nomeia o cabo afetado', async () => {
    await banco.cabos.put(cabo({ r: NaN }));
    await expect(exportarBackup()).rejects.toThrow(erro('O cabo "Cabo A" tem um valor inválido no campo r.'));
  });

  test('backup: aponta o perfil', async () => {
    await banco.config.put({ chave: 'perfil', valor: { ...perfil, logotipo: 'x' } });
    await expect(exportarBackup()).rejects.toThrow(erro('O perfil tem um valor inválido no campo logotipo.'));
  });
});

test('manter-ambos: um perfil local todo vazio vale como ausente', async () => {
  await salvarPerfil({ responsavel: '', registro: '', logotipo: null });
  await importar(ler(backup()), 'manter-ambos');
  expect(await lerPerfil()).toEqual(perfil);
});
