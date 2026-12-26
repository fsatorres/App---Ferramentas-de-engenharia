import { cabo, comInstalacao, estudo, instalacao } from '../testes/dados';
import { chaveCabo } from '../catalogo/csv';
import type { Cabo } from '../nucleo/tipos';
import { exportarBackup, exportarEstudo, importar, lerArquivo } from './arquivo';
import { banco } from './banco';
import type { EstudoQuadros } from './tipos';
import { lerPerfil, registrarBackup, salvarPerfil } from './estudos';
import type { Conteudo, Estudo, EstudoQueda, Perfil } from './tipos';
import { textoDoBackup } from '../testes/backup';
import { estudoQuadros } from '../testes/quadros';
import { ESTUDOS_ETAPA_0 } from '../testes/etapa0';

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

  const texto = await textoDoBackup();
  expect(await retrato()).toEqual(antes); // exportar não registra o backup
  expect(JSON.parse(texto)).toEqual({
    formato: 'ferramentas-eng', versao: 1, tipo: 'backup', criadoEm: expect.any(String),
    estudos: antes.estudos, cabos: antes.cabos, perfil,
  });

  await limpar();
  await importar(ler(texto), 'substituir');
  expect(await retrato()).toEqual({ ...antes, config: [
    { chave: 'perfil', valor: perfil },
    { chave: 'ultimoBackup', valor: JSON.parse(texto).criadoEm },
  ] });
});

const ultimoBackup = async () => (await banco.config.get('ultimoBackup'))?.valor;
const backupDe = (criadoEm: string) => ler(JSON.stringify({ ...JSON.parse(backup()), criadoEm }));

test.each(['substituir', 'manter-ambos'] as const)('%s: o backup importado vale como último se for mais novo e não futuro',
  async (conflito) => {
    await importar(backupDe('2026-02-01T00:00:00.000Z'), conflito);
    expect(await ultimoBackup()).toBe('2026-02-01T00:00:00.000Z'); // não havia nenhum
    await registrarBackup(new Date('2026-03-01T00:00:00.000Z'));
    await importar(backupDe('2026-02-15T00:00:00.000Z'), conflito);
    expect(await ultimoBackup()).toBe('2026-03-01T00:00:00.000Z'); // mais velho que o registrado
    await importar(backupDe('2026-04-01T00:00:00.000Z'), conflito);
    expect(await ultimoBackup()).toBe('2026-04-01T00:00:00.000Z');
    await importar(backupDe('2999-01-01T00:00:00.000Z'), conflito);
    expect(await ultimoBackup()).toBe('2026-04-01T00:00:00.000Z'); // no futuro
  });

test('um último backup no futuro (relógio errado) cede ao do arquivo', async () => {
  await registrarBackup(new Date('2999-01-01T00:00:00.000Z'));
  await importar(backupDe('2026-02-01T00:00:00.000Z'), 'manter-ambos');
  expect(await ultimoBackup()).toBe('2026-02-01T00:00:00.000Z');
});

test.each(['substituir', 'manter-ambos'] as const)('%s: com um estudo ilegível no aparelho, o backup importado não vale como último',
  async (conflito) => {
    await banco.estudos.put({ ...estudo({ id: 'ilegivel' }), campoNovo: 1 } as EstudoQueda);
    await importar(backupDe('2026-02-01T00:00:00.000Z'), conflito);
    expect(await ultimoBackup()).toBeUndefined();
    expect(await banco.estudos.count()).toBe(2);
  });

test('importar um arquivo de estudo não mexe na data do último backup', async () => {
  await importar(ler(exportarEstudo(estudo())), 'substituir');
  expect(await ultimoBackup()).toBeUndefined();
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
  expect(await banco.config.get('perfil')).toBeUndefined();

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
  const cabos = (await banco.cabos.toArray()).sort((a, b) => a.secao - b.secao);
  expect(cabos).toEqual([
    cabo({ id: 'mesmo-id', secao: 10 }),
    cabo({ id: 'id-local', secao: 16 }),
    // Só o id coincidia: é outro cabo e entra com id novo.
    cabo({ id: cabos[2].id, secao: 50 }),
    cabo({ id: 'novo', secao: 70 }),
  ]);
  expect(cabos[2].id).not.toBe('mesmo-id');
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
    expect(mensagem(alterado((a) => { a.versao = 10; a.estudo = { formatoNovo: true }; })))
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
    ['estudo.modulo', (a) => { a.estudo.modulo = 7; }],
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
    ['versão 10', () => alterado((a) => { a.versao = 10; })],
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
  const doEstudo = erro('O estudo "Alimentador QGBT" tem um valor inválido no "Cenário 2", campo entrada.fp.');
  const ruim = () => {
    const e = estudo({ id: 'ruim' });
    e.cenarios[1].entrada!.fp = NaN;
    return e;
  };

  test('estudo', () => {
    expect(() => exportarEstudo(ruim())).toThrow(doEstudo);
  });

  test('backup: o estudo ilegível fica de fora, intacto no banco, e os outros saem', async () => {
    const novo = { ...estudo({ id: 'novo', nome: 'De um app mais novo' }), campoNovo: 1 };
    const semNome = { ...estudo({ id: 'sem-nome' }), nome: null } as unknown as EstudoQueda;
    await banco.estudos.bulkPut([estudo({ id: 'bom', nome: 'Bom' }), ruim(), novo, semNome]);
    const antes = await retrato();
    const { texto, deFora } = await exportarBackup();
    expect(deFora.sort()).toEqual(['Alimentador QGBT', 'De um app mais novo', 'Estudo sem nome legível']);
    const lido = ler(texto);
    expect(lido.tipo === 'backup' && lido.estudos).toEqual([estudo({ id: 'bom', nome: 'Bom' })]);
    expect(await retrato()).toEqual(antes);
  });

  test('backup: nomeia o cabo afetado', async () => {
    await banco.cabos.put(cabo({ r: NaN }));
    await expect(textoDoBackup()).rejects.toThrow(erro('O cabo "Cabo A" tem um valor inválido no campo r.'));
  });

  test('backup: aponta o perfil', async () => {
    await banco.config.put({ chave: 'perfil', valor: { ...perfil, logotipo: 'x' } });
    await expect(textoDoBackup()).rejects.toThrow(erro('O perfil tem um valor inválido no campo logotipo.'));
  });
});

test('manter-ambos: um perfil local todo vazio vale como ausente', async () => {
  await salvarPerfil({ responsavel: '', registro: '', logotipo: null });
  await importar(ler(backup()), 'manter-ambos');
  expect(await lerPerfil()).toEqual(perfil);
});

describe('Substituir mantém as revisões emitidas neste aparelho', () => {
  const emissao = (revisao: string, data: string, descricao: string) => ({
    revisao, data, descricao, versaoApp: '0.1.0', resultados: [{ cenarioId: 'c1', quedaPct: 1 }],
  });
  const local = () => estudo({ emissoes: [emissao('R00', '2026-01-10', 'local 00'), emissao('01', '2026-01-12', 'local 01')] });
  const doArquivo = (emissoes: EstudoQueda['emissoes']) => estudo({ nome: 'Do arquivo', emissoes });
  const descricoes = async () => (await banco.estudos.get('estudo-1'))!.emissoes.map((e) => e.descricao);
  const fontes = [
    ['estudo', (e: EstudoQueda) => ler(exportarEstudo(e))],
    ['backup', (e: EstudoQueda) => ler(backup({ estudos: [e] }))],
  ] as const;

  test.each(fontes)('%s sem emissões: as locais ficam, e o resto é o do arquivo', async (_, como) => {
    await banco.estudos.put(local());
    await importar(como(doArquivo([])), 'substituir');
    expect(await banco.estudos.toArray()).toEqual([doArquivo(local().emissoes)]);
  });

  test.each(fontes)('%s: na mesma revisão vale a local; a ordem é a de emissão', async (_, como) => {
    await banco.estudos.put(local());
    await importar(como(doArquivo([
      emissao('00', '2026-01-09', 'arquivo 00'), // mesma revisão que "R00"
      emissao('02', '2026-01-11', 'arquivo 02'),
      emissao('03', '2026-01-20', 'arquivo 03'),
    ])), 'substituir');
    expect(await descricoes()).toEqual(['local 00', 'arquivo 02', 'local 01', 'arquivo 03']);
  });

  test('no mesmo dia, a revisão menor vem antes: a última é a que dirige os avisos', async () => {
    await banco.estudos.put(estudo({ emissoes: [emissao('10', '2026-01-10', 'local 10')] }));
    await importar(ler(exportarEstudo(doArquivo([emissao('9', '2026-01-10', 'arquivo 9')]))), 'substituir');
    expect(await descricoes()).toEqual(['arquivo 9', 'local 10']);
  });
});

describe('Manter ambos não duplica o que é idêntico', () => {
  test('pula os idênticos, copia os diferentes e diz quantos pulou', async () => {
    await banco.estudos.bulkPut([estudo(), estudo({ id: 'b' })]);
    const saida = await importar(ler(backup({
      estudos: [estudo(), estudo({ id: 'b', nome: 'Outro' }), estudo({ id: 'novo' })],
    })), 'manter-ambos');
    expect(saida).toEqual({ ignorados: 1 });
    const nomes = (await banco.estudos.toArray()).map((e) => e.nome).sort();
    expect(nomes).toEqual(['Alimentador QGBT', 'Alimentador QGBT', 'Alimentador QGBT', 'Outro (cópia)']);
  });

  test('a ordem das chaves gravadas não faz diferença', async () => {
    const invertido = Object.fromEntries(Object.entries(estudo()).reverse()) as EstudoQueda;
    await banco.estudos.put(invertido);
    expect(await importar(ler(exportarEstudo(estudo())), 'manter-ambos')).toEqual({ ignorados: 1 });
    expect(await banco.estudos.count()).toBe(1);
  });
});

describe('o backup leva o último limite e a referência', () => {
  const limite = { limitePct: '3,5', limiteReferencia: 'EXEMPLO FICTÍCIO, item 2' };
  const comLimite = () => ler(JSON.stringify({ ...JSON.parse(backup()), ultimoLimite: limite }));
  const gravado = async () => (await banco.config.get('ultimoLimite'))?.valor;
  const outro = { limitePct: '7', limiteReferencia: 'EXEMPLO FICTÍCIO, outro' };

  test('vai no backup exportado', async () => {
    await banco.config.put({ chave: 'ultimoLimite', valor: limite });
    expect(JSON.parse(await textoDoBackup()).ultimoLimite).toEqual(limite);
  });

  test('sem limite gravado, o campo não vai', async () => {
    expect(JSON.parse(await textoDoBackup())).not.toHaveProperty('ultimoLimite');
  });

  test.each(['substituir', 'manter-ambos'] as const)('%s: aparelho sem limite recebe o do arquivo', async (conflito) => {
    await importar(comLimite(), conflito);
    expect(await gravado()).toEqual(limite);
  });

  test('com limite local, só Substituir troca', async () => {
    await banco.config.put({ chave: 'ultimoLimite', valor: outro });
    await importar(comLimite(), 'manter-ambos');
    expect(await gravado()).toEqual(outro);
    await importar(comLimite(), 'substituir');
    expect(await gravado()).toEqual(limite);
  });

  test('backup antigo, sem o campo, não apaga o local', async () => {
    await banco.config.put({ chave: 'ultimoLimite', valor: outro });
    await importar(ler(backup()), 'substituir');
    expect(await gravado()).toEqual(outro);
  });

  test('um valor que não é texto é recusado', () => {
    expect(mensagem(JSON.stringify({ ...JSON.parse(backup()), ultimoLimite: { limitePct: 3, limiteReferencia: '' } })))
      .toBe('O arquivo está danificado: valor inválido em "ultimoLimite.limitePct".');
  });
});

describe('módulo que este app não conhece', () => {
  const nova = 'O arquivo foi criado por uma versão mais nova do app; atualize o app para importá-lo.';
  test('arquivo de estudo', () => {
    const arquivo = JSON.parse(exportarEstudo(estudo()));
    arquivo.estudo = { id: 'x', modulo: 'curto-circuito', outroFormato: true };
    expect(mensagem(JSON.stringify(arquivo))).toBe(nova);
  });
  test('backup', () => {
    const arquivo = JSON.parse(backup());
    arquivo.estudos.push({ ...estudo({ id: 'y' }), modulo: 'curto-circuito' });
    expect(mensagem(JSON.stringify(arquivo))).toBe(nova);
  });
});

describe('limite e situação na emissão', () => {
  const comVeredito = () => estudo({ emissoes: [{
    ...estudo().emissoes[0], resultados: [{ cenarioId: 'c1', quedaPct: 1.5, limitePct: 4, atende: true }],
  }] });

  test('vão e voltam pelo arquivo', async () => {
    await importar(ler(exportarEstudo(comVeredito())), 'substituir');
    expect(await banco.estudos.toArray()).toEqual([comVeredito()]);
  });

  test('arquivo antigo, sem eles, é importado sem ganhar campos', () => {
    const lido = ler(exportarEstudo(estudo()));
    expect(lido.tipo === 'estudo' && lido.estudo.emissoes[0].resultados[0])
      .toStrictEqual({ cenarioId: 'c1', quedaPct: 1.5 });
  });

  test.each([['limitePct', '4'], ['atende', 'sim']])('%s inválido é recusado', (campo, valor) => {
    const arquivo = JSON.parse(exportarEstudo(comVeredito()));
    arquivo.estudo.emissoes[0].resultados[0][campo] = valor;
    expect(mensagem(JSON.stringify(arquivo)))
      .toBe(`O arquivo está danificado: valor inválido em "estudo.emissoes[0].resultados[0].${campo}".`);
  });
});

describe('manter ambos: cabo com o mesmo id e outra chave', () => {
  const fabrica = cabo({ id: 'fabrica:x' });
  const editado = cabo({ id: 'fabrica:x', secao: 999, r: 0.01 });
  const chaves = async () => (await banco.cabos.toArray()).map(chaveCabo);
  async function backupCom(c: Cabo) {
    await banco.cabos.put(c);
    const texto = await textoDoBackup();
    await limpar();
    return texto;
  }
  async function importarSobre(local: Cabo, texto: string) {
    await banco.cabos.put(local);
    const lido = lerArquivo(texto);
    if (!lido.ok) throw new Error(lido.mensagem);
    await importar(lido.conteudo, 'manter-ambos');
    const depois = await banco.cabos.toArray();
    expect(depois).toHaveLength(2);
    expect(new Set(await chaves()).size).toBe(2);
    expect(await banco.cabos.get(local.id)).toEqual(local);
    return depois.find((c) => c.id !== local.id)!;
  }

  test('o cabo de fábrica editado em outro aparelho entra ao lado do original', async () => {
    const texto = await backupCom(editado);
    expect(await importarSobre(fabrica, texto)).toEqual({ ...editado, id: expect.not.stringMatching('fabrica:x') });
  });

  test('um backup antigo sobre o cabo editado deixa os dois', async () => {
    const texto = await backupCom(fabrica);
    expect(await importarSobre(editado, texto)).toEqual({ ...fabrica, id: expect.not.stringMatching('fabrica:x') });
  });
});

describe('versão 2: instalação e descrições dos métodos', () => {
  const comAmpacidade = () => estudo({
    cenarios: [{
      id: 'c1', nome: 'A', rascunho: null,
      entrada: comInstalacao({ instalacao: instalacao({
        metodo: '63', tipoCabo: 'unipolar', agrupamento: 'diretamente-enterrados', distancia: 'nula',
        disposicao: 'plano', temperatura: 20, resistividadeSolo: 2.5,
      }) }),
    }],
    emissoes: [{ revisao: '00', data: '2026-01-10', descricao: '', versaoApp: '0.1.0',
      resultados: [{ cenarioId: 'c1', quedaPct: 1, limitePct: 4, atende: false, iz: 10.8 }] }],
  });
  const descricoesMetodos = { '7': 'Texto fictício do 7', '61A': 'Texto fictício do 61A' };
  const guardadas = async () => (await banco.config.get('descricoesMetodos'))?.valor;

  test('ida e volta do estudo com instalação, sem perder campo', async () => {
    const texto = exportarEstudo(comAmpacidade());
    expect(JSON.parse(texto)).toEqual({ formato: 'ferramentas-eng', versao: 2, tipo: 'estudo', estudo: comAmpacidade() });
    expect(ler(texto).versao).toBe(2);
    await importar(ler(texto), 'substituir');
    expect(await banco.estudos.toArray()).toEqual([comAmpacidade()]);
  });

  test('backup com um estudo com instalação é versão 2', async () => {
    await banco.estudos.bulkPut([estudo({ id: 'antigo' }), comAmpacidade()]);
    expect(JSON.parse(await textoDoBackup()).versao).toBe(2);
  });

  test('o backup leva as descrições dos métodos, é versão 2 e as devolve', async () => {
    await banco.config.put({ chave: 'descricoesMetodos', valor: descricoesMetodos });
    const texto = await textoDoBackup();
    expect(JSON.parse(texto)).toMatchObject({ versao: 2, descricoesMetodos });
    await limpar();
    await importar(ler(texto), 'manter-ambos');
    expect(await guardadas()).toEqual(descricoesMetodos);
    expect(JSON.parse(exportarEstudo(estudo())).versao).toBe(1);
  });

  test.each([
    ['substituir', { '7': 'Texto fictício do 7', '61A': 'Texto fictício do 61A' }],
    ['manter-ambos', { '1': 'Local' }],
  ] as const)('%s: as descrições seguem a regra do último limite', async (conflito, esperado) => {
    await banco.config.put({ chave: 'descricoesMetodos', valor: descricoesMetodos });
    const texto = await textoDoBackup();
    await banco.config.put({ chave: 'descricoesMetodos', valor: { '1': 'Local' } });
    await importar(ler(texto), conflito);
    expect(await guardadas()).toEqual(esperado);
  });

  test('sem descrições no arquivo, ou com a lista vazia, as locais ficam', async () => {
    await banco.config.put({ chave: 'descricoesMetodos', valor: {} });
    const texto = await textoDoBackup();
    expect(JSON.parse(texto)).not.toHaveProperty('descricoesMetodos');
    expect(JSON.parse(texto).versao).toBe(1);
    await banco.config.put({ chave: 'descricoesMetodos', valor: descricoesMetodos });
    await importar(ler(texto), 'substituir');
    expect(await guardadas()).toEqual(descricoesMetodos);
  });

  test('os arquivos sem instalação saem byte a byte como os da etapa 0', async () => {
    expect(exportarEstudo(estudo()))
      .toBe(JSON.stringify({ formato: 'ferramentas-eng', versao: 1, tipo: 'estudo', estudo: estudo() }));
    await banco.estudos.put(estudo());
    await banco.cabos.put(cabo());
    const texto = await textoDoBackup();
    expect(texto).toBe(JSON.stringify({
      formato: 'ferramentas-eng', versao: 1, tipo: 'backup', criadoEm: JSON.parse(texto).criadoEm,
      estudos: [estudo()], cabos: [cabo()], perfil: { responsavel: '', registro: '', logotipo: null },
    }));
  });

  test.each<[string, unknown]>([
    ['metodo', '999'], ['tipoCabo', 'bipolar'], ['classe', 75], ['classe', '70'], ['condutoresCarregados', 5],
    ['disposicao', 'x'], ['agrupamento', 'x'], ['circuitos', '15'], ['distancia', '2,0'], ['temperatura', null],
    ['resistividadeSolo', 'x'], ['metodo', undefined], ['circuitos', undefined],
  ])('instalação danificada: %s = %j', (campo, valor) => {
    const a = JSON.parse(exportarEstudo(comAmpacidade()));
    a.estudo.cenarios[0].entrada.instalacao[campo] = valor;
    expect(mensagem(JSON.stringify(a)))
      .toBe(`O arquivo está danificado: valor inválido em "estudo.cenarios[0].entrada.instalacao.${campo}".`);
  });

  const semInstalacaoComIz = () => ({ ...comAmpacidade(), cenarios: estudo().cenarios });

  test('instalação retirada depois de emitida: o Iz do histórico mantém a versão 2', async () => {
    expect(JSON.parse(exportarEstudo(semInstalacaoComIz())).versao).toBe(2);
    await banco.estudos.put(semInstalacaoComIz());
    expect(JSON.parse(await textoDoBackup()).versao).toBe(2);
  });

  test('substituir com um arquivo versão 1 guarda o Iz emitido aqui, e o estudo passa a sair na versão 2', async () => {
    const doArquivo = exportarEstudo(estudo({ id: 'estudo-1', emissoes: [] }));
    expect(JSON.parse(doArquivo).versao).toBe(1);
    await banco.estudos.put(semInstalacaoComIz());
    await importar(ler(doArquivo), 'substituir');
    const [depois] = await banco.estudos.toArray();
    expect(depois.emissoes[0].resultados[0].iz).toBe(10.8);
    expect(JSON.parse(exportarEstudo(depois)).versao).toBe(2);
  });

  test('descrição que não é texto é recusada', () => {
    const a = JSON.parse(backup());
    a.versao = 2;
    a.descricoesMetodos = { '7': 1 };
    expect(mensagem(JSON.stringify(a))).toContain('"descricoesMetodos.7"');
  });
});

describe('versões 3 a 5: projeto de quadros', () => {
  test('ida e volta idêntica do estudo', async () => {
    const texto = exportarEstudo(estudoQuadros());
    expect(texto).toBe(JSON.stringify({ formato: 'ferramentas-eng', versao: 5, tipo: 'estudo', estudo: estudoQuadros() }));
    await importar(ler(texto), 'substituir');
    expect(await banco.estudos.toArray()).toEqual([estudoQuadros()]);
    expect(exportarEstudo((await banco.estudos.toArray())[0])).toHaveLength(texto.length);
  });

  test('ida e volta idêntica do backup, com os dois tipos', async () => {
    await banco.estudos.bulkPut([estudo(), estudoQuadros()]);
    const antes = await banco.estudos.toArray();
    const texto = await textoDoBackup();
    expect(JSON.parse(texto).versao).toBe(5);
    await limpar();
    await importar(ler(texto), 'manter-ambos');
    expect(await banco.estudos.toArray()).toEqual(antes);
  });

  test('sem projeto de quadros no arquivo, a versão é a de antes', async () => {
    await banco.estudos.bulkPut([estudo(), estudoQuadros()]);
    expect(JSON.parse(exportarEstudo(estudo())).versao).toBe(1);
    await banco.estudos.delete('quadros-1');
    expect(JSON.parse(await textoDoBackup()).versao).toBe(1);
  });

  // Os estudos cujo relatório está em src/testes/etapa0.json.
  test.each(Object.entries(ESTUDOS_ETAPA_0))('estudo da etapa 0 %s: ida e volta idêntica, ainda na versão 1', async (_, e) => {
    const texto = exportarEstudo(e);
    expect(texto).toBe(JSON.stringify({ formato: 'ferramentas-eng', versao: 1, tipo: 'estudo', estudo: e }));
    await importar(ler(texto), 'substituir');
    expect(await banco.estudos.get(e.id)).toEqual(e);
  });

  test('projeto danificado num backup: nada é importado', () => {
    const b = JSON.parse(backup({ estudos: [estudo(), estudoQuadros()] }));
    b.estudos[1].projeto.quadros[1].paiId = 'QD2';
    expect(mensagem(JSON.stringify(b)))
      .toBe('O arquivo está danificado: estudo “Galpão de exemplo”, quadros (ligados em círculo).');
  });
});

describe('Substituir não passa por cima do que este app não lê', () => {
  const maisNovo = () => ({ ...estudo({ id: 'b', nome: 'Feito no app novo' }), campoNovo: [1] });

  test.each<[string, () => string]>([
    ['estudo', () => exportarEstudo(estudo({ id: 'b' }))],
    ['backup', () => backup({ estudos: [estudo({ nome: 'Do arquivo' }), estudo({ id: 'b' }), estudo({ id: 'c' })] })],
  ])('%s: recusa tudo, dizendo qual', async (_, arquivo) => {
    await banco.estudos.bulkPut([estudo(), maisNovo()]);
    await banco.cabos.put(cabo({ r: 5 }));
    const antes = await retrato();
    await expect(importar(ler(arquivo()), 'substituir')).rejects.toThrow('O estudo “Feito no app novo” foi gravado por uma versão mais nova');
    expect(await retrato()).toEqual(antes);
  });

  test('o danificado também, com o motivo', async () => {
    const ruim = { ...estudoQuadros(), rascunhos: null } as unknown as Estudo;
    await banco.estudos.put(ruim);
    await expect(importar(ler(exportarEstudo(estudoQuadros())), 'substituir'))
      .rejects.toThrow('ou está danificado: textos por terminar (valor inválido).');
    expect(await banco.estudos.toArray()).toEqual([ruim]);
  });

  test('Manter ambos importa ao lado, sem tocar nele', async () => {
    await banco.estudos.put(maisNovo());
    await importar(ler(exportarEstudo(estudo({ id: 'b' }))), 'manter-ambos');
    expect(await banco.estudos.get('b')).toEqual(maisNovo());
    expect(await banco.estudos.count()).toBe(2);
  });

  test('um tipo de estudo não substitui outro', async () => {
    await banco.estudos.put(estudo());
    await expect(importar(ler(exportarEstudo(estudoQuadros({ id: 'estudo-1' }))), 'substituir')).rejects.toThrow('é de outro tipo');
    expect(await banco.estudos.toArray()).toEqual([estudo()]);
  });

  test('projeto de quadros: substitui e mantém as revisões emitidas aqui', async () => {
    const local = estudoQuadros();
    await banco.estudos.put(local);
    await importar(ler(exportarEstudo(estudoQuadros({ nome: 'Do arquivo', emissoes: [] }))), 'substituir');
    expect(await banco.estudos.toArray()).toEqual([estudoQuadros({ nome: 'Do arquivo', emissoes: local.emissoes })]);
  });
});

test('backup: texto por terminar de um transformador que o quadro já não tem fica de fora, como ao gravar', async () => {
  await banco.estudos.put(estudoQuadros({ rascunhos: { 'QDG:trafo': { potencia: '7,' }, c1: { comprimento: '2,' } } }));
  const lido = ler(await textoDoBackup());
  expect(lido.tipo === 'backup' && (lido.estudos[0] as EstudoQuadros).rascunhos).toEqual({ c1: { comprimento: '2,' } });
});
