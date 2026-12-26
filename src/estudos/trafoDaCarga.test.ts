// Projeto com transformador dentro de circuitos: gravação, troca de arquivos e o que a revisão emitida guarda e compara.
import type { TrafoDaCarga, Trecho } from '../modulos/quadros/projeto';
import { calcularComRascunhos } from '../modulos/quadros/rascunhos';
import { resumoDosResultados } from '../modulos/quadros/relatorio';
import { situacaoDoCircuito } from '../modulos/quadros/resumo';
import { textoDoBackup } from '../testes/backup';
import { carga, circuito, estudoQuadros, monofasico, projeto, projetoComTrafo, trafoDaCarga } from '../testes/quadros';
import { exportarEstudo, importar, lerArquivo } from './arquivo';
import { banco } from './banco';
import { diferencas } from './diferencas';
import { comEmissao } from './emissao';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from './emissaoQuadros';
import { abrirEstudo, canonico, marcaDe, salvarEstudo, semSobras } from './estudos';
import { versaoMinima } from './modulos';
import type { EstudoQuadros } from './tipos';

beforeEach(() => Promise.all(banco.tables.map((t) => t.clear())));

type Solto = any;
// c1: trifásico, 10 kW depois de 15 kVA; c2: monofásico, entre duas fases; c3: sem transformador.
const semEmissao = (mudar: (e: EstudoQuadros) => void = () => {}): EstudoQuadros => {
  const e = estudoQuadros({
    rascunhos: {}, emissoes: [],
    projeto: projeto({
      tensaoLinha: 380, tensaoFase: 220,
      circuitos: [
        circuito('c1', 'QDG', 'ABC', [carga({ id: 'k1', potencia: 10000, fp: 0.92 })], { numero: '1', nome: 'Torno', comNeutro: false, transformador: trafoDaCarga() }),
        circuito('c2', 'QDG', 'AB', [carga({ id: 'k2', potencia: 2000 })], { numero: '2', nome: 'Forno', transformador: monofasico({ nome: 'TR2' }) }),
        circuito('c3', 'QDG', 'A', [carga({ id: 'k3' })], { numero: '3', nome: 'Tomadas' }),
      ],
    }),
  });
  mudar(e);
  return e;
};
const trafo = (e: EstudoQuadros, i = 0): TrafoDaCarga => e.projeto.circuitos[i].transformador!;
const tirar = (e: EstudoQuadros) => e.projeto.circuitos.forEach((c) => { delete c.transformador; });
const emitir = (e: EstudoQuadros, comUnifilar = false) => comEmissao(e, novaEmissaoQuadros(e, 'x', new Date(2026, 0, 5), comUnifilar));
const doAlvo = (e: EstudoQuadros, alvoId: string | null) => detalharDivergenciasQuadros(e).find((d) => d.alvoId === alvoId);
const passouAAtender = (e: EstudoQuadros) => detalharDivergenciasQuadros(e).filter((d) => d.situacao?.atual).map((d) => d.alvoId);
const deixouDeAtender = (e: EstudoQuadros) => detalharDivergenciasQuadros(e).filter((d) => d.situacao?.atual === false).map((d) => d.alvoId);
const ler = (texto: string) => {
  const lido = lerArquivo(texto);
  if (!lido.ok) throw new Error(lido.mensagem);
  return lido.conteudo;
};
const arquivo = (estudo: unknown, versao = 8) => JSON.stringify({ formato: 'ferramentas-eng', versao, tipo: 'estudo', estudo });

test('os exemplos atendem: as mudanças dos testes partem daí', () => {
  expect(calcularComRascunhos(semEmissao().projeto, {})).toMatchObject({ atende: true, pendencias: [] });
});

describe('versão do arquivo', () => {
  test('8 só com transformador em circuito; sem ele, a de antes', () => {
    expect(versaoMinima(semEmissao())).toBe(8);
    const sem = semEmissao(tirar);
    expect(versaoMinima(sem)).toBe(3);
    expect(versaoMinima(emitir(sem))).toBe(3);
    expect(versaoMinima(emitir(estudoQuadros({ projeto: projetoComTrafo(), rascunhos: {}, emissoes: [] })))).toBe(7);
  });

  test('retirado depois de emitido: a emissão ainda o leva', () => {
    const e = emitir(semEmissao());
    tirar(e);
    expect(versaoMinima(e)).toBe(8);
    e.emissoes = [];
    expect(versaoMinima(e)).toBe(3);
  });

  test('a emissão sem ele não ganha campo nenhum', () => {
    expect(Object.keys(emitir(semEmissao(tirar)).emissoes[0])).toEqual(['revisao', 'data', 'descricao', 'versaoApp', 'atende', 'demandaKva', 'resultados']);
  });
});

// Os campos que o leitor da 0.5.0 publicada aceita: um a mais, e ela não abre, não grava nem copia o estudo guardado.
test('o que é novo se grava em campo que a 0.5.0 não conhece, no projeto e na emissão', () => {
  const DO_CIRCUITO = ['id', 'quadroId', 'numero', 'nome', 'uso', 'fases', 'comNeutro', 'cargas', 'trecho', 'observacao'];
  const DA_EMISSAO = ['revisao', 'data', 'descricao', 'versaoApp', 'atende', 'demandaKva', 'unifilar', 'resultados', 'trafos', 'recomecarNoTransformador'];
  const e = emitir(semEmissao(), true);
  expect(e.projeto.circuitos.map((c) => Object.keys(c).filter((x) => !DO_CIRCUITO.includes(x)))).toEqual([['transformador'], ['transformador'], []]);
  expect(Object.keys(e.emissoes[0]).filter((x) => !DA_EMISSAO.includes(x))).toEqual(['trafosDosCircuitos']);
});

describe('ida e volta', () => {
  test.each<[string, (e: EstudoQuadros) => void]>([
    ['completo', () => {}],
    ['autotransformadores', (e) => {
      Object.assign(trafo(e), { tipo: 'auto', ligacao: 'estrela-estrela' });
      trafo(e, 1).tipo = 'auto';
    }],
    ['neutro depois do transformador', (e) => { trafo(e).comNeutro = true; }],
    ['recém-marcado, com a placa vazia', (e) => {
      Object.assign(trafo(e), { nome: '', tensaoLinha: null, tensaoFase: null, potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null });
      Object.assign(trafo(e).secundario, { comprimento: null, circuitosInformados: null });
    }],
    ['valores que o cálculo recusa', (e) => { Object.assign(trafo(e), { potencia: -1, impedancia: 0, tensaoFase: 500 }); e.projeto.circuitos[1].fases = ['A', 'B', 'C']; }],
    ['com rascunhos dos dois alvos', (e) => {
      e.rascunhos = { 'c1:trafo': { potencia: '7,', tensaoLinha: '' }, 'c1:secundario': { comprimento: '1,', temperatura: 'x', condutoresPorFase: '' } };
    }],
    ['só com cargas de reserva', (e) => { e.projeto.circuitos[0].cargas[0].reserva = true; }],
    ['abaixo de um quadro com transformador', (e) => {
      const c = e.projeto.circuitos[0];
      e.projeto = projetoComTrafo();
      e.projeto.circuitos.push({ ...c, id: 'c9', quadroId: 'QD2', cargas: [carga({ id: 'k9' })] });
    }],
  ])('%s: banco, arquivo e backup devolvem tudo igual, e nada diverge', async (_, mudar) => {
    const e = emitir(semEmissao(mudar), true);
    const antes = canonico([e.projeto, e.rascunhos, e.emissoes]);
    await salvarEstudo(e);
    const salvo = (await abrirEstudo(e.id)) as EstudoQuadros;
    for (const texto of [exportarEstudo(salvo), await textoDoBackup()]) {
      expect(JSON.parse(texto).versao).toBe(8);
      await banco.estudos.clear();
      await importar(ler(texto), 'substituir');
      const volta = (await abrirEstudo(e.id)) as EstudoQuadros;
      expect(volta).toStrictEqual(salvo);
      expect(canonico([volta.projeto, volta.rascunhos, volta.emissoes])).toBe(antes);
      expect(detalharDivergenciasQuadros(volta)).toEqual([]);
    }
  });

  test('o backup sobe para a 8 por causa de um só estudo, e não muda os outros', async () => {
    const outro = { ...semEmissao(tirar), id: 'outro' };
    await salvarEstudo(outro);
    expect(JSON.parse(await textoDoBackup()).versao).toBe(3);
    await salvarEstudo(semEmissao());
    const copia = JSON.parse(await textoDoBackup());
    expect(copia.versao).toBe(8);
    expect(copia.estudos).toEqual(await banco.estudos.toArray());
  });

  test('importar por cima mantém a revisão emitida aqui com ele', async () => {
    const e = emitir(semEmissao());
    await salvarEstudo(e);
    await importar(ler(exportarEstudo(semEmissao(tirar))), 'substituir');
    const junto = (await abrirEstudo(e.id)) as EstudoQuadros;
    expect(junto.emissoes).toStrictEqual(e.emissoes);
    expect(JSON.parse(exportarEstudo(junto)).versao).toBe(8);
  });
});

test('texto por terminar do transformador que o circuito já não tem não é gravado nem entregue', async () => {
  const e = semEmissao((x) => {
    delete x.projeto.circuitos[0].transformador;
    x.rascunhos = { 'c1:trafo': { potencia: '7,' }, 'c1:secundario': { comprimento: '1,' }, c1: { comprimento: '2,' }, 'c2:trafo': { potencia: '3,' } };
  });
  const LIMPO = { c1: { comprimento: '2,' }, 'c2:trafo': { potencia: '3,' } };
  expect((await salvarEstudo(e)).rascunhos).toEqual(LIMPO);
  await expect(salvarEstudo(e, [marcaDe(semSobras(e))])).resolves.toBeTruthy();
  expect(JSON.parse(exportarEstudo(e)).estudo.rascunhos).toEqual(LIMPO);
});

test('identificação igual à do transformador ou do trecho 2 de um circuito: recusada, mesmo sem transformador nele', async () => {
  for (const id of ['c3:trafo', 'c1:secundario']) {
    await expect(salvarEstudo(semEmissao((e) => { e.projeto.circuitos[1].id = id; }))).rejects.toThrow('identificação repetida');
    await expect(salvarEstudo(semEmissao((e) => { e.projeto.aDistribuir = [carga({ id })]; }))).rejects.toThrow('identificação repetida');
  }
});

test('ao trocar pela versão salva, o circuito cujo transformador mudou é citado', () => {
  const minha = semEmissao((e) => { trafo(e).impedancia = 5; });
  expect(diferencas(minha, semEmissao())).toEqual(['circuitos “1 Torno”']);
});

describe('leitor estrito: recusado antes de gravar, dizendo o circuito e o campo', () => {
  const C = 'circuito 1 “Torno”';
  test.each<[string, (t: Solto, e: Solto) => void]>([
    [`${C}: transformador (`, (_, e) => { e.projeto.circuitos[0].transformador = null; }],
    [`${C}, transformador: nome (`, (t) => { delete t.nome; }],
    [`${C}, transformador: tipo (`, (t) => { t.tipo = 'seco'; }],
    [`${C}, transformador: ligação do transformador (valor inválido)`, (t) => { t.ligacao = 'delta'; }],
    [`${C}, transformador: ligação do transformador (o autotransformador trifásico só admite estrela-estrela)`, (t) => { t.tipo = 'auto'; }],
    [`${C}, transformador: tensão de linha (`, (t) => { t.tensaoLinha = '220'; }],
    [`${C}, transformador: potência (`, (t) => { t.potencia = '15'; }],
    [`${C}, transformador: impedância (`, (t) => { delete t.impedancia; }],
    [`${C}, transformador: perdas totais (`, (t) => { t.perdasTotais = true; }],
    [`${C}, transformador: neutro depois do transformador (`, (t) => { delete t.comNeutro; }],
    [`${C}: depois do transformador (`, (t) => { t.secundario = null; }],
    [`${C}, depois do transformador: comprimento (`, (t) => { t.secundario.comprimento = '5'; }],
    [`${C}, depois do transformador: curva do disjuntor (`, (t) => { t.secundario.curva = 'Z'; }],
    ['quadro 1 “QDG”, transformador: ligação do transformador (valor inválido)', (_, e) => {
      e.projeto.quadros[0].transformador = { ...monofasico(), comNeutro: undefined };
    }],
  ])('%s', async (onde, mudar) => {
    const e = semEmissao();
    await salvarEstudo(e);
    const antes = await banco.estudos.toArray();
    mudar(trafo(e), e);
    await expect(salvarEstudo(e)).rejects.toThrow(onde);
    expect(await banco.estudos.toArray()).toEqual(antes);
    expect(() => exportarEstudo(e)).toThrow('O arquivo não foi gerado.');
    expect(lerArquivo(arquivo(e))).toMatchObject({ ok: false, mensagem: expect.stringContaining(onde) });
  });

  test.each<[string, (x: Solto) => void]>([
    ['potência', (x) => { x.trafosDosCircuitos[0].potencia = '75'; }],
    ['ligação do transformador', (x) => { x.trafosDosCircuitos[0].tipo = 'auto'; }],
    ['neutro depois do transformador', (x) => { delete x.trafosDosCircuitos[0].comNeutro; }],
    ['carregamento', (x) => { delete x.trafosDosCircuitos[0].carregamentoPct; }],
    ['potência das cargas', (x) => { delete x.trafosDosCircuitos[0].cargaKva; }],
    ['tensão no primário', (x) => { x.trafosDosCircuitos[0].tensaoNoPrimario = 380; }],
    ['comprimento', (x) => { x.trafosDosCircuitos[0].secundario.comprimento = '5'; }],
    ['circuito', (x) => { x.trafosDosCircuitos.push(x.trafosDosCircuitos[0]); }],
    ['circuito', (x) => { x.trafosDosCircuitos[0].circuitoId = 'outro'; }],
    ['circuito', (x) => { x.trafosDosCircuitos[0].circuitoId = 'c3'; }],
  ])('na revisão emitida: %s', (campo, mudar) => {
    const e = structuredClone(emitir(semEmissao()));
    mudar(e.emissoes[0]);
    const lido = lerArquivo(arquivo(e));
    expect(lido).toMatchObject({ ok: false, mensagem: expect.stringContaining('revisão emitida 1') });
    expect(lido).toMatchObject({ mensagem: expect.stringContaining(`${campo} (`) });
    expect(JSON.stringify(lido)).not.toMatch(/[a-z][A-Z]|\[/);
  });

  test('na revisão emitida, o circuito é dito pelo nome, e não pela posição na lista', () => {
    const erro = (mudar: (x: Solto) => void) => {
      const e = structuredClone(emitir(semEmissao(), true));
      mudar(e.emissoes[0]);
      return (lerArquivo(arquivo(e)) as { mensagem: string }).mensagem;
    };
    // Emitido só com o segundo na lista, a posição enganaria.
    expect(erro((x) => { x.trafosDosCircuitos.shift(); x.trafosDosCircuitos[0].potencia = '5'; }))
      .toContain('revisão emitida 1, transformador do circuito “Forno”: potência (');
    expect(erro((x) => { x.trafosDosCircuitos[1].secundario.comprimento = '5'; }))
      .toContain('revisão emitida 1, transformador do circuito “Forno”, depois do transformador: comprimento (');
    expect(erro((x) => { x.trafosDosCircuitos[0].circuitoId = 'outro'; })).toContain('revisão emitida 1, transformador de circuito 1 “TR1”: circuito (');
    expect(erro((x) => { x.resultados = null; x.trafosDosCircuitos[0].potencia = '5'; })).toContain('revisão emitida 1: resultados (');
    for (const [campo, nome] of [['neutroDepois', 'neutro depois do transformador'], ['isolacaoDepois', 'isolação depois do transformador'], ['quedaInterna', 'queda interna no desenho']]) {
      expect(erro((x) => { x.unifilar.circuitos[0][campo] = {}; })).toContain(`circuito 1 “Torno”: ${nome} (`);
      expect(erro((x) => { x.unifilar.quadros[0][campo] = {}; })).toContain(`quadro 1 “QDG”: ${nome} (`);
    }
  });

  test('trecho 2 de circuito emitido sem o transformador: recusado, também com o circuito já excluído', () => {
    const ORFAO = 'revisão emitida 1, resultado 3 “Torno, depois do transformador”: identificação (falta o transformador do circuito)';
    const semTrafo = (mudar: (e: Solto) => void = () => {}) => {
      const e: Solto = structuredClone(emitir(semEmissao()));
      e.emissoes[0].trafosDosCircuitos.shift();
      mudar(e);
      return lerArquivo(arquivo(e));
    };
    expect(semTrafo()).toMatchObject({ ok: false, mensagem: expect.stringContaining(ORFAO) });
    expect(semTrafo((e) => { delete e.emissoes[0].trafosDosCircuitos; })).toMatchObject({ ok: false, mensagem: expect.stringContaining(ORFAO) });
    expect(semTrafo((e) => { e.projeto.circuitos.shift(); })).toMatchObject({ ok: false, mensagem: expect.stringContaining(ORFAO) });
  });

  test('o de um quadro continua lido como na 0.5.0, que não o conferia', () => {
    const e: Solto = structuredClone(emitir(estudoQuadros({ projeto: projetoComTrafo(), rascunhos: {}, emissoes: [] })));
    delete e.emissoes[0].trafos;
    expect(lerArquivo(arquivo(e, 7)).ok).toBe(true);
  });

  test('um arquivo da versão 10 pede atualização', () => {
    expect(lerArquivo(arquivo(semEmissao(), 10))).toEqual({ ok: false, mensagem: 'O arquivo foi criado por uma versão mais nova do app; atualize o app para importá-lo.' });
  });
});

describe('a revisão emitida', () => {
  test('guarda, por circuito, os dados e os resultados do transformador e do trecho 2', () => {
    const e = semEmissao();
    const { trafo: t, secundario: s } = calcularComRascunhos(e.projeto, {}).circuitos.c1;
    const [emissao] = emitir(e).emissoes;
    expect(emissao.resultados.map((x) => [x.alvoId, x.nome, x.atende])).toEqual([
      ['QDG', 'QDG', true], ['c1', 'Torno', true], ['c1:secundario', 'Torno, depois do transformador', true],
      ['c2', 'Forno', true], ['c2:secundario', 'Forno, depois do transformador', true], ['c3', 'Tomadas', true],
    ]);
    expect(emissao.resultados[2]).toMatchObject({
      secao: s!.dimensionado!.secao, in: s!.dimensionado!.in, ib: s!.ib, iz: s!.dimensionado!.iz, quedaAcumuladaPct: s!.quedaAcumuladaPct,
    });
    expect(emissao).not.toHaveProperty('trafos');
    expect(emissao.trafosDosCircuitos).toMatchObject([{
      circuitoId: 'c1', nome: 'TR1', tipo: 'isolador', ligacao: 'triangulo-estrela', comNeutro: false, tensaoLinha: 220, tensaoFase: 127, potencia: 15,
      impedancia: 4, perdasVazio: 100, perdasTotais: 450, atende: true, carregamentoPct: t!.carregamentoPct, quedaPct: t!.quedaPct,
      quedaAcumuladaPct: t!.quedaAcumuladaPct, perdas: t!.perdas, tensaoNoPrimario: { linha: 380, fase: 220 },
      secundario: { comprimento: 1, curva: 'C', secaoFixada: null, metodo: '7' },
    }, { circuitoId: 'c2', ligacao: 'monofasico', tensaoFase: null, atende: true, tensaoNoPrimario: { linha: 380, fase: 380 } }]);
    expect(emissao.trafosDosCircuitos![0].cargaKva).toBeCloseTo(10 / 0.92, 9);
  });

  test('com transformador também num quadro, cada lista leva os seus', () => {
    const e = semEmissao((x) => {
      const [c] = x.projeto.circuitos;
      x.projeto = projetoComTrafo();
      x.projeto.circuitos.push(c);
    });
    const [emissao] = emitir(e).emissoes;
    expect([emissao.trafos!.map((x) => x.quadroId), emissao.trafosDosCircuitos!.map((x) => x.circuitoId)]).toEqual([['QD2'], ['c1']]);
  });

  test('campo por terminar sai em branco; terminado, diverge', async () => {
    const e = emitir(semEmissao((x) => {
      x.rascunhos = { 'c1:trafo': { potencia: '7,' }, 'c1:secundario': { comprimento: '1,', classe: '' }, k2: { potencia: 'x' }, projeto: { tensaoFase: '' } };
    }));
    expect(e.emissoes[0].trafosDosCircuitos).toMatchObject([
      { potencia: null, impedancia: 4, atende: false, tensaoNoPrimario: null, secundario: { comprimento: null, classe: 70 } }, { atende: false, cargaKva: 0 },
    ]);
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
    await expect(salvarEstudo(e)).resolves.toBeTruthy();
    e.rascunhos = {};
    expect(doAlvo(e, 'c1:trafo')!.campos).toEqual(expect.arrayContaining(['potencia', 'tensaoNoPrimario']));
    expect(doAlvo(e, 'c1:secundario')!.campos).toContain('comprimento');
    expect(doAlvo(e, 'c2:trafo')!.campos).toContain('cargaKva');
  });

  test('só com cargas de reserva não há o que afirmar', () => {
    const [emissao] = emitir(semEmissao((e) => { e.projeto.circuitos[0].cargas[0].reserva = true; })).emissoes;
    expect(emissao.trafosDosCircuitos![0]).toMatchObject({ atende: false, carregamentoPct: 0, cargaKva: 0 });
    expect(emissao.resultados.filter((x) => x.alvoId.startsWith('c1')).map((x) => x.atende)).toEqual([false, false]);
  });

  test('pendência no trecho 2 tira o atende do circuito', () => {
    const [emissao] = emitir(semEmissao((e) => { trafo(e).secundario.comprimento = null; })).emissoes;
    expect(emissao.resultados.filter((x) => x.alvoId.startsWith('c1')).map((x) => x.atende)).toEqual([false, false]);
  });
});

describe('o que mudou desde a emissão', () => {
  const DA_PLACA: [keyof TrafoDaCarga, unknown][] = [
    ['nome', 'TR9'], ['ligacao', 'estrela-estrela'], ['tensaoLinha', 221], ['tensaoFase', 127.5], ['potencia', 30], ['impedancia', 5],
    ['perdasVazio', 90], ['perdasTotais', 500], ['comNeutro', true],
  ];
  test.each(DA_PLACA)('mudar %s acusa no transformador do circuito, e desfazer cala', (campo, valor) => {
    const e = emitir(semEmissao());
    const antes = { valor: trafo(e)[campo], resumo: resumoDosResultados(e) };
    Object.assign(trafo(e), { [campo]: valor });
    expect(doAlvo(e, 'c1:trafo')).toMatchObject({ nome: `Torno, transformador ${trafo(e).nome}`, presenca: 'mantido', campos: expect.arrayContaining([campo]) });
    expect(doAlvo(e, 'c2:trafo')?.campos ?? []).not.toContain(campo);
    expect(resumoDosResultados(e)).not.toBe(antes.resumo);
    Object.assign(trafo(e), { [campo]: antes.valor });
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
    expect(resumoDosResultados(e)).toBe(antes.resumo);
  });

  test('isolador trocado por autotransformador', () => {
    const e = emitir(semEmissao((x) => { trafo(x).ligacao = 'estrela-estrela'; }));
    trafo(e).tipo = 'auto';
    expect(doAlvo(e, 'c1:trafo')!.campos).toEqual(['tipo']);
  });

  test.each<[string, (t: Trecho) => void, string]>([
    ['a seção', (t) => { t.secao = 35; }, 'secao'], ['o disjuntor', (t) => { t.disjuntor = 50; }, 'in'], ['o comprimento', (t) => { t.comprimento = 9; }, 'comprimento'],
    ['o método', (t) => { t.instalacao.metodo = '8'; }, 'metodo'],
  ])('mudar %s do trecho 2 acusa nele', (_, mudar, campo) => {
    const e = emitir(semEmissao());
    mudar(trafo(e).secundario);
    expect(doAlvo(e, 'c1:secundario')).toMatchObject({ nome: 'Torno, depois do transformador', campos: expect.arrayContaining([campo]) });
    expect(doAlvo(e, 'c1:secundario')!.campos).not.toContain('secaoFixada');
  });

  test('mudar a seção do trecho 1 acusa no circuito', () => {
    const e = emitir(semEmissao());
    e.projeto.circuitos[0].trecho.secao = 35;
    expect(doAlvo(e, 'c1')!.campos).toContain('secao');
  });

  test('mudar a carga acusa a potência dela, o carregamento e as correntes; a sobrecarga reprova o circuito inteiro', () => {
    const e = emitir(semEmissao());
    e.projeto.circuitos[0].cargas[0].potencia = 11000;
    expect(doAlvo(e, 'c1:trafo')!.campos).toEqual(expect.arrayContaining(['cargaKva', 'carregamentoPct', 'quedaPct', 'perdas']));
    for (const alvo of ['c1', 'c1:secundario']) expect(doAlvo(e, alvo)!.campos).toContain('ib');
    expect(deixouDeAtender(e)).toEqual([]);
    e.projeto.circuitos[0].cargas[0].potencia = 15000;
    expect(deixouDeAtender(e)).toEqual([null, 'c1', 'c1:secundario', 'c1:trafo']);
  });

  test('o FP da carga, com os mesmos kVA, acusa pela queda', () => {
    const e = emitir(semEmissao((x) => { Object.assign(x.projeto.circuitos[0].cargas[0], { unidade: 'VA' }); }));
    e.projeto.circuitos[0].cargas[0].fp = 0.8;
    expect(doAlvo(e, 'c1:trafo')!.campos).toEqual(expect.arrayContaining(['quedaPct']));
    expect(doAlvo(e, 'c1:trafo')!.campos).not.toContain('cargaKva');
  });

  test('transformador incluído ou retirado: dito dele e do trecho 2, pelo nome', () => {
    const e = emitir(semEmissao());
    const guardado = trafo(e);
    delete e.projeto.circuitos[0].transformador;
    expect(detalharDivergenciasQuadros(e).filter((d) => d.presenca !== 'mantido').map((d) => [d.presenca, d.nome]).sort()).toEqual([
      ['excluido', 'Torno, depois do transformador'], ['excluido', 'Torno, transformador TR1'],
    ]);
    const sem = emitir({ ...e, emissoes: [] });
    sem.projeto.circuitos[0].transformador = guardado;
    expect(detalharDivergenciasQuadros(sem).filter((d) => d.presenca !== 'mantido').map((d) => [d.presenca, d.alvoId]).sort()).toEqual([
      ['novo', 'c1:secundario'], ['novo', 'c1:trafo'],
    ]);
  });

  test('o desenho guarda o neutro, a isolação e a queda interna do circuito, e diz quando mudam', () => {
    const e = emitir(semEmissao((x) => { trafo(x).comNeutro = true; }), true);
    const [c1, c2, c3] = e.emissoes[0].unifilar!.circuitos!;
    expect([c1.neutroDepois, c1.isolacaoDepois]).toEqual([expect.any(Number), 'PVC']);
    expect(c1.neutroDepois).toBeGreaterThan(0);
    expect(c2.neutroDepois).toBeNull();
    expect(c3).not.toHaveProperty('neutroDepois');
    c1.isolacaoDepois = 'EPR';
    expect(doAlvo(e, 'c1')!.campos).toEqual(['isolacaoDepois']);
  });
});

// A queda reprova o circuito inteiro: nada dele atende, nem passa a atender, enquanto ela reprova.
describe('queda que reprova', () => {
  const longo = (e: EstudoQuadros) => Object.assign(e.projeto.circuitos[0].trecho, { comprimento: 900, secao: 10 });
  const DO_C1 = ['c1', 'c1:secundario', 'c1:trafo'];

  test('nem o circuito, nem o transformador, nem o trecho 2 atendem', () => {
    const e = semEmissao(longo);
    const { circuitos } = calcularComRascunhos(e.projeto, {});
    // O trecho 2, sozinho, não tem pendência: a reprovação é dita no circuito.
    expect(circuitos.c1.secundario!.pendencias).toEqual([]);
    expect(situacaoDoCircuito(e.projeto, circuitos.c1)).toEqual({ classe: 'nao-atende', texto: 'NÃO ATENDE' });
    const [emissao] = emitir(e).emissoes;
    expect(emissao.resultados.filter((x) => DO_C1.includes(x.alvoId)).map((x) => x.atende)).toEqual([false, false]);
    expect(emissao.trafosDosCircuitos!.map((x) => x.atende)).toEqual([false, true]);
  });

  test('passar a reprovar acusa os três; voltar, os três passam a atender', () => {
    const e = emitir(semEmissao());
    longo(e);
    expect(deixouDeAtender(e)).toEqual([null, ...DO_C1]);
    const reprovada = emitir(e);
    Object.assign(reprovada.projeto.circuitos[0].trecho, { comprimento: 1, secao: null });
    expect(passouAAtender(reprovada)).toEqual([null, ...DO_C1]);
  });

  test('corrigida a sobrecarga, com a queda ainda reprovando, nada “Passou a atender”; e o contrário', () => {
    const e = emitir(semEmissao((x) => { longo(x); trafo(x).potencia = 9; }));
    trafo(e).potencia = 15;
    expect(doAlvo(e, 'c1:trafo')!.campos).toContain('potencia');
    expect(passouAAtender(e)).toEqual([]);
    const soQueda = emitir(semEmissao(longo));
    trafo(soQueda).potencia = 9;
    expect([passouAAtender(soQueda), deixouDeAtender(soQueda)]).toEqual([[], []]);
  });

  test('uma seção trocada que não basta muda os números, e não a situação', () => {
    const e = emitir(semEmissao(longo));
    e.projeto.circuitos[0].trecho.secao = 16;
    expect(doAlvo(e, 'c1')).toMatchObject({ campos: expect.arrayContaining(['secao', 'quedaAcumuladaPct']), situacao: null });
    expect(passouAAtender(e)).toEqual([]);
  });
});

// O transformador e o trecho 2 só passam a atender com o circuito inteiro.
describe('“Passou a atender” só com o circuito inteiro', () => {
  const c1 = (e: EstudoQuadros) => e.projeto.circuitos[0];
  const DO_C1 = ['c1', 'c1:secundario', 'c1:trafo'];
  test.each<[string, (e: EstudoQuadros) => void, (e: EstudoQuadros) => void, string]>([
    ['corrigida a sobrecarga, o disjuntor do trecho 2 ainda reprova', (e) => { trafo(e).potencia = 9; trafo(e).secundario.disjuntor = 10; }, (e) => { trafo(e).potencia = 15; }, 'c1:trafo'],
    ['corrigida a sobrecarga, o disjuntor do trecho 1 ainda reprova', (e) => { trafo(e).potencia = 9; c1(e).trecho.disjuntor = 6; }, (e) => { trafo(e).potencia = 15; }, 'c1:trafo'],
    // Impedância e perdas baixas: a queda não reprova, só a sobrecarga.
    ['corrigido o disjuntor do trecho 2, a sobrecarga permanece', (e) => { Object.assign(trafo(e), { potencia: 9, impedancia: 2, perdasVazio: 50, perdasTotais: 150 }); trafo(e).secundario.disjuntor = 10; }, (e) => { trafo(e).secundario.disjuntor = null; }, 'c1:secundario'],
    ['corrigida a sobrecarga, falta um dado do trecho 2', (e) => { trafo(e).potencia = 9; }, (e) => { trafo(e).potencia = 15; trafo(e).secundario.comprimento = null; }, 'c1:trafo'],
    ['corrigida a sobrecarga, há campo por terminar', (e) => { trafo(e).potencia = 9; }, (e) => { trafo(e).potencia = 15; e.rascunhos = { c1: { comprimento: '1,' } }; }, 'c1:trafo'],
  ])('%s', (_, antes, depois, mudado) => {
    const e = emitir(semEmissao(antes));
    expect(e.emissoes[0].resultados.filter((x) => DO_C1.includes(x.alvoId)).map((x) => x.atende)).toEqual([false, false]);
    expect(e.emissoes[0].trafosDosCircuitos!.map((x) => x.atende)).toEqual([false, true]);
    depois(e);
    expect(doAlvo(e, mudado)!.campos.length).toBeGreaterThan(0);
    expect(passouAAtender(e).filter((id) => id === null || DO_C1.includes(id))).toEqual([]);
  });

  test('corrigido tudo, o circuito e as partes dele passam a atender', () => {
    const e = emitir(semEmissao((x) => { trafo(x).potencia = 9; trafo(x).secundario.disjuntor = 10; }));
    trafo(e).potencia = 15;
    trafo(e).secundario.disjuntor = null;
    expect(passouAAtender(e).filter((id) => id === null || DO_C1.includes(id))).toEqual([null, ...DO_C1]);
  });

  test('de um que atende, o que piora é dito', () => {
    const e = emitir(semEmissao());
    trafo(e).secundario.disjuntor = 10;
    expect(deixouDeAtender(e)).toEqual(expect.arrayContaining([null, 'c1', 'c1:secundario']));
  });
});
