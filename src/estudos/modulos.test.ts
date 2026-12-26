import { novoCircuito, novoProjeto } from '../modulos/quadros/projeto';
import { calcularProjeto } from '../modulos/quadros/calculo';
import { carga, circuito, corfio, estudoQuadros, projeto, quadro } from '../testes/quadros';
import { estudo as estudoQueda } from '../testes/dados';
import { lerArquivo } from './arquivo';
import { banco } from './banco';
import { abrirEstudo, EstudoMaisNovo, legivel, listarEstudos, novoEstudoQuadros, salvarEstudo } from './estudos';
import { detalharDivergenciasQuadros } from './emissaoQuadros';
import { estudo, versaoMinima } from './modulos';
import { ValorInvalido } from './validacao';
import type { EstudoQuadros } from './tipos';

beforeEach(() => Promise.all(banco.tables.map((t) => t.clear())));

const com = (mudar: (e: any) => void): EstudoQuadros => {
  const e = estudoQuadros();
  mudar(e);
  return e;
};
const mensagem = (e: unknown) => {
  const r = lerArquivo(JSON.stringify({ formato: 'ferramentas-eng', versao: 3, tipo: 'estudo', estudo: e }));
  return r.ok ? 'aceito' : r.mensagem;
};

const recusado = (e: unknown) => {
  try {
    estudo(e, '');
    return 'aceito';
  } catch (erro) {
    if (!(erro instanceof ValorInvalido)) throw erro;
    return [erro.caminho, erro.motivo];
  }
};

test('novoEstudoQuadros cria um estudo que se grava e reabre, com um quadro e a cópia dos cabos', async () => {
  const e = novoEstudoQuadros(corfio);
  expect(e).toMatchObject({ modulo: 'quadros', revisao: '00', rascunhos: {}, emissoes: [], projeto: { quadros: [{ nome: 'QDG' }] } });
  expect(e.projeto.cabos.length).toBeGreaterThan(0);
  const salvo = await salvarEstudo(e);
  expect(await abrirEstudo(e.id)).toEqual(salvo);
  expect((await listarEstudos()).map((x) => x.nome)).toEqual(['Novo projeto de quadros']);
  expect(await abrirEstudo((await salvarEstudo(novoEstudoQuadros([]))).id)).toBeTruthy(); // catálogo vazio
});

test('grava, reabre e regrava sem perder nenhum campo', async () => {
  const salvo = await salvarEstudo(estudoQuadros());
  const { alteradoEm: _, versaoApp: __, ...resto } = (await abrirEstudo('quadros-1'))!;
  expect(estudoQuadros()).toMatchObject(resto);
  expect(resto).toMatchObject({ projeto: estudoQuadros().projeto, rascunhos: estudoQuadros().rascunhos });
  await expect(salvarEstudo(salvo)).resolves.toBeTruthy();
});

describe('incompleto não é danificado: grava, reabre e passa por arquivo como está', () => {
  test.each<[string, (e: any) => void]>([
    ['projeto recém-criado com um circuito novo', (e) => {
      e.projeto = novoProjeto(corfio);
      e.projeto.circuitos = [novoCircuito(e.projeto, e.projeto.quadros[0].id)];
    }],
    ['comprimento por preencher', (e) => { e.projeto.circuitos[0].trecho.comprimento = null; }],
    ['nomes vazios', (e) => { e.nome = ''; e.projeto.quadros[0].nome = ''; e.projeto.circuitos[0].nome = ''; e.projeto.circuitos[0].numero = ''; }],
    ['sem cargas nem fases', (e) => { e.projeto.circuitos[0].cargas = []; e.projeto.circuitos[0].fases = []; }],
    ['fases repetidas', (e) => { e.projeto.circuitos[0].fases = ['A', 'A']; }],
    ['potência zero, negativa e fp fora da faixa', (e) => {
      Object.assign(e.projeto.circuitos[0].cargas[0], { potencia: 0, quantidade: -1, fp: 7 });
    }],
    ['cv que não está na tabela', (e) => { e.projeto.circuitos[0].cargas[0].cv = '999'; }],
    ['sem eletroduto, sem número de circuitos, sem cabo', (e) => {
      Object.assign(e.projeto.circuitos[0].trecho, { eletroduto: '', circuitosInformados: null, origemCabo: '' });
    }],
    ['tensões que não combinam', (e) => { e.projeto.tensaoLinha = 0; e.projeto.tensaoFase = -127; }],
    ['sem disjuntores nem cabos', (e) => { e.projeto.disjuntores = []; e.projeto.cabos = []; }],
    ['fator sem motivo e fora da faixa', (e) => { e.projeto.ajustes.d1 = { fator: 3, motivo: '', daTabela: null }; }],
    ['ajuste opcional presente e indefinido', (e) => { e.projeto.quadros[1].ajuste = undefined; }],
    ['fator de quadro sem motivo, e o campo indefinido', (e) => {
      e.projeto.quadros[1].ajustes = { d1: { fator: 3, motivo: '', daTabela: null } };
      e.projeto.quadros[2].ajustes = undefined;
    }],
    ['fator alterado que voltou ao da tabela, com a chave ainda lá', (e) => { e.projeto.ajustes.d2 = undefined; }],
    ['método de instalação por escolher', (e) => {
      e.projeto.circuitos[0].trecho.instalacao.metodo = '';
      e.projeto.quadros[0].alimentador.instalacao.metodo = '';
    }],
    ['rascunho de alvo já excluído', (e) => { e.rascunhos.sumiu = { potencia: 'abc' }; }],
  ])('%s', async (_, mudar) => {
    const e = com(mudar);
    await salvarEstudo(e);
    const reaberto = (await abrirEstudo(e.id)) as EstudoQuadros;
    expect(reaberto.projeto).toEqual(e.projeto);
    expect(reaberto.rascunhos).toEqual(e.rascunhos);
    expect(mensagem(e)).toBe('aceito');
    expect(() => calcularProjeto(reaberto.projeto)).not.toThrow();
  });
});

describe('forma errada é dano: o arquivo é recusado, não se grava e não se abre', () => {
  const P = 'projeto';
  const C = `${P}.circuitos[0]`;
  const casos: [string, (e: any) => void][] = [
    ['modulo', (e) => { e.modulo = 7; }],
    ['nome', (e) => { e.nome = null; }],
    [P, (e) => { e.projeto = []; }],
    [`${P}.origem`, (e) => { e.projeto.origem = 'usina'; }],
    [`${P}.atividade`, (e) => { e.projeto.atividade = 'toString'; }],
    [`${P}.tensaoLinha`, (e) => { e.projeto.tensaoLinha = '220'; }],
    [`${P}.quedaInicialPct`, (e) => { e.projeto.quedaInicialPct = null; }],
    [`${P}.desprezarLeves`, (e) => { e.projeto.desprezarLeves = 1; }],
    [`${P}.ajustes`, (e) => { e.projeto.ajustes = []; }],
    [`${P}.ajustes.d1.fator`, (e) => { e.projeto.ajustes.d1.fator = '0,9'; }],
    [`${P}.ajustes.d1.daTabela`, (e) => { delete e.projeto.ajustes.d1.daTabela; }],
    ...['quadros', 'circuitos', 'aDistribuir', 'disjuntores', 'cabos'].map((lista): [string, (e: any) => void] =>
      [`${P}.${lista}`, (e) => { e.projeto[lista] = {}; }]),
    [`${P}.disjuntores[0]`, (e) => { e.projeto.disjuntores[0] = null; }],
    [`${P}.cabos[0].material`, (e) => { e.projeto.cabos[0].material = 'ouro'; }],
    [`${P}.quadros[0].id`, (e) => { e.projeto.quadros[0].id = ''; }],
    [`${P}.quadros[0].local`, (e) => { delete e.projeto.quadros[0].local; }],
    [`${P}.quadros[0].paiId`, (e) => { delete e.projeto.quadros[0].paiId; }],
    [`${P}.quadros[0].reservaPct`, (e) => { e.projeto.quadros[0].reservaPct = null; }],
    [`${P}.quadros[1].ajuste`, (e) => { e.projeto.quadros[1].ajuste = null; }],
    [`${P}.quadros[1].ajustes`, (e) => { e.projeto.quadros[1].ajustes = null; }],
    [`${P}.quadros[1].ajustes.d1.motivo`, (e) => { delete e.projeto.quadros[1].ajustes.d1.motivo; }],
    [`${P}.fatoresSoNoTotal`, (e) => { e.projeto.fatoresSoNoTotal = 'sim'; }],
    [`${P}.semMedidor`, (e) => { e.projeto.semMedidor = false; }],
    [`${P}.quadros[1].unifilar`, (e) => { e.projeto.quadros[1].unifilar = null; }],
    [`${P}.quadros[1].unifilar.barramento`, (e) => { e.projeto.quadros[1].unifilar.barramento = '125'; }],
    [`${P}.quadros[1].unifilar.reservas`, (e) => { delete e.projeto.quadros[1].unifilar.reservas; }],
    [`${P}.quadros[1].unifilar.entrada`, (e) => { e.projeto.quadros[1].unifilar.entrada = null; }],
    [`${P}.quadros[1].unifilar.dps.classe`, (e) => { e.projeto.quadros[1].unifilar.dps.classe = 'IV'; }],
    [`${P}.quadros[1].unifilar.dps.tensao`, (e) => { e.projeto.quadros[1].unifilar.dps.tensao = '275'; }],
    [`${C}.observacao`, (e) => { e.projeto.circuitos[0].observacao = 1; }],
    [`${P}.quadros[0].alimentador`, (e) => { e.projeto.quadros[0].alimentador = null; }],
    [`${C}.numero`, (e) => { e.projeto.circuitos[0].numero = 1; }],
    [`${C}.uso`, (e) => { e.projeto.circuitos[0].uso = 'misto'; }],
    [`${C}.fases[1]`, (e) => { e.projeto.circuitos[0].fases[1] = 'R'; }],
    [`${C}.fases`, (e) => { e.projeto.circuitos[0].fases = 'ABC'; }],
    [`${C}.comNeutro`, (e) => { e.projeto.circuitos[0].comNeutro = 'sim'; }],
    [`${C}.cargas`, (e) => { e.projeto.circuitos[0].cargas = null; }],
    [`${C}.cargas[0].tipo`, (e) => { e.projeto.circuitos[0].cargas[0].tipo = 'constructor'; }],
    [`${C}.cargas[0].unidade`, (e) => { e.projeto.circuitos[0].cargas[0].unidade = 'kW'; }],
    [`${C}.cargas[0].potencia`, (e) => { e.projeto.circuitos[0].cargas[0].potencia = true; }],
    [`${C}.cargas[0].cv`, (e) => { e.projeto.circuitos[0].cargas[0].cv = 5; }],
    [`${C}.cargas[0].reserva`, (e) => { delete e.projeto.circuitos[0].cargas[0].reserva; }],
    [`${P}.aDistribuir[0].fp`, (e) => { e.projeto.aDistribuir[0].fp = null; }],
    ...([
      ['origemCabo', null], ['arranjo', 3], ['comprimento', '10'], ['condutoresPorFase', null], ['tempCondutor', '70'],
      ['secao', 'automática'], ['disjuntor', false], ['curva', 'E'], ['tipoDisjuntor', 1], ['eletroduto', null],
      ['circuitosInformados', '1'], ['paralelosConferidos', undefined], ['neutroCarregado', 0], ['neutroReduzido', null],
    ] as const).map(([campo, valor]): [string, (e: any) => void] =>
      [`${C}.trecho.${campo}`, (e) => { e.projeto.circuitos[0].trecho[campo] = valor; }]),
    ...([
      ['metodo', '999'], ['tipoCabo', 'bipolar'], ['classe', 75], ['agrupamento', 'x'], ['temperatura', null],
      ['resistividadeSolo', 'x'], ['disposicao', 'x'], ['distancia', '2,0'],
    ] as const).map(([campo, valor]): [string, (e: any) => void] =>
      [`${C}.trecho.instalacao.${campo}`, (e) => { e.projeto.circuitos[0].trecho.instalacao[campo] = valor; }]),
    ['rascunhos', (e) => { delete e.rascunhos; }],
    ['rascunhos.c2', (e) => { e.rascunhos.c2 = 'x'; }],
    ['rascunhos.c2.comprimento', (e) => { e.rascunhos.c2.comprimento = 12; }],
    ['emissoes[0].atende', (e) => { delete e.emissoes[0].atende; }],
    ['emissoes[0].demandaKva', (e) => { e.emissoes[0].demandaKva = null; }],
    ['emissoes[0].resultados[0].iz', (e) => { e.emissoes[0].resultados[0].iz = '89'; }],
  ];

  test.each(casos)('%s', async (caminho, mudar) => {
    const ruim = com(mudar);
    expect(recusado(ruim)).toEqual([caminho, 'valor inválido']);
    // Dito como na tela: nenhum nome de campo do código, nem índice entre colchetes.
    if (caminho !== 'modulo') {
      expect(mensagem(ruim)).toMatch(/^O arquivo está danificado: estudo “[^”]+”, .+ \(valor inválido\)\.$/);
      expect(mensagem(ruim)).not.toMatch(/[a-z][A-Z]|\[|projeto\.|undefined/);
    }
    await banco.estudos.put(ruim);
    await expect(abrirEstudo('quadros-1')).rejects.toThrow(EstudoMaisNovo);
    await expect(salvarEstudo(estudoQuadros())).rejects.toThrow(EstudoMaisNovo);
    expect(await banco.estudos.toArray()).toEqual([ruim]);
  });

  const arvore: [string, string, string, (e: any) => void][] = [
    ['nenhum quadro', 'nenhum quadro', 'quadros', (e) => { e.projeto.quadros = []; }],
    ['quadro repetido', 'identificação repetida', 'quadros[1].id', (e) => { e.projeto.quadros[1].id = 'QDG'; }],
    ['circuito com o id de um quadro', 'identificação repetida', 'circuitos[1].id', (e) => { e.projeto.circuitos[1].id = 'QD1'; }],
    ['carga repetida em outro circuito', 'identificação repetida', 'circuitos[1].cargas[0].id', (e) => { e.projeto.circuitos[1].cargas[0].id = 'k1'; }],
    ['carga a distribuir com o id de outra', 'identificação repetida', 'aDistribuir[0].id', (e) => { e.projeto.aDistribuir[0].id = 'k1'; }],
    ['pai que não existe', 'ligação a um quadro que não existe', 'quadros[1].paiId', (e) => { e.projeto.quadros[1].paiId = 'x'; }],
    ['pai que é um circuito', 'ligação a um quadro que não existe', 'quadros[1].paiId', (e) => { e.projeto.quadros[1].paiId = 'c1'; }],
    ['circuito sem quadro', 'ligação a um quadro que não existe', 'circuitos[0].quadroId', (e) => { e.projeto.circuitos[0].quadroId = 'x'; }],
    ['A → B → A', 'ligados em círculo', 'quadros', (e) => { e.projeto.quadros[1].paiId = 'QD2'; }],
    ['quadro ligado a si mesmo', 'ligados em círculo', 'quadros', (e) => { e.projeto.quadros[0].paiId = 'QDG'; }],
  ];
  test.each(arvore)('%s', async (_, motivo, caminho, mudar) => {
    const ruim = com(mudar);
    expect(recusado(ruim)).toEqual([`projeto.${caminho}`, motivo]);
    expect(mensagem(ruim)).toContain(`(${motivo}).`);
    await expect(salvarEstudo(ruim)).rejects.toThrow(motivo);
    expect(await banco.estudos.count()).toBe(0);
  });

  test.each([NaN, Infinity])('número %s não se grava, e a mensagem diz onde', async (valor) => {
    await salvarEstudo(estudoQuadros());
    const antes = await banco.estudos.toArray();
    const ruim = com((e) => { e.projeto.circuitos[1].cargas[0].potencia = valor; });
    await expect(salvarEstudo(ruim)).rejects.toThrow(new Error('Não foi possível salvar. Confira o estudo “Galpão de exemplo”, '
      + 'circuito 1 “c2”, carga 1: potência (valor inválido).'));
    expect(await banco.estudos.toArray()).toEqual(antes);
  });
});

test.each<[string, (e: any) => void]>([
  ['no trecho', (e) => { e.projeto.quadros[0].alimentador.curto = 5; }],
  ['na carga', (e) => { e.projeto.circuitos[0].cargas[0].partida = 'direta'; }],
  ['no projeto', (e) => { e.projeto.curtoCircuito = {}; }],
])('campo de um app mais novo %s: não abre, não é regravado e não conta como legível', async (_, mudar) => {
  const novo = com(mudar);
  await banco.estudos.put(novo);
  await expect(abrirEstudo('quadros-1')).rejects.toThrow(/versão mais nova do app e não pode/);
  await expect(salvarEstudo(estudoQuadros())).rejects.toThrow(EstudoMaisNovo);
  expect(await banco.estudos.toArray()).toEqual([novo]);
  expect(legivel(novo)).toBe(false);
});

test('o registro responde pelos dois tipos', () => {
  expect([versaoMinima(estudoQueda()), versaoMinima(estudoQuadros())]).toEqual([1, 5]);
  expect(detalharDivergenciasQuadros(estudoQuadros({ emissoes: [] }))).toEqual([]);
  expect(detalharDivergenciasQuadros(estudoQuadros()).map((d) => d.alvoId)).toContain('c1'); // não estava na emissão
});

// Se fosse gravado assim, o próprio app o recusaria depois como de uma versão mais nova.
test('campo a mais no estudo em edição não é gravado: o estudo continua abrindo e sendo regravado', async () => {
  const e = com((x) => {
    x.projeto.circuitos[0].trecho.instalacao.circuitos = 3;
    x.projeto.cabos[0].campoDoCatalogo = 1;
  });
  const salvo = await salvarEstudo(e);
  expect(salvo.projeto).toEqual(estudoQuadros().projeto);
  expect(await abrirEstudo(e.id)).toEqual(salvo);
  await expect(salvarEstudo(e)).resolves.toBeTruthy();
});

test('método de instalação por escolher é pendência no cálculo, nunca ATENDE', () => {
  const calculado = (metodo: string) => calcularProjeto(projeto({
    circuitos: [circuito('c', 'QDG', 'A', [carga()], {
      trecho: { instalacao: { ...quadro('QDG').alimentador.instalacao, metodo } },
    })],
  }));
  expect(calculado('7').atende).toBe(true);
  const r = calculado('');
  expect(r.atende).toBe(false);
  expect(r.circuitos.c).toMatchObject({ dimensionado: null, pendencias: ['Escolha o método de instalação da Tabela 33.'] });
});

test.each<[string, (e: any) => void]>([
  ['circuito 3 “Chuveiro”, carga 1: potência', (e) => {
    Object.assign(e.projeto.circuitos[0], { numero: '3', nome: 'Chuveiro' });
    e.projeto.circuitos[0].cargas[0].potencia = '1';
  }],
  ['circuito 1: eletroduto', (e) => { Object.assign(e.projeto.circuitos[0], { numero: '', nome: '' }).trecho.eletroduto = null; }],
  ['quadro 2 “QD1”, alimentador: método de instalação', (e) => { e.projeto.quadros[1].alimentador.instalacao.metodo = 'x'; }],
  ['quadro 2 “QD1”: quadro de origem', (e) => { e.projeto.quadros[1].paiId = 'x'; }],
  ['quadro 2 “QD1”: classe do DPS', (e) => { e.projeto.quadros[1].unifilar.dps.classe = 'x'; }],
  ['quadro 2 “QD1”: corrente do barramento', (e) => { e.projeto.quadros[1].unifilar.barramento = 'x'; }],
  ['circuito 1 “c1”: observação no unifilar', (e) => { e.projeto.circuitos[0].observacao = 7; }],
  ['carga a distribuir 1: fator de potência', (e) => { e.projeto.aDistribuir[0].fp = null; }],
  ['cliente', (e) => { e.cliente = null; }],
])('a mensagem diz onde: %s', (onde, mudar) => {
  expect(mensagem(com(mudar))).toContain(`estudo “Galpão de exemplo”, ${onde} (`);
});
