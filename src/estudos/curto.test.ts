// Projeto com curto-circuito: gravação, troca de arquivos e o que a revisão emitida guarda e compara.
import { FONTE_AUTOMATICA, type Curto, type FonteDeCurto, type Projeto } from '../modulos/quadros/projeto';
import { calcularComRascunhos } from '../modulos/quadros/rascunhos';
import { textoDoBackup } from '../testes/backup';
import { carga, estudoQuadros, projetoComCurto, transformador } from '../testes/quadros';
import { exportarEstudo, importar, lerArquivo } from './arquivo';
import { banco } from './banco';
import { diferencas } from './diferencas';
import { comEmissao } from './emissao';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from './emissaoQuadros';
import { abrirEstudo, legivel, marcaDe, salvarEstudo, semSobras } from './estudos';
import { versaoMinima } from './modulos';
import type { EstudoQuadros } from './tipos';

beforeEach(() => Promise.all(banco.tables.map((t) => t.clear())));

type Solto = any;
const semEmissao = (mudar: (p: Projeto, e: EstudoQuadros) => void = () => {}): EstudoQuadros => {
  const e = estudoQuadros({ rascunhos: {}, emissoes: [], projeto: projetoComCurto() });
  mudar(e.projeto, e);
  return e;
};
const curto = (e: EstudoQuadros): Curto => e.projeto.curto!;
const emitir = (e: EstudoQuadros, comUnifilar = false) => comEmissao(e, novaEmissaoQuadros(e, 'x', new Date(2026, 0, 5), comUnifilar));
const ditos = (e: EstudoQuadros, alvoId: string | null) => detalharDivergenciasQuadros(e).find((d) => d.alvoId === alvoId)?.curto ?? [];
const ler = (texto: string) => {
  const lido = lerArquivo(texto);
  if (!lido.ok) throw new Error(lido.mensagem);
  return lido.conteudo;
};
// Como a 0.7.0 gravava: sem as escolhas, e com o que ela emitia do disparo e do aquecimento do cabo.
const comoNa070 = (mudar?: Parameters<typeof semEmissao>[0]): EstudoQuadros => {
  const e = emitir(semEmissao(mudar));
  for (const c of [e.projeto.curto!, e.emissoes[0].curto!]) {
    delete c.verificarDisparo;
    for (const x of Object.values(c.particulares)) delete x.analisar;
  }
  for (const l of e.emissoes[0].curto!.linhas) if (l.dispara) l.aquece = 'atende';
  return e;
};
const arquivo = (estudo: unknown, versao = 10) => JSON.stringify({ formato: 'ferramentas-eng', versao, tipo: 'estudo', estudo });
const CORRENTE: FonteDeCurto = { modo: 'corrente', maxima: 6, minima: 4 };

test('o exemplo atende: as mudanças dos testes partem daí', () => {
  expect(calcularComRascunhos(semEmissao().projeto, {})).toMatchObject({ atende: true, pendencias: [] });
});

describe('versão do arquivo', () => {
  test('10 só com as escolhas do disparo ou de um circuito, no projeto ou no emitido; 9 com curto, ligado ou não; sem ele, a de antes', () => {
    expect(versaoMinima(semEmissao())).toBe(10);
    const com = (dados: Partial<Curto>) => semEmissao((p) => { p.curto = { ...p.curto!, verificarDisparo: undefined, particulares: {}, ...dados }; });
    expect([versaoMinima(com({})), versaoMinima(com({ ligado: false })), versaoMinima(com({ particulares: { c1: { disparo: 1 } } }))]).toEqual([9, 9, 9]);
    expect([versaoMinima(com({ verificarDisparo: true })), versaoMinima(com({ particulares: { c1: { analisar: true } } }))]).toEqual([10, 10]);
    const antiga = comoNa070();
    expect(versaoMinima(antiga)).toBe(9);
    antiga.emissoes[0].curto!.verificarDisparo = true;
    expect(versaoMinima(antiga)).toBe(10);
    const sem = semEmissao((p) => { delete p.curto; });
    expect([versaoMinima(sem), versaoMinima(emitir(sem))]).toEqual([8, 8]);
  });

  test('retirado depois de emitido: a emissão ainda o leva', () => {
    const e = emitir(semEmissao());
    delete e.projeto.curto;
    expect(versaoMinima(e)).toBe(10);
    e.emissoes = [];
    expect(versaoMinima(e)).toBe(8);
  });

  test('a emissão sem ele, ou com ele desligado, não ganha campo nenhum', () => {
    const DE_ANTES = ['revisao', 'data', 'descricao', 'versaoApp', 'atende', 'demandaKva', 'resultados', 'trafosDosCircuitos'];
    for (const mudar of [(p: Projeto) => { delete p.curto; }, (p: Projeto) => { p.curto!.ligado = false; }]) {
      expect(Object.keys(emitir(semEmissao(mudar)).emissoes[0])).toEqual(DE_ANTES);
    }
    expect(Object.keys(emitir(semEmissao()).emissoes[0])).toEqual([...DE_ANTES, 'curto']);
  });

  test('um arquivo da versão 12 pede atualização', () => {
    expect(lerArquivo(arquivo(semEmissao(), 12))).toEqual({ ok: false, mensagem: 'O arquivo foi criado por uma versão mais nova do app; atualize o app para importá-lo.' });
  });
});

describe('ida e volta', () => {
  test.each<[string, (p: Projeto, e: EstudoQuadros) => void]>([
    ['completo', () => {}],
    ['desligado, com os dados', (p) => { p.curto!.ligado = false; }],
    ['fonte por corrente', (p) => { p.curto!.fonte = CORRENTE; }],
    ['recém-ligado, sem nada', (p) => { p.curto = { ligado: true, fonte: { modo: 'corrente', maxima: null, minima: null }, disjuntores: [], particulares: {} }; }],
    ['placa e cabo por preencher', (p) => {
      p.curto!.fonte = { modo: 'transformador', potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null, potenciaDeCurto: null,
        cabo: { origemCabo: '', arranjo: null, secao: null, neutro: null, condutoresPorFase: 1, comprimento: null } };
    }],
    ['fonte sem cabo', (p) => { Object.assign(p.curto!.fonte, { cabo: null }); }],
    ['linha sem curva e sem faixas', (p) => { Object.assign(p.curto!.disjuntores[0], { curvas: null, capacidades: [], correntes: [] }); }],
    ['valores que o cálculo recusa', (p) => { Object.assign(p.curto!.fonte, { potencia: -1 }); p.curto!.disjuntores[1].correntes[0].disparo = 0; }],
    ['conferência vencida', (p) => { p.circuitos[0].trecho.comprimento = 21; p.curto!.particulares.c1.conferido!.ik = 100; }],
    ['conferência sem neutro nem linha', (p) => { Object.assign(p.curto!.particulares.c1.conferido!, { neutro: null, linhaId: null, dadosDaLinha: null, proprios: 'x' }); }],
    ['fonte do I²t', (p) => { p.curto!.disjuntores[1].correntes[0].energia!.fonte = 'Curva X'; }],
    ['com rascunhos', (_, e) => { e.rascunhos = { curto: { 'fonte.potencia': '15,', 'disjuntores.l1.ka': '' }, c2: { 'curto:capacidade': '1,' } }; }],
    ['só com reservas', (p) => { p.circuitos[1].cargas[0].reserva = true; }],
    ['com transformador num quadro', (p) => {
      p.quadros[1].transformador = transformador({ secundario: { comprimento: 5 } });
      p.curto!.particulares = { 'QD1:secundario': { capacidade: { ka: 10, tensao: 220 } } };
    }],
  ])('%s: banco, arquivo e backup mantêm o curto byte a byte, e nada diverge', async (_, mudar) => {
    const e = emitir(semEmissao(mudar), true);
    const antes = JSON.stringify([e.projeto.curto, e.emissoes.map((x) => x.curto), e.rascunhos]);
    const doCurto = (x: EstudoQuadros) => JSON.stringify([x.projeto.curto, x.emissoes.map((y) => y.curto), x.rascunhos]);
    await salvarEstudo(e);
    const salvo = (await abrirEstudo(e.id)) as EstudoQuadros;
    expect(doCurto(salvo)).toBe(antes);
    for (const texto of [exportarEstudo(salvo), await textoDoBackup()]) {
      expect(JSON.parse(texto).versao).toBe(curto(e).verificarDisparo ? 10 : 9);
      await banco.estudos.clear();
      await importar(ler(texto), 'substituir');
      const volta = (await abrirEstudo(e.id)) as EstudoQuadros;
      expect(volta).toStrictEqual(salvo);
      expect(doCurto(volta)).toBe(antes);
      expect(detalharDivergenciasQuadros(volta)).toEqual([]);
    }
  });

  test('importar por cima mantém a revisão emitida aqui com ele', async () => {
    const e = emitir(semEmissao());
    await salvarEstudo(e);
    await importar(ler(exportarEstudo(semEmissao((p) => { delete p.curto; }))), 'substituir');
    const junto = (await abrirEstudo(e.id)) as EstudoQuadros;
    expect(junto.projeto).not.toHaveProperty('curto');
    expect(junto.emissoes).toStrictEqual(e.emissoes);
    expect(JSON.parse(exportarEstudo(junto)).versao).toBe(10);
  });

  test('o backup sobe para a 10 por causa de um só estudo, e não muda os outros', async () => {
    await salvarEstudo({ ...semEmissao((p) => { delete p.curto; }), id: 'outro' });
    expect(JSON.parse(await textoDoBackup()).versao).toBe(8);
    await salvarEstudo(semEmissao());
    const copia = JSON.parse(await textoDoBackup());
    expect(copia.versao).toBe(10);
    expect(copia.estudos).toEqual(await banco.estudos.toArray());
  });
});

describe('estudo da 0.7.0', () => {
  const analisados = (e: EstudoQuadros) => Object.entries(curto(e).particulares).filter(([, x]) => x.analisar).map(([alvo]) => alvo).sort();
  const abrir = async (id: string) => (await abrirEstudo(id)) as EstudoQuadros;

  test('abre com os circuitos que têm dados próprios marcados, sem perder nada; no banco e no backup, como estava', async () => {
    const e = comoNa070((p) => { p.curto!.particulares.c2 = { analisar: true }; });
    await banco.estudos.put(structuredClone(e));
    expect(legivel(e)).toBe(true);
    const aberto = await abrir(e.id);
    expect(analisados(aberto)).toEqual(['c1', 'c3']);
    expect(curto(aberto)).not.toHaveProperty('verificarDisparo');
    for (const x of Object.values(curto(aberto).particulares)) delete x.analisar;
    expect(aberto).toEqual(e);
    expect(await banco.estudos.get(e.id)).toEqual(e);
    expect(JSON.parse(await textoDoBackup())).toMatchObject({ versao: 9, estudos: [JSON.parse(JSON.stringify(e))] });
  });

  test('só com texto por terminar no disjuntor de um circuito: abre analisado', async () => {
    const e = comoNa070((p) => { p.curto!.particulares = {}; });
    e.rascunhos = { c2: { 'curto:ka': '1,' } };
    await banco.estudos.put(structuredClone(e));
    expect(analisados(await abrir(e.id))).toEqual(['c2']);
  });

  test('importado, também; e desligado, fica como estava', async () => {
    const e = comoNa070();
    await importar(ler(arquivo(e, 9)), 'substituir');
    expect(analisados(await abrir(e.id))).toEqual(['c1', 'c2', 'c3']);
    curto(e).ligado = false;
    await importar(ler(arquivo(e, 9)), 'substituir');
    expect(await abrir(e.id)).toEqual({ ...e, emissoes: expect.anything() });
  });

  test('gravar o que se abriu, ou uma edição guardada de antes, não acusa mudança em outra janela; uma mudança de verdade, sim', async () => {
    const e = comoNa070();
    await banco.estudos.put(structuredClone(e));
    const aberto = await abrir(e.id);
    await expect(salvarEstudo({ ...aberto, cliente: 'x' }, [marcaDe(aberto)])).resolves.toBeTruthy();
    await banco.estudos.put(structuredClone(e));
    await expect(salvarEstudo({ ...e, cliente: 'x' }, [marcaDe(e)])).resolves.toBeTruthy();
    await banco.estudos.put({ ...structuredClone(e), cliente: 'y' });
    await expect(salvarEstudo({ ...aberto, cliente: 'x' }, [marcaDe(aberto)])).rejects.toThrow('outra janela');
  });

  test('a revisão emitida nela: diz o que deixou de ser verificado, uma vez, e nada mais', async () => {
    const e = comoNa070((p) => { p.curto!.particulares.c2 = { analisar: true }; });
    await banco.estudos.put(e);
    const aberto = await abrir(e.id);
    const doCurto = detalharDivergenciasQuadros(aberto).filter((d) => d.curto?.length).map((d) => [d.alvoId, d.curto]);
    expect(doCurto).toEqual([
      [null, ['verificação do disparo no fim da linha (retirada)', 'verificação do aquecimento do cabo (retirada)']],
      ['c2', ['verificações de curto-circuito (retiradas)']],
    ]);
    curto(aberto).verificarDisparo = true;
    expect(ditos(aberto, null)).toEqual(['verificação do aquecimento do cabo (retirada)']);
    expect(ditos(aberto, 'c1')).toEqual([]);
  });
});

test('ligar o disparo depois de emitir é dito no projeto, sem repetir em cada linha', () => {
  const e = emitir(semEmissao((p) => { delete p.curto!.verificarDisparo; }));
  curto(e).verificarDisparo = true;
  expect(detalharDivergenciasQuadros(e).filter((d) => d.curto?.length)).toMatchObject([{ alvoId: null, curto: ['verificação do disparo no fim da linha (incluída)'] }]);
});

test('dados próprios de um disjuntor que não existe mais: não são gravados nem entregues, e o resto fica', async () => {
  const e = semEmissao((p) => {
    p.curto!.particulares = { ...p.curto!.particulares, sumiu: { disparo: 1 }, 'c2:geral': { disparo: 1 }, 'c1:secundario': { disparo: 1 }, 'c3:trafo': { disparo: 1 } };
  });
  const limpo = curto(semEmissao());
  expect(curto(await salvarEstudo(e) as EstudoQuadros)).toEqual(limpo);
  await expect(salvarEstudo(e, [marcaDe(semSobras(e))])).resolves.toBeTruthy();
  expect(JSON.parse(exportarEstudo(e)).estudo.projeto.curto).toEqual(limpo);
  await banco.estudos.clear();
  await importar(ler(arquivo(e)), 'substituir');
  expect(curto((await abrirEstudo(e.id)) as EstudoQuadros)).toEqual(limpo);
});

test('ao trocar pela versão salva, o curto é citado à parte', () => {
  expect(diferencas(semEmissao((p) => { p.curto!.ligado = false; }), semEmissao())).toEqual(['dados do curto-circuito']);
});

describe('leitor estrito: recusado antes de gravar, dizendo o lugar e o campo', () => {
  const FONTE = 'curto-circuito, fonte';
  const LINHA = 'linha de disjuntores 2 “Linha B”';
  const MEU = 'dados próprios de um disjuntor';
  const particulares = (c: Solto) => c.particulares;
  const CASOS: [string, (c: Solto, p: Solto) => void][] = [
    ['curto-circuito (', (_, p) => { p.curto = null; }],
    ['curto-circuito (', (_, p) => { p.curto = []; }],
    ['curto-circuito: verificar curto-circuito (', (c) => { c.ligado = 'sim'; }],
    ['curto-circuito: verificar curto-circuito (', (c) => { delete c.ligado; }],
    ['curto-circuito: fonte (', (c) => { c.fonte = null; }],
    [`${FONTE}: tipo de fonte (`, (c) => { c.fonte.modo = 'gerador'; }],
    [`${FONTE}: potência (`, (c) => { c.fonte.potencia = '150'; }],
    [`${FONTE}: impedância (`, (c) => { delete c.fonte.impedancia; }],
    [`${FONTE}: potência de curto-circuito da média tensão (`, (c) => { delete c.fonte.potenciaDeCurto; }],
    [`${FONTE}: cabo até a origem (`, (c) => { delete c.fonte.cabo; }],
    [`${FONTE}, cabo até a origem: seção do neutro (`, (c) => { c.fonte.cabo.neutro = '95'; }],
    [`${FONTE}: Ik mínima (`, (c) => { c.fonte = { modo: 'corrente', maxima: 5 }; }],
    ['curto-circuito: disjuntores (', (c) => { c.disjuntores = {}; }],
    [`${LINHA}: curvas (`, (c) => { delete c.disjuntores[1].curvas; }],
    [`${LINHA}, curva 1 (`, (c) => { c.disjuntores[1].curvas = ['Z']; }],
    [`${LINHA}, capacidade 1: capacidade de interrupção (`, (c) => { c.disjuntores[1].capacidades[0].ka = '10'; }],
    [`${LINHA}, faixa de corrente 1: corrente de disparo (`, (c) => { delete c.disjuntores[1].correntes[0].disparo; }],
    [`${LINHA}, faixa de corrente 1: I²t (`, (c) => { delete c.disjuntores[1].correntes[0].energia; }],
    [`${LINHA}, faixa de corrente 1: fonte do I²t (`, (c) => { c.disjuntores[1].correntes[0].energia.fonte = 5; }],
    [`${LINHA}, faixa de corrente 1, ponto do I²t 2: I²t (`, (c) => { c.disjuntores[1].correntes[0].energia.pontos[1].i2t = null; }],
    [`${LINHA}: identificação (`, (c) => { c.disjuntores[1].id = 'l1'; }],
    ['curto-circuito: dados próprios de um disjuntor (', (c) => { delete c.particulares; }],
    ['curto-circuito: dados próprios de um disjuntor (', (c) => { c.particulares = []; }],
    ['curto-circuito: verificar o disparo no fim da linha (', (c) => { c.verificarDisparo = false; }],
    [`${MEU}: analisar o circuito no curto-circuito (`, (c) => { particulares(c).c2.analisar = false; }],
    [`${MEU} (`, (c) => { particulares(c).c2 = null; }],
    [`${MEU}: linha de disjuntores (`, (c) => { particulares(c).c2.linhaId = null; }],
    [`${MEU}: corrente de disparo (`, (c) => { particulares(c).c2.disparo = '5'; }],
    [`${MEU}: capacidade de interrupção (`, (c) => { particulares(c).c2.capacidade = 10; }],
    [`${MEU}: tensão (`, (c) => { particulares(c).c2.capacidade = { ka: 10 }; }],
    [`${MEU}: tensão (`, (c) => { particulares(c).c2.energia = { ik: 1, i2t: 1 }; }],
    ...Object.entries({
      referencia: 'referência', ik: 'Ik', secao: 'seção', neutro: 'seção do neutro', origemCabo: 'cabo', in: 'corrente do disjuntor', curva: 'curva do disjuntor',
      tensao: 'tensão', linhaId: 'linha de disjuntores', dadosDaLinha: 'dados da linha de disjuntores', proprios: 'valores próprios do disjuntor',
    }).map(([campo, nome]): [string, (c: Solto) => void] => [`${MEU}, conferência no catálogo: ${nome} (`, (c) => { delete particulares(c).c1.conferido[campo]; }]),
  ];
  test.each(CASOS)('%s', async (onde, mudar) => {
    const e = semEmissao();
    await salvarEstudo(e);
    const antes = await banco.estudos.toArray();
    mudar(curto(e), e.projeto);
    await expect(salvarEstudo(e)).rejects.toThrow(onde);
    expect(await banco.estudos.toArray()).toEqual(antes);
    expect(() => exportarEstudo(e)).toThrow('O arquivo não foi gerado.');
    const lido = lerArquivo(arquivo(e));
    expect(lido).toMatchObject({ ok: false, mensagem: expect.stringContaining(onde) });
    expect(JSON.stringify(lido)).not.toMatch(/[a-z][A-Z][a-z]|\[/);
  });

  test('número que não é finito não se grava', async () => {
    await expect(salvarEstudo(semEmissao((p) => { p.curto!.fonte = { ...CORRENTE, maxima: NaN }; }))).rejects.toThrow(`${FONTE}: Ik máxima (`);
  });

  test('campo que este app não conhece: o estudo guardado não abre nem é regravado', async () => {
    const e: Solto = semEmissao();
    e.projeto.curto.arco = 1;
    await banco.estudos.put(e);
    expect(legivel(e)).toBe(false);
    await expect(salvarEstudo(semEmissao())).rejects.toThrow(/versão mais nova do app/);
  });

  test('identificação igual à do disjuntor geral de um quadro: recusada só com o curto', async () => {
    const comId = (tirar: boolean) => semEmissao((p) => { p.circuitos[1].id = 'QDG:geral'; if (tirar) delete p.curto; else p.curto!.particulares = {}; });
    await expect(salvarEstudo(comId(false))).rejects.toThrow('identificação repetida');
    await expect(salvarEstudo(comId(true))).resolves.toBeTruthy();
  });

  test.each<[string, (x: Solto) => void]>([
    ['curto-circuito (', (x) => { x.curto = null; }],
    ['curto-circuito, fonte: potência (', (x) => { x.curto.fonte.potencia = 'x'; }],
    ['curto-circuito: Ik na origem (', (x) => { x.curto.origem = null; }],
    ['quadro 1: Ik máxima (', (x) => { x.curto.quadros[0].maxima = '5'; }],
    ['quadro 1: tipo de falta (', (x) => { x.curto.quadros[0].tipo = 'outra'; }],
    ['quadro 1: quadro (', (x) => { x.curto.quadros[0].quadroId = 'x'; }],
    ['quadro 2: quadro (', (x) => { x.curto.quadros[1].quadroId = x.curto.quadros[0].quadroId; }],
    ['disjuntor 1: situação da interrupção (', (x) => { x.curto.linhas[0].interrompe = true; }],
    ['disjuntor 1: situação do disparo instantâneo (', (x) => { delete x.curto.linhas[0].dispara; }],
    ['disjuntor 1: situação do aquecimento do cabo (', (x) => { x.curto.linhas[0].aquece = 'ok'; }],
    ['disjuntor 1: identificação (', (x) => { x.curto.linhas[0].alvoId = 'x:geral'; }],
    ['disjuntor 2: identificação (', (x) => { x.curto.linhas[1].alvoId = x.curto.linhas[0].alvoId; }],
  ])('na revisão emitida: %s', (onde, mudar) => {
    const e = structuredClone(emitir(semEmissao()));
    mudar(e.emissoes[0]);
    const lido = lerArquivo(arquivo(e));
    expect(lido).toMatchObject({ ok: false, mensagem: expect.stringContaining('revisão emitida 1') });
    expect(lido).toMatchObject({ mensagem: expect.stringContaining(onde) });
  });
});

describe('a revisão emitida', () => {
  test('guarda a fonte, a Ik dos quadros e, por linha, Ik, capacidade e as três situações', () => {
    const e = semEmissao();
    const r = calcularComRascunhos(e.projeto, {}).curto!;
    const { curto: x } = emitir(e).emissoes[0];
    const { ligado: _, ...dados } = curto(e);
    expect(x).toMatchObject(dados);
    expect(x!.origem).toEqual(r.origem);
    expect(x!.quadros).toEqual([{ quadroId: 'QDG', ...r.quadros.QDG }, { quadroId: 'QD1', ...r.quadros.QD1 }]);
    expect(x!.linhas.map((l) => l.alvoId).sort()).toEqual(['QD1', 'QD1:geral', 'QDG', 'c1', 'c2', 'c3', 'c3:secundario']);
    expect(x!.linhas.find((l) => l.alvoId === 'c1')).toEqual({
      alvoId: 'c1', maxima: r.linhas.c1.noInicio.maxima, minima: r.linhas.c1.minimaNoFim, capacidade: 20, linhaId: 'l1',
      interrompe: 'atende', dispara: 'atende', aquece: null,
    });
    expect(x!.linhas.find((l) => l.alvoId === 'QD1:geral')).toMatchObject({ capacidade: 15, minima: null, interrompe: 'atende', dispara: null, aquece: null });
    expect(x).not.toHaveProperty('porTerminar');
  });

  test('os dados próprios de um disjuntor que não existe mais não vão', () => {
    const e = emitir(semEmissao((p) => { p.curto!.particulares['c1:geral'] = { linhaId: 'l1' }; }));
    expect(e.emissoes[0].curto!.particulares).toEqual(curto(semEmissao()).particulares);
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
  });

  test('é uma cópia: mudar o projeto não a muda', () => {
    const e = emitir(semEmissao());
    const antes = JSON.stringify(e.emissoes);
    curto(e).disjuntores[0].capacidades[0].ka = 1;
    curto(e).particulares.c1.conferido!.referencia = 'outra';
    expect(JSON.stringify(e.emissoes)).toBe(antes);
  });

  test('sem resultado, Ik em branco e tudo pendente', async () => {
    const e = emitir(semEmissao((p) => { p.curto!.fonte = { modo: 'corrente', maxima: null, minima: null }; }));
    expect(e.emissoes[0].atende).toBe(false);
    expect(e.emissoes[0].curto).toMatchObject({ origem: { maxima: null, tipo: null }, quadros: [{ maxima: null }, { maxima: null }] });
    expect(e.emissoes[0].curto!.linhas.map((l) => l.interrompe)).toEqual(Array(7).fill('pendente'));
    await expect(salvarEstudo(e)).resolves.toBeTruthy();
  });

  test('campo por terminar: fica anotado, e terminado é dito', async () => {
    const e = emitir(semEmissao((_, x) => {
      x.rascunhos = { curto: { 'fonte.potencia': '15,', 'disjuntores.l1.ka': '' }, c2: { 'curto:capacidade': '1,' }, 'x:geral': { 'curto:capacidade': '' }, c1: { comprimento: '2,' } };
    }));
    expect(e.emissoes[0].curto!.porTerminar).toEqual(['c2', 'curto.disjuntores', 'curto.fonte']);
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
    await expect(salvarEstudo(e)).resolves.toBeTruthy();
    e.rascunhos = {};
    expect(ditos(e, null)).toEqual(expect.arrayContaining(['campo por terminar na fonte do curto-circuito', 'campo por terminar nas linhas de disjuntores']));
    expect(ditos(e, 'c2')).toContain('campo por terminar nos valores próprios do disjuntor');
  });
});

describe('o que mudou desde a emissão', () => {
  const doProjeto: [string, (c: Curto, p: Projeto) => void, string][] = [
    ['um dado da fonte', (c) => { Object.assign(c.fonte, { impedancia: 4 }); }, 'fonte do curto-circuito (impedância)'],
    ['dois dados da fonte', (c) => { Object.assign(c.fonte, { potencia: 225, potenciaDeCurto: null }); }, 'fonte do curto-circuito (potência e potência de curto-circuito da média tensão)'],
    ['o cabo da fonte', (c) => { Object.assign((c.fonte as Solto).cabo, { comprimento: 6 }); }, 'fonte do curto-circuito (cabo até a origem)'],
    ['o tipo da fonte', (c) => { c.fonte = CORRENTE; }, 'tipo de fonte do curto-circuito'],
    ['a capacidade de uma linha', (c) => { c.disjuntores[1].capacidades[1].ka = 19; }, 'linha de disjuntores “Linha B” (capacidades de interrupção)'],
    ['o I²t e o nome de uma linha', (c) => { c.disjuntores[1].correntes[0].energia!.pontos[0].i2t = 16000; c.disjuntores[1].nome = 'Linha C'; }, 'linha de disjuntores “Linha C” (nome e faixas de corrente)'],
    ['a fonte do I²t', (c) => { c.disjuntores[1].correntes[0].energia!.fonte = 'Curva X'; }, 'linha de disjuntores “Linha B” (faixas de corrente)'],
    ['linha incluída', (c) => { c.disjuntores.push({ ...structuredClone(c.disjuntores[0]), id: 'l3', nome: '' }); }, 'linha de disjuntores “sem nome” (incluída)'],
    ['linha excluída', (c) => { c.disjuntores.shift(); }, 'linha de disjuntores “Linha A” (excluída)'],
    ['a ordem das linhas', (c) => { c.disjuntores.reverse(); }, 'ordem das linhas de disjuntores'],
    ['desligado', (c) => { c.ligado = false; }, 'verificação de curto-circuito (desligada)'],
  ];
  test.each(doProjeto)('%s: dito no projeto, e desfazer cala', (_, mudar, texto) => {
    const e = emitir(semEmissao());
    const antes = structuredClone(e.projeto);
    mudar(curto(e), e.projeto);
    expect(ditos(e, null)).toContain(texto);
    e.projeto = antes;
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
  });

  test('ligado depois da emissão: dito uma vez, sem uma lista de linhas', () => {
    const e = emitir(semEmissao((p) => { p.curto!.ligado = false; }));
    curto(e).fonte = CORRENTE;
    expect(detalharDivergenciasQuadros(e)).toEqual([]);
    curto(e).ligado = true;
    expect(detalharDivergenciasQuadros(e)).toMatchObject([{ alvoId: null, curto: ['verificação de curto-circuito (ligada)'] }]);
  });

  test.each<[string, string, (c: Curto) => void, string[]]>([
    ['a escolha da linha', 'c2', (c) => { delete c.particulares.c2.linhaId; }, ['escolha da linha de disjuntores']],
    ['a capacidade própria', 'c2', (c) => { c.particulares.c2.capacidade = { ka: 12, tensao: 380 }; }, ['capacidade de interrupção própria']],
    ['o disparo próprio', 'c3:secundario', (c) => { c.particulares['c3:secundario'].disparo = 210; }, ['corrente de disparo própria']],
    ['o I²t próprio', 'c3:secundario', (c) => { c.particulares['c3:secundario'].energia!.i2t = 1; }, ['I²t próprio']],
    ['a referência da conferência', 'c1', (c) => { c.particulares.c1.conferido!.referencia = 'outra'; }, ['conferência no catálogo']],
    ['a conferência retirada', 'c1', (c) => { delete c.particulares.c1.conferido; }, ['conferência no catálogo (retirada)']],
    ['a conferência feita', 'c2', (c) => { c.particulares.c2.conferido = structuredClone(c.particulares.c1.conferido!); }, ['conferência no catálogo (feita)']],
    ['a capacidade do geral', 'QD1:geral', (c) => { c.particulares['QD1:geral'].capacidade!.ka = 14; }, ['capacidade de interrupção própria']],
  ])('%s: dito no disjuntor, e só nele', (_, alvo, mudar, textos) => {
    const e = emitir(semEmissao());
    mudar(curto(e));
    expect(ditos(e, alvo).slice().sort()).toEqual(textos.slice().sort());
    expect(detalharDivergenciasQuadros(e).filter((d) => d.curto?.length).map((d) => d.alvoId)).toEqual([alvo]);
  });

  test('a fonte mais forte muda a Ik e reprova os disjuntores: cada um diz o seu', () => {
    const e = emitir(semEmissao());
    curto(e).fonte = { modo: 'corrente', maxima: 40, minima: 4 };
    const d = detalharDivergenciasQuadros(e);
    const de = (alvo: string | null) => d.find((x) => x.alvoId === alvo)!;
    expect(de(null)).toMatchObject({ curto: ['tipo de fonte do curto-circuito', 'Ik máxima na origem'], situacao: { emitida: true, atual: false } });
    expect(de('QD1').curto).toContain('Ik máxima no quadro');
    expect(de('c1')).toMatchObject({ situacao: { atual: false }, curto: expect.arrayContaining(['Ik máxima no disjuntor', 'Ik mínima no fim da linha', 'resultado da interrupção']) });
    expect(de('c1').curto).not.toContain('conferência no catálogo');
    curto(e).particulares['QD1:geral'].capacidade!.ka = 1;
    expect(detalharDivergenciasQuadros(e).find((x) => x.alvoId === 'QD1:geral')).toMatchObject({
      nome: 'QD1, disjuntor geral', presenca: 'mantido', situacao: { emitida: true, atual: false },
    });
  });

  test('circuito e quadro excluídos ou incluídos: só isso é dito deles', () => {
    const e = emitir(semEmissao());
    e.projeto.circuitos.splice(1, 1);
    e.projeto.quadros.splice(1, 1);
    const fora = detalharDivergenciasQuadros(e).filter((d) => ['c2', 'QD1', 'QD1:geral'].includes(d.alvoId!));
    expect(fora.map((d) => [d.alvoId, d.presenca, d.curto])).toEqual([['QD1', 'excluido', undefined], ['c2', 'excluido', undefined]]);
  });

  test('disjuntor geral retirado e linha que ficou só com reservas', () => {
    const e = emitir(semEmissao());
    e.projeto.quadros[1].geral = null;
    expect(ditos(e, 'QD1:geral')).toEqual(['verificações de curto-circuito (retiradas)']);
    e.projeto.circuitos[0].cargas = [carga({ reserva: true })];
    expect(ditos(e, 'c1')).toEqual(['verificações de curto-circuito (retiradas)']);
  });
});

describe('fonte estimada ou de tabela', () => {
  const VAZIA: FonteDeCurto = { modo: 'transformador', potencia: null, impedancia: null, perdasVazio: null, perdasTotais: null, potenciaDeCurto: null, cabo: null };
  const comFonte = (dados: object) => semEmissao((p) => { p.curto!.fonte = { ...FONTE_AUTOMATICA, ...dados } as FonteDeCurto; });

  test.each<[string, object]>([
    ['automática', {}], ['da rua', { alimenta: 'rua', tipo: undefined }], ['a seco, com a potência escolhida', { tipo: 'seco', automatica: undefined, potencia: 300 }],
    ['digitada', { automatica: undefined, deTabela: undefined, potencia: 150, impedancia: 3.5 }],
  ])('%s: versão 11, e a ida e volta não muda nada nem diverge da emissão', async (_, dados) => {
    const e = emitir(comFonte(dados));
    await salvarEstudo(e);
    const salvo = (await abrirEstudo(e.id)) as EstudoQuadros;
    const texto = exportarEstudo(salvo);
    expect(JSON.parse(texto).versao).toBe(11);
    await banco.estudos.clear();
    await importar(ler(texto), 'substituir');
    const lido = (await abrirEstudo(e.id)) as EstudoQuadros;
    const doCurto = (x: EstudoQuadros) => JSON.stringify([x.projeto.curto, x.emissoes.map((y) => y.curto)]);
    expect(doCurto(lido)).toBe(doCurto(e));
    expect(detalharDivergenciasQuadros(lido)).toEqual([]);
    expect(calcularComRascunhos(lido.projeto, {})).toEqual(calcularComRascunhos(e.projeto, {}));
  });

  test('versão 11 só com um dos campos novos, no projeto ou só no emitido', () => {
    const de = (dados: object) => versaoMinima(semEmissao((p) => { p.curto!.fonte = { ...VAZIA, ...dados } as FonteDeCurto; }));
    expect([de({}), de({ alimenta: 'proprio' }), de({ tipo: 'oleo' }), de({ automatica: true }), de({ deTabela: true })]).toEqual([10, 11, 11, 11, 11]);
    const e = emitir(comFonte({}));
    delete e.projeto.curto;
    expect(versaoMinima(e)).toBe(11);
  });

  test('a fonte vazia de antes abre automática, com o banco e a revisão emitida como estavam; a digitada fica', async () => {
    const e = emitir(semEmissao((p) => { p.curto!.fonte = { ...VAZIA }; }));
    await salvarEstudo(e);
    const guardado = await banco.estudos.get(e.id) as EstudoQuadros;
    const aberto = (await abrirEstudo(e.id)) as EstudoQuadros;
    expect(curto(aberto).fonte).toEqual({ ...FONTE_AUTOMATICA, alimenta: 'rua' }); // a origem é o ponto de entrega
    expect(aberto.emissoes).toEqual(guardado.emissoes);
    expect(await banco.estudos.get(e.id)).toEqual(guardado);
    expect(ditos(aberto, null)[0]).toBe('fonte do curto-circuito (quem alimenta a instalação, potência estimada pela demanda e impedância e perdas de tabela)');
    await expect(salvarEstudo({ ...aberto, cliente: 'x' }, [marcaDe(aberto)])).resolves.toBeTruthy();
    const digitado = semEmissao();
    await banco.estudos.put(digitado);
    expect(await abrirEstudo(digitado.id)).toEqual(digitado);
  });

  test('o que mudou desde a emissão: os valores digitados no lugar dos estimados; próprio e a óleo valem o mesmo que ausentes', () => {
    const e = emitir(comFonte({}));
    curto(e).fonte = { ...VAZIA, potencia: 150, impedancia: 3.5, perdasVazio: 245, perdasTotais: 1500 };
    expect(ditos(e, null)[0]).toBe('fonte do curto-circuito (potência estimada pela demanda, impedância e perdas de tabela, potência, impedância, perdas em vazio e perdas totais)');
    curto(e).fonte = { ...FONTE_AUTOMATICA, tipo: 'seco' };
    expect(ditos(e, null)[0]).toBe('fonte do curto-circuito (tipo do transformador)');
  });

  test.each<[string, object]>([
    ['quem alimenta a instalação (', { alimenta: 'vizinho' }], ['tipo do transformador (', { tipo: 'gás' }], ['potência estimada pela demanda (', { automatica: false }],
    ['impedância e perdas de tabela (', { deTabela: 1 }], ['potência (fica em branco com a potência estimada', { potencia: 150 }], ['impedância (fica em branco com os valores de tabela', { impedancia: 3.5 }],
    ['perdas totais (fica em branco com os valores de tabela', { perdasTotais: 1 }], ['tipo do transformador (o transformador da rua é a óleo', { alimenta: 'rua', tipo: 'seco' }],
  ])('malformado: %s', async (onde, dados) => {
    const e = comFonte(dados);
    await expect(salvarEstudo(e)).rejects.toThrow(`curto-circuito, fonte: ${onde}`);
    expect(lerArquivo(arquivo(e, 11))).toMatchObject({ ok: false, mensagem: expect.stringContaining(`curto-circuito, fonte: ${onde}`) });
  });
});
