// Projeto com transformador entre quadros: gravação, troca de arquivos e o que a revisão emitida guarda e compara.
import { calcularComRascunhos } from '../modulos/quadros/rascunhos';
import { resumoDosResultados } from '../modulos/quadros/relatorio';
import type { Transformador, Trecho } from '../modulos/quadros/projeto';
import { textoDoBackup } from '../testes/backup';
import { carga, circuito, estudoQuadros, projetoComTrafo, quadro, transformador } from '../testes/quadros';
import { exportarEstudo, importar, lerArquivo } from './arquivo';
import { banco } from './banco';
import { comEmissao } from './emissao';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from './emissaoQuadros';
import { abrirEstudo, marcaDe, salvarEstudo, semSobras } from './estudos';
import { versaoMinima } from './modulos';
import type { EstudoQuadros } from './tipos';

beforeEach(() => Promise.all(banco.tables.map((t) => t.clear())));

type Solto = any;
const semEmissao = (mudar: (e: EstudoQuadros) => void = () => {}): EstudoQuadros => {
  const e = estudoQuadros({ projeto: projetoComTrafo(), rascunhos: {}, emissoes: [] });
  mudar(e);
  return e;
};
const trafo = (e: EstudoQuadros): Transformador => e.projeto.quadros[1].transformador!;
const emitir = (e: EstudoQuadros, comUnifilar = false) => comEmissao(e, novaEmissaoQuadros(e, 'x', new Date(2026, 0, 5), comUnifilar));
const doAlvo = (e: EstudoQuadros, alvoId: string | null) => detalharDivergenciasQuadros(e).find((d) => d.alvoId === alvoId);
const ler = (texto: string) => {
  const lido = lerArquivo(texto);
  if (!lido.ok) throw new Error(lido.mensagem);
  return lido.conteudo;
};
const SEM_PLACA = { tensaoLinha: null, tensaoFase: null, potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null };

describe('versão do arquivo', () => {
  test('sem transformador nem recomeço, a de antes; com um deles, 7', () => {
    const sem = semEmissao((e) => { delete e.projeto.quadros[1].transformador; });
    expect(versaoMinima(sem)).toBe(3);
    expect(versaoMinima(emitir(sem))).toBe(3);
    expect(versaoMinima({ ...sem, projeto: { ...sem.projeto, recomecarNoTransformador: { motivo: '' } } })).toBe(7);
    expect(versaoMinima(semEmissao())).toBe(7);
  });

  test('transformador retirado depois de emitido: a emissão ainda o leva, e um app antigo o descartaria', () => {
    const e = emitir(semEmissao());
    delete e.projeto.quadros[1].transformador;
    expect(versaoMinima(e)).toBe(7);
  });

  test('a emissão sem transformador não ganha campo nenhum, mesmo com o recomeço marcado', () => {
    const e = semEmissao((x) => { delete x.projeto.quadros[1].transformador; x.projeto.recomecarNoTransformador = { motivo: 'Tap' }; });
    expect(Object.keys(emitir(e).emissoes[0])).toEqual(['revisao', 'data', 'descricao', 'versaoApp', 'atende', 'demandaKva', 'resultados']);
  });
});

// Os campos que o leitor da 0.4.3 publicada aceita. Um a mais, e ela não abre, não grava nem copia o estudo guardado.
const DA_0_4_3 = {
  quadro: ['id', 'nome', 'local', 'paiId', 'alimentador', 'reservaPct', 'ajuste', 'ajustes', 'unifilar', 'geral', 'trafo'],
  projeto: ['tensaoLinha', 'tensaoFase', 'origem', 'quedaInicialPct', 'atividade', 'ajustes', 'fatoresSoNoTotal', 'desprezarLeves', 'quadros',
    'circuitos', 'aDistribuir', 'disjuntores', 'cabos', 'semMedidor', 'recomecarNoTrafo'],
  emissao: ['revisao', 'data', 'descricao', 'versaoApp', 'atende', 'demandaKva', 'unifilar', 'resultados'],
};
test('o que é novo se grava em campo que a 0.4.3 não conhece', () => {
  const aMais = ({ projeto: p, emissoes }: EstudoQuadros) => [
    ...p.quadros.flatMap((q) => Object.keys(q).filter((c) => !DA_0_4_3.quadro.includes(c))),
    ...Object.keys(p).filter((c) => !DA_0_4_3.projeto.includes(c)),
    ...emissoes.flatMap((x) => Object.keys(x).filter((c) => !DA_0_4_3.emissao.includes(c))),
  ];
  const e = semEmissao((x) => { x.projeto.recomecarNoTransformador = { motivo: 'Tap' }; });
  expect(aMais(e)).toEqual(['transformador', 'recomecarNoTransformador']);
  expect(aMais(emitir(e))).toEqual(['transformador', 'recomecarNoTransformador', 'trafos', 'recomecarNoTransformador']);
  delete e.projeto.quadros[1].transformador;
  expect(aMais(e)).toEqual(['recomecarNoTransformador']);
  delete e.projeto.recomecarNoTransformador;
  expect(aMais(emitir(e))).toEqual([]);
});

describe('texto por terminar de um transformador que o quadro já não tem', () => {
  const comSolto = () => semEmissao((e) => {
    delete e.projeto.quadros[1].transformador;
    e.rascunhos = { 'QD2:trafo': { potencia: '7,' }, 'QD2:secundario': { comprimento: '1,' }, c1: { comprimento: '2,' }, 'sumiu:trafo': { x: '1' } };
  });
  const LIMPO = { c1: { comprimento: '2,' }, 'sumiu:trafo': { x: '1' } };

  test('sai ao gravar, no arquivo e na importação; o do quadro com transformador fica', async () => {
    const e = comSolto();
    expect((await salvarEstudo(e)).rascunhos).toEqual(LIMPO);
    expect(((await abrirEstudo(e.id)) as EstudoQuadros).rascunhos).toEqual(LIMPO);
    // Regravar o que ainda está na tela, com a marca do que se gravou, não acusa outra janela.
    await expect(salvarEstudo(e, [marcaDe(semSobras(e))])).resolves.toBeTruthy();
    expect(JSON.parse(exportarEstudo(e)).estudo.rascunhos).toEqual(LIMPO);
    await banco.estudos.clear();
    await importar(ler(JSON.stringify({ formato: 'ferramentas-eng', versao: 5, tipo: 'estudo', estudo: e })), 'substituir');
    expect(((await abrirEstudo(e.id)) as EstudoQuadros).rascunhos).toEqual(LIMPO);
    const com = semEmissao((x) => { x.rascunhos = { 'QD2:trafo': { potencia: '7,' } }; });
    expect((await salvarEstudo(com)).rascunhos).toEqual({ 'QD2:trafo': { potencia: '7,' } });
  });

  test('o já guardado com ele continua abrindo', async () => {
    await banco.estudos.put(comSolto());
    await expect(abrirEstudo('quadros-1')).resolves.toBeTruthy();
  });
});

describe('identificação igual à do transformador ou do trecho 2 de um quadro: recusada', () => {
  test.each<[string, (p: Solto) => void]>([
    ['quadro', (p) => { p.quadros.push({ ...p.quadros[0], id: 'QDG:trafo' }); }],
    ['circuito', (p) => { p.circuitos[0].id = 'QD2:secundario'; }],
    ['carga', (p) => { p.circuitos[0].cargas[0].id = 'QD2:trafo'; }],
    ['carga a distribuir', (p) => { p.aDistribuir = [carga({ id: 'QDG:secundario' })]; }],
  ])('%s', async (_, mudar) => {
    await expect(salvarEstudo(semEmissao((e) => mudar(e.projeto)))).rejects.toThrow('identificação repetida');
    // Também sem transformador no quadro: ele pode ser marcado depois.
    await expect(salvarEstudo(semEmissao((e) => { delete e.projeto.quadros[1].transformador; mudar(e.projeto); }))).rejects.toThrow('identificação repetida');
  });
});

describe('ida e volta', () => {
  test.each<[string, (e: EstudoQuadros) => void]>([
    ['completo', () => {}],
    ['autotransformador, com recomeço', (e) => {
      Object.assign(trafo(e), { tipo: 'auto', ligacao: 'estrela-estrela' });
      e.projeto.recomecarNoTransformador = { motivo: 'Tap ajustado' };
    }],
    ['recém-marcado, com a placa vazia', (e) => {
      Object.assign(trafo(e), SEM_PLACA, { nome: '' });
      Object.assign(trafo(e).secundario, { comprimento: null, circuitosInformados: null });
    }],
    ['valores que o cálculo recusa', (e) => { Object.assign(trafo(e), { potencia: -1, impedancia: 0, tensaoFase: 500 }); }],
    ['recomeço sem motivo', (e) => { e.projeto.recomecarNoTransformador = { motivo: '' }; }],
    ['com rascunhos dos dois alvos', (e) => {
      e.rascunhos = { 'QD2:trafo': { potencia: '7,', tensaoLinha: '' }, 'QD2:secundario': { comprimento: '1,', temperatura: 'x', condutoresPorFase: '' } };
    }],
    ['no quadro ligado à origem, e dois em série', (e) => {
      e.projeto.quadros[0].transformador = transformador({ tensaoLinha: 380, tensaoFase: 220, nome: 'TR0' });
    }],
  ])('%s: banco, arquivo e backup devolvem tudo igual, e nada diverge', async (_, mudar) => {
    const e = emitir(semEmissao(mudar), true);
    await salvarEstudo(e);
    const salvo = (await abrirEstudo(e.id)) as EstudoQuadros;
    for (const texto of [exportarEstudo(salvo), await textoDoBackup()]) {
      expect(JSON.parse(texto).versao).toBe(7);
      await banco.estudos.clear();
      await importar(ler(texto), 'substituir');
      const volta = (await abrirEstudo(e.id)) as EstudoQuadros;
      expect(volta).toStrictEqual(salvo);
      expect(volta.projeto).toStrictEqual(e.projeto);
      expect(volta.rascunhos).toStrictEqual(e.rascunhos);
      expect(volta.emissoes).toStrictEqual(e.emissoes);
      expect(detalharDivergenciasQuadros(volta)).toEqual([]);
    }
  });
});

describe('leitor estrito: recusado antes de gravar, dizendo o quadro e o campo', () => {
  const T = 'quadro 2 “QD2”, transformador';
  test.each<[string, (t: Solto, e: Solto) => void]>([
    ['quadro 2 “QD2”: transformador (', (_, e) => { e.projeto.quadros[1].transformador = null; }],
    [`${T}: nome (`, (t) => { t.nome = 1; }],
    [`${T}: tipo (`, (t) => { t.tipo = 'seco'; }],
    [`${T}: ligação do transformador (valor inválido)`, (t) => { t.ligacao = 'delta'; }],
    [`${T}: ligação do transformador (o autotransformador só admite estrela-estrela)`, (t) => { t.tipo = 'auto'; }],
    [`${T}: tensão de linha (`, (t) => { t.tensaoLinha = '220'; }],
    [`${T}: tensão de fase (`, (t) => { delete t.tensaoFase; }],
    [`${T}: potência (`, (t) => { t.potencia = '75'; }],
    [`${T}: impedância (`, (t) => { t.impedancia = '4'; }],
    [`${T}: perdas em vazio (`, (t) => { t.perdasVazio = []; }],
    [`${T}: perdas totais (`, (t) => { t.perdasTotais = true; }],
    [`quadro 2 “QD2”: depois do transformador (`, (t) => { t.secundario = null; }],
    [`quadro 2 “QD2”, depois do transformador: comprimento (`, (t) => { t.secundario.comprimento = '5'; }],
    [`quadro 2 “QD2”, depois do transformador: condutores por fase (`, (t) => { t.secundario.condutoresPorFase = null; }],
    [`quadro 2 “QD2”, depois do transformador: curva do disjuntor (`, (t) => { t.secundario.curva = 'Z'; }],
    ['recomeço da queda no transformador (', (_, e) => { e.projeto.recomecarNoTransformador = true; }],
    ['motivo (', (_, e) => { e.projeto.recomecarNoTransformador = {}; }],
  ])('%s', async (onde, mudar) => {
    const e = semEmissao();
    await salvarEstudo(e);
    const antes = await banco.estudos.toArray();
    mudar(trafo(e), e);
    await expect(salvarEstudo(e)).rejects.toThrow(onde);
    expect(await banco.estudos.toArray()).toEqual(antes);
    expect(() => exportarEstudo(e)).toThrow('O arquivo não foi gerado.');
    const lido = lerArquivo(JSON.stringify({ formato: 'ferramentas-eng', versao: 7, tipo: 'estudo', estudo: e }));
    expect(lido).toMatchObject({ ok: false });
  });

  test.each([NaN, Infinity])('%s na placa não se grava', async (valor) => {
    await expect(salvarEstudo(semEmissao((e) => { trafo(e).potencia = valor; }))).rejects.toThrow(`${T}: potência (`);
    expect(await banco.estudos.count()).toBe(0);
  });

  test.each<[string, (x: Solto) => void]>([
    ['potência', (x) => { x.trafos[0].potencia = '75'; }],
    ['ligação do transformador', (x) => { x.trafos[0].tipo = 'auto'; }],
    ['carregamento', (x) => { delete x.trafos[0].carregamentoPct; }],
    ['perdas do transformador', (x) => { x.trafos[0].perdas = 1; }],
    ['comprimento', (x) => { x.trafos[0].secundario.comprimento = '5'; }],
    ['motivo', (x) => { x.recomecarNoTransformador = {}; }],
    ['quadro', (x) => { x.trafos.push(x.trafos[0]); }],
    ['quadro', (x) => { x.trafos[0].quadroId = 'outro'; }],
    ['quadro', (x) => { x.trafos[0].quadroId = 'c1'; }],
  ])('na revisão emitida: %s', (campo, mudar) => {
    const e = structuredClone(emitir(semEmissao()));
    mudar(e.emissoes[0]);
    const lido = lerArquivo(JSON.stringify({ formato: 'ferramentas-eng', versao: 7, tipo: 'estudo', estudo: e }));
    expect(lido).toMatchObject({ ok: false, mensagem: expect.stringContaining(`revisão emitida 1`) });
    expect(lido).toMatchObject({ mensagem: expect.stringContaining(`${campo} (`) });
    expect(JSON.stringify(lido)).not.toMatch(/[a-z][A-Z]|\[/);
  });
});

describe('a revisão emitida', () => {
  test('guarda os dados e os resultados do transformador e do trecho 2', () => {
    const e = semEmissao((x) => { x.projeto.recomecarNoTransformador = { motivo: ' Tap ' }; });
    const { trafo: t, secundario: s } = calcularComRascunhos(e.projeto, {}).quadros.QD2;
    const [emissao] = emitir(e).emissoes;
    expect(emissao.resultados.map((x) => [x.alvoId, x.nome])).toEqual([
      ['QDG', 'QDG'], ['QD2', 'QD2'], ['QD2:secundario', 'QD2, depois do transformador'], ['c1', 'c1'],
    ]);
    expect(emissao.resultados[2]).toMatchObject({
      secao: s!.dimensionado!.secao, in: s!.dimensionado!.in, ib: s!.ib, iz: s!.dimensionado!.iz, quedaAcumuladaPct: s!.quedaAcumuladaPct, atende: true,
    });
    expect(emissao.trafos).toMatchObject([{
      quadroId: 'QD2', nome: 'TR1', tipo: 'isolador', ligacao: 'triangulo-estrela', tensaoLinha: 220, tensaoFase: 127, potencia: 75, impedancia: 4,
      perdasVazio: 400, perdasTotais: 1800, atende: true, carregamentoPct: t!.carregamentoPct, quedaPct: t!.quedaPct,
      quedaAcumuladaPct: t!.quedaAcumuladaPct, perdas: t!.perdas, secundario: { comprimento: 5, curva: 'C', secaoFixada: null, metodo: '7' },
    }]);
    expect(emissao.recomecarNoTransformador).toEqual({ motivo: 'Tap' });
  });

  test('transformador em sobrecarga: nem ele nem o quadro saem como quem atende', () => {
    const e = semEmissao((x) => { trafo(x).potencia = 45; });
    const r = calcularComRascunhos(e.projeto, {}).quadros.QD2;
    // O alimentador, sozinho, não tem pendência.
    expect([r.dimensionado !== null, r.pendencias]).toEqual([true, []]);
    const [emissao] = emitir(e).emissoes;
    expect(emissao.atende).toBe(false);
    expect(emissao.resultados.find((x) => x.alvoId === 'QD2')!.atende).toBe(false);
    expect(emissao.trafos![0].atende).toBe(false);
  });

  test('pendência no trecho 2 também tira o atende do quadro', () => {
    const [emissao] = emitir(semEmissao((e) => { trafo(e).secundario.comprimento = null; })).emissoes;
    expect(emissao.resultados.filter((x) => x.alvoId.startsWith('QD2')).map((x) => x.atende)).toEqual([false, false]);
  });

  test('só com cargas de reserva não há o que afirmar do transformador', () => {
    const [emissao] = emitir(semEmissao((e) => { e.projeto.circuitos[0].cargas[0].reserva = true; })).emissoes;
    expect(emissao.trafos![0]).toMatchObject({ atende: false, carregamentoPct: 0 });
  });

  test('campo por terminar sai em branco, e não com o último valor válido; terminado, diverge', () => {
    const e = emitir(semEmissao((x) => {
      x.rascunhos = { 'QD2:trafo': { potencia: '7,' }, 'QD2:secundario': { comprimento: '1,', temperatura: '' } };
    }));
    expect(e.emissoes[0].trafos![0]).toMatchObject({ potencia: null, impedancia: 4, atende: false, secundario: { comprimento: null, temperatura: null } });
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
    e.rascunhos = {};
    expect(doAlvo(e, 'QD2:trafo')!.campos).toContain('potencia');
    expect(doAlvo(e, 'QD2:secundario')!.campos).toEqual(expect.arrayContaining(['comprimento', 'temperatura']));
  });

  test('rascunho em campo que não é número não apaga o dado nem impede gravar', async () => {
    const e = emitir(semEmissao((x) => {
      x.rascunhos = { 'QD2:trafo': { nome: 'x', ligacao: 'x' }, 'QD2:secundario': { curva: 'x', neutroCarregado: 'x', metodo: 'x' } };
    }));
    expect(e.emissoes[0].trafos![0]).toMatchObject({
      nome: 'TR1', ligacao: 'triangulo-estrela', secundario: { curva: 'C', neutroCarregado: false, metodo: '7' },
    });
    await expect(salvarEstudo(e)).resolves.toBeTruthy();
  });

  test('espaços no nome, ordem dos campos e tipo do disjuntor não pedem nova conferência do texto', () => {
    const e = semEmissao();
    const antes = resumoDosResultados(e);
    trafo(e).nome = ' TR1 ';
    trafo(e).secundario.tipoDisjuntor = 'Caixa moldada';
    e.projeto.quadros[1].transformador = Object.fromEntries(Object.entries(trafo(e)).reverse()) as Transformador;
    trafo(e).secundario = Object.fromEntries(Object.entries(trafo(e).secundario).reverse()) as Trecho;
    expect(resumoDosResultados(e)).toBe(antes);
  });

  const DA_PLACA: [keyof Transformador, unknown][] = [
    ['nome', 'TR9'], ['ligacao', 'estrela-estrela'], ['tensaoLinha', 221], ['tensaoFase', 127.5],
    ['potencia', 112.5], ['impedancia', 5], ['perdasVazio', 390], ['perdasTotais', 1900],
  ];
  const DO_TRECHO: [keyof Trecho | keyof Trecho['instalacao'], unknown, string?][] = [
    ['origemCabo', 'Outro'], ['arranjo', '3 condutores em trifólio'], ['comprimento', 9], ['condutoresPorFase', 2], ['tempCondutor', 65],
    ['secao', 120, 'secaoFixada'], ['disjuntor', 200, 'disjuntorFixado'], ['curva', 'D'], ['tipoDisjuntor', 'Caixa moldada'], ['eletroduto', 'E9'],
    ['circuitosInformados', 2], ['paralelosConferidos', true], ['neutroCarregado', true], ['neutroReduzido', true],
    ['metodo', '8'], ['tipoCabo', 'multipolar'], ['classe', 90], ['agrupamento', 'leito'], ['temperatura', 35],
    ['resistividadeSolo', 2.5], ['disposicao', 'plano'], ['distancia', 'nula'],
  ];
  const mudarTrecho = (e: EstudoQuadros, campo: string, valor: unknown) => {
    const { secundario } = trafo(e);
    Object.assign(campo in secundario ? secundario : secundario.instalacao, { [campo]: valor });
  };

  test('fixar a seção e o disjuntor do trecho 2 no valor automático não acusa, como nos outros alimentadores', () => {
    const e = emitir(semEmissao());
    const { secao, in: corrente } = calcularComRascunhos(e.projeto, {}).quadros.QD2.secundario!.dimensionado!;
    mudarTrecho(e, 'secao', secao);
    mudarTrecho(e, 'disjuntor', corrente);
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
    // Voltar ao automático, na emissão feita com os valores fixados, também não.
    const fixado = emitir(e);
    mudarTrecho(fixado, 'secao', null);
    mudarTrecho(fixado, 'disjuntor', null);
    expect(detalharDivergenciasQuadros(fixado)).toEqual([]);
  });

  // Com carga e sem nenhuma, quando só o dado pode acusar.
  describe.each([['com carga', true], ['sem carga', false]])('%s', (_, comCarga) => {
    const base = () => emitir(semEmissao((e) => { if (!comCarga) e.projeto.circuitos = []; }));

    test.each(DA_PLACA)('mudar %s acusa no transformador, e desfazer cala', (campo, valor) => {
      const e = base();
      const antes = { valor: trafo(e)[campo], resumo: resumoDosResultados(e) };
      expect(detalharDivergenciasQuadros(e)).toEqual([]);
      Object.assign(trafo(e), { [campo]: valor });
      expect(doAlvo(e, 'QD2:trafo')).toMatchObject({ nome: `QD2, transformador ${trafo(e).nome}`, presenca: 'mantido', campos: expect.arrayContaining([campo]) });
      expect(resumoDosResultados(e)).not.toBe(antes.resumo);
      Object.assign(trafo(e), { [campo]: antes.valor });
      expect(detalharDivergenciasQuadros(e)).toEqual([]);
      expect(resumoDosResultados(e)).toBe(antes.resumo);
    });

    test.each(DO_TRECHO)('mudar %s do trecho 2 acusa nele, uma vez', (campo, valor, dito = campo) => {
      const e = base();
      const antes = resumoDosResultados(e);
      mudarTrecho(e, campo, valor);
      const campos = doAlvo(e, 'QD2:secundario')!.campos as string[];
      // O que se fixou e já mudou o resultado é dito só por ele.
      const doResultado = ({ secaoFixada: 'secao', disjuntorFixado: 'in' } as Record<string, string>)[dito];
      expect(campos.filter((c) => c === dito || c === doResultado)).toHaveLength(1);
      expect(resumoDosResultados(e) === antes).toBe(campo === 'tipoDisjuntor');
    });

    test('trocar para autotransformador acusa', () => {
      const e = emitir(semEmissao((x) => { trafo(x).ligacao = 'estrela-estrela'; if (!comCarga) x.projeto.circuitos = []; }));
      const antes = resumoDosResultados(e);
      trafo(e).tipo = 'auto';
      expect(doAlvo(e, 'QD2:trafo')!.campos).toContain('tipo');
      expect(resumoDosResultados(e)).not.toBe(antes);
    });

    test('a opção de recomeço, o motivo e a volta à soma acusam no projeto', () => {
      const e = base();
      const antes = resumoDosResultados(e);
      e.projeto.recomecarNoTransformador = { motivo: 'Tap' };
      expect(doAlvo(e, null)!.campos).toContain('recomecarNoTransformador');
      expect(resumoDosResultados(e)).not.toBe(antes);
      const outra = emitir(e);
      expect(detalharDivergenciasQuadros(outra)).toEqual([]);
      outra.projeto.recomecarNoTransformador = { motivo: 'Outro' };
      expect(doAlvo(outra, null)!.campos).toEqual(['recomecarNoTransformador']);
      delete outra.projeto.recomecarNoTransformador;
      expect(doAlvo(outra, null)!.campos).toContain('recomecarNoTransformador');
    });
  });

  test('mudar a carga acusa carregamento, queda interna e perdas; a sobrecarga, a situação do quadro e a do transformador', () => {
    const e = emitir(semEmissao());
    e.projeto.circuitos[0].cargas[0].potencia = 80000;
    expect(doAlvo(e, 'QD2:trafo')).toMatchObject({
      campos: expect.arrayContaining(['carregamentoPct', 'quedaPct', 'perdas']), situacao: { emitida: true, atual: false },
    });
    expect(doAlvo(e, 'QD2')).toMatchObject({ situacao: { emitida: true, atual: false } });
  });

  test('transformador incluído ou retirado: dito dele e do trecho 2, pelo nome', () => {
    const e = emitir(semEmissao());
    const guardado = trafo(e);
    delete e.projeto.quadros[1].transformador;
    expect(detalharDivergenciasQuadros(e).filter((d) => d.presenca !== 'mantido').map((d) => [d.presenca, d.nome]).sort()).toEqual([
      ['excluido', 'QD2, depois do transformador'], ['excluido', 'QD2, transformador TR1'],
    ]);
    const sem = emitir({ ...e, emissoes: [] });
    sem.projeto.quadros[1].transformador = guardado;
    expect(detalharDivergenciasQuadros(sem).filter((d) => d.presenca !== 'mantido').map((d) => [d.presenca, d.alvoId]).sort()).toEqual([
      ['novo', 'QD2:secundario'], ['novo', 'QD2:trafo'],
    ]);
  });

  test('emitida na 0.4.3, sem transformador: lê igual, não ganha campo e não diverge', () => {
    const e = emitir(semEmissao((x) => { delete x.projeto.quadros[1].transformador; }), true);
    expect(e.emissoes[0]).not.toHaveProperty('trafos');
    e.emissoes[0].versaoApp = '0.4.3';
    const conteudo = ler(exportarEstudo(e));
    expect(conteudo).toMatchObject({ versao: 5, estudo: e });
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
  });

  test('depois de um triângulo-estrela o desenho guarda o alimentador sem neutro', () => {
    const [{ unifilar }] = emitir(semEmissao(), true).emissoes;
    expect(unifilar!.quadros!.map((q) => q.neutro)).toEqual([expect.any(Number), null]);
    const [{ unifilar: estrela }] = emitir(semEmissao((e) => { trafo(e).ligacao = 'estrela-estrela'; }), true).emissoes;
    expect(estrela!.quadros![1].neutro).toBeGreaterThan(0);
  });
});

test('dois transformadores: cada um com o seu registro', () => {
  const e = semEmissao((x) => {
    x.projeto.quadros.push(quadro('QD3', { paiId: 'QDG', transformador: transformador({ nome: '', potencia: 30 }) }));
    x.projeto.circuitos.push(circuito('c2', 'QD3', 'ABC', [carga({ id: 'k2', potencia: 9000 })]));
  });
  const emitido = emitir(e);
  expect(emitido.emissoes[0].trafos!.map((x) => [x.quadroId, x.potencia])).toEqual([['QD2', 75], ['QD3', 30]]);
  emitido.projeto.quadros[2].transformador!.impedancia = 6;
  expect(doAlvo(emitido, 'QD3:trafo')).toMatchObject({ nome: 'QD3, transformador' });
  // No outro, só a queda até ele, pela corrente do quadro de cima.
  expect(doAlvo(emitido, 'QD2:trafo')!.campos).toEqual(['quedaAcumuladaPct']);
});

test('campo por terminar que a emissão não aceita vazio fica com o valor, e a emissão se grava', async () => {
  const e = emitir(semEmissao((x) => { x.rascunhos = { 'QD2:secundario': { classe: '', comprimento: '1,' }, 'QD2:trafo': { potencia: '7,' } }; }));
  const [{ potencia, secundario }] = e.emissoes[0].trafos!;
  expect([potencia, secundario.comprimento, secundario.classe]).toEqual([null, null, 70]);
  await expect(salvarEstudo(e)).resolves.toBeTruthy();
});

test('o desenho guarda o neutro e a isolação do trecho depois do transformador, e diz quando mudam', () => {
  const e = emitir(semEmissao(), true);
  const [qdg, qd2] = e.emissoes[0].unifilar!.quadros!;
  expect(qdg).not.toHaveProperty('neutroDepois');
  expect(qd2).toMatchObject({ neutroDepois: 70, isolacaoDepois: 'LSHF/A' });
  qd2.neutroDepois = 50;
  qd2.isolacaoDepois = 'PVC';
  expect(doAlvo(e, 'QD2')!.campos).toEqual(['neutroDepois', 'isolacaoDepois']);
});

test.each<[string, (p: Solto) => void, string]>([
  ['o fator do quadro', (p) => { p.quadros[1].ajuste = { fator: 0.9, motivo: 'Medição', daTabela: null }; }, 'demandaKva'],
  ['a reserva', (p) => { p.quadros[1].reservaPct = 5; }, 'demandaKva'],
  ['a tensão de fase do primário', (p) => { p.tensaoFase = 219; }, 'tensaoFaseNoPrimario'],
])('sem o diagrama, mudar %s dá aviso no transformador; revisão sem o campo não dá', (_, mudar, campo) => {
  const e = emitir(semEmissao());
  mudar(e.projeto);
  expect(doAlvo(e, 'QD2:trafo')!.campos).toContain(campo);
  const [emitido] = e.emissoes[0].trafos!;
  delete emitido.demandaKva;
  delete emitido.tensaoFaseNoPrimario;
  expect(doAlvo(e, 'QD2:trafo')?.campos ?? []).not.toContain(campo);
});

test('mudar o motivo do recomeço é apontado na revisão emitida com ele', () => {
  const e = emitir(semEmissao((x) => { x.projeto.recomecarNoTransformador = { motivo: 'Tap' }; }));
  e.projeto.recomecarNoTransformador = { motivo: 'Tap ajustado' };
  expect(detalharDivergenciasQuadros(e)[0].campos).toContain('recomecarNoTransformador');
});

// 900 m de 25 mm² antes do transformador: a queda até a saída dele passa do total.
const comQueda = (e: EstudoQuadros) => Object.assign(e.projeto.quadros[1].alimentador, { comprimento: 900, secao: 25 });
const situacaoDoTrafo = (e: EstudoQuadros) => doAlvo(e, 'QD2:trafo')?.situacao;

test('queda que reprova continua reprovando sem a sobrecarga: nada passa a atender', () => {
  const e = emitir(semEmissao((x) => { comQueda(x); trafo(x).potencia = 30; }));
  trafo(e).potencia = 75;
  expect(e.emissoes[0].trafos![0].atende).toBe(false);
  expect(situacaoDoTrafo(e)).toBeFalsy();
});

test('da reprovação pela queda à sobrecarga, nada deixa de atender', () => {
  const e = emitir(semEmissao(comQueda));
  trafo(e).potencia = 30;
  expect(situacaoDoTrafo(e)).toBeFalsy();
});

test('o que atendia e passa a reprovar pela queda deixa de atender; recomeçando no secundário, não reprova', () => {
  const e = emitir(semEmissao());
  expect(e.emissoes[0].trafos![0].atende).toBe(true);
  comQueda(e);
  expect(situacaoDoTrafo(e)).toEqual({ emitida: true, atual: false });
  e.projeto.recomecarNoTransformador = { motivo: 'Tap' };
  expect(emitir(e).emissoes.at(-1)!.trafos![0].atende).toBe(true);
});
