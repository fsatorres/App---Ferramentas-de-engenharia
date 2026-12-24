import { gerarWord } from '../../relatorio/modelo';
import { cabo, comInstalacao, entrada, estudo, familia, instalacao } from '../../testes/dados';
import { abrirDocx } from '../../testes/word';
import type { Entrada } from './calculo';
import { avisoDaAmpacidade, conclusaoSugerida, montarConteudo, objetivoSugerido, OBJETIVO_SUGERIDO, resumoDosResultados } from './relatorio';

const SO_QUEDA = 'Verificação restrita ao critério de queda de tensão. Verifique ampacidade e proteção.';
const NAO_VERIFICADOS = 'Não foram verificados proteção, curto-circuito e seção mínima por tipo de circuito.';

const base = (...entradas: Entrada[]) => estudo({
  cenarios: entradas.map((e, i) => ({ id: `c${i}`, nome: ['A', 'B', 'C', 'D'][i], entrada: e, rascunho: null })),
  textos: { objetivo: '', conclusao: '' }, emissoes: [], art: '',
});
type Conteudo = ReturnType<typeof montarConteudo>;
const linha = (t: Conteudo['dados'][number], nome: string) => t.linhas.find((l) => l[0] === nome)?.slice(1);
const topicos = (c: Conteudo) => [...c.normas, ...c.premissas].join('\n');
const tudo = (c: Conteudo) => JSON.stringify(c);
const vezes = (texto: string, trecho: string) => texto.split(trecho).length - 1;

const enterrado = (circuitos: number, resistividadeSolo = 2.5) => comInstalacao({
  carga: { tipo: 'corrente', a: 5 },
  instalacao: instalacao({
    metodo: '63', tipoCabo: 'unipolar', agrupamento: 'diretamente-enterrados', distancia: 'nula', circuitos,
    temperatura: 20, resistividadeSolo,
  }),
});
const quatroCarregados = comInstalacao({
  sistema: 'tri', tensao: 380, carga: { tipo: 'corrente', a: 10 },
  instalacao: instalacao({ condutoresCarregados: 4, circuitos: 1 }),
});
const misto = () => base(entrada({ cabo: familia[4], carga: { tipo: 'corrente', a: 10 } }),
  comInstalacao({ cabo: familia[4] }), enterrado(8), quatroCarregados);

describe('um cenário com instalação: 4000 W, 2,5 mm², 15 circuitos', () => {
  const e = base(comInstalacao({ comprimento: 20 }));
  const c = montarConteudo(e, [], familia);

  test('título e objetivo citam a ampacidade', () => {
    expect(c.titulo).toBe('Queda de tensão e ampacidade em baixa tensão');
    expect(c.objetivo).toBe(objetivoSugerido(e));
    expect(c.objetivo).toContain('ampacidade');
    expect(objetivoSugerido(base(entrada()))).toBe(OBJETIVO_SUGERIDO);
    expect(objetivoSugerido(misto())).toContain('nos cenários com a instalação informada');
  });

  test('normas: só as tabelas usadas', () => {
    expect(c.normas).toContain('Ampacidade: ABNT NBR 5410:2004, Tabelas 33, 36, 40 e 42');
    expect(tudo(c)).not.toMatch(/Prysmian|IEC/);
  });

  test('premissas: temperatura, agrupamento e critérios', () => {
    expect(c.premissas).toContain('Temperatura ambiente: 30 °C (cenário 1)');
    expect(c.premissas).toContain('Agrupamento: Mesmo eletroduto ou feixe, 15 circuitos no total (cenário 1)');
    expect(c.premissas.join('\n')).toMatch(/sem interpolar/);
    expect(c.premissas.join('\n')).not.toMatch(/solo|neutro carregado, usa|Ampacidade não verificada/);
  });

  test('tabela "Instalação", com o rótulo ou a descrição importada', () => {
    const t = c.dados[1];
    expect(t.titulo).toBe('Instalação');
    expect(t.colunas).toEqual(['Dado', '1 – A']);
    expect(Object.fromEntries(t.linhas)).toEqual({
      'Método (Tabela 33)': '7', 'Descrição do método': 'Eletroduto embutido em alvenaria (descrição resumida)', 'Método de referência': 'B1',
      'Tipo de cabo': 'Condutor isolado', 'Classe da isolação': '70 °C', 'Condutores carregados': '2',
      'Agrupamento': 'Mesmo eletroduto ou feixe', 'Circuitos agrupados (contando este)': '15',
      'Temperatura': '30 °C (ambiente)',
    });
    const importada = montarConteudo(e, [], familia, { 7: 'Descrição inventada do sete', 8: 'Outra' });
    expect(linha(importada.dados[1], 'Descrição do método')).toEqual(['Descrição inventada do sete']);
    expect(linha(montarConteudo(e, [], familia, { 8: 'Outra' }).dados[1], 'Descrição do método'))
      .toEqual(['Eletroduto embutido em alvenaria (descrição resumida)']);
  });

  test('a memória mostra cada fator com a sua tabela, inclusive os iguais a 1', () => {
    const { passos, verificacao } = c.memoria[0];
    expect(passos.map((p) => p.titulo)).toContain('Fator de agrupamento');
    expect(verificacao).toContain('Itab = 24 A, capacidade da tabela (ABNT NBR 5410:2004, Tabela 36)');
    expect(verificacao).toContain('ft = 1,00, fator de temperatura (ABNT NBR 5410:2004, Tabela 40)');
    expect(verificacao).toContain('fa = 0,45, fator de agrupamento (ABNT NBR 5410:2004, Tabela 42, linha 1)');
    expect(verificacao).toContain('Situação da queda de tensão: ATENDE.');
    expect(verificacao).toContain('corrente de projeto de 19,76 A; capacidade de condução corrigida (Iz) de 10,80 A. '
      + 'Situação da ampacidade: NÃO ATENDE.');
    expect(verificacao).toContain('Situação geral: NÃO ATENDE (ampacidade).');
  });

  test('resultados: situação por critério, geral e seção mínima com o critério', () => {
    const t = c.resultados[0];
    expect(linha(t, 'Corrente')).toEqual(['19,76 A']);
    expect(linha(t, 'Capacidade corrigida (Iz)')).toEqual(['10,80 A']);
    expect(linha(t, 'Situação da queda de tensão')).toEqual(['ATENDE']);
    expect(linha(t, 'Situação da ampacidade')).toEqual(['NÃO ATENDE']);
    expect(linha(t, 'Situação geral')).toEqual(['NÃO ATENDE (ampacidade)']);
    expect(linha(t, 'Seção mínima')).toEqual(['10 mm², definida pela ampacidade']);
    expect(linha(t, 'Situação')).toBeUndefined();
    expect(linha(t, 'Menor seção (só queda de tensão)')).toBeUndefined();
  });

  test('conclusão: uma frase por critério, a seção mínima e um só aviso', () => {
    expect(conclusaoSugerida(e, familia)).toBe(
      'No cenário A, a queda de tensão calculada é de 2,95%, inferior ou igual ao limite adotado de 4%. '
      + 'A corrente de projeto, de 19,76 A, é superior à capacidade de condução corrigida, de 10,80 A: não atende ao '
      + 'critério de ampacidade. A seção mínima pelos dois critérios é de 10 mm², definida pela ampacidade.',
    );
    expect(c.conclusao).toBe(`${conclusaoSugerida(e, familia)}\n${NAO_VERIFICADOS}`);
  });

  test('sem a família no catálogo, a seção mínima não é citada', () => {
    const sem = montarConteudo(e, []);
    expect(tudo(sem)).not.toMatch(/[Ss]eção mínima(?! por tipo)/);
  });

  test('a conclusão e o objetivo escritos valem como estão, com o aviso uma vez', () => {
    const escrito = (conclusao: string) =>
      montarConteudo({ ...e, textos: { objetivo: 'Meu objetivo', conclusao } }, [], familia);
    expect(escrito('Minha conclusão')).toMatchObject({
      objetivo: 'Meu objetivo', conclusao: `Minha conclusão\n${NAO_VERIFICADOS}`,
    });
    expect(escrito(`Ok. ${NAO_VERIFICADOS}`).conclusao).toBe(`Ok. ${NAO_VERIFICADOS}`);
  });

  test('o que a conclusão cita inclui a seção mínima', () => {
    expect(resumoDosResultados(e, familia)).not.toBe(resumoDosResultados(e, familia.slice(0, 4)));
    const semInstalacao = base(entrada());
    expect(resumoDosResultados(semInstalacao, familia)).toBe(resumoDosResultados(semInstalacao));
  });
});

describe('sem seção que sirva', () => {
  const texto = (e: Entrada, catalogo = familia) => {
    const c = montarConteudo(base(e), [], catalogo);
    const celula = linha(c.resultados[0], 'Seção mínima')![0];
    expect(c.conclusao).toContain(celula);
    return celula;
  };
  test('por um critério, pelos dois ou por nenhuma seção comum', () => {
    expect(texto(comInstalacao({ carga: { tipo: 'corrente', a: 500 }, comprimento: 1 })))
      .toBe('Nenhuma seção desta família atende ao critério de ampacidade.');
    expect(texto(comInstalacao({ carga: { tipo: 'corrente', a: 5 }, comprimento: 100000 })))
      .toBe('Nenhuma seção desta família atende ao critério de queda de tensão.');
    expect(texto(comInstalacao({ carga: { tipo: 'corrente', a: 500 }, comprimento: 100000 })))
      .toBe('Nenhuma seção desta família atende ao critério de queda de tensão nem ao de ampacidade.');
    const cruzado = [cabo({ ...familia[0], r: 5 }), cabo({ ...familia[4], r: 90 })];
    expect(texto(comInstalacao({
      carga: { tipo: 'corrente', a: 20 }, comprimento: 20, cabo: cruzado[0], instalacao: instalacao({ circuitos: 1 }),
    }), cruzado)).toBe('Nenhuma seção desta família atende aos dois critérios.');
  });
});

describe('quatro cenários, com e sem instalação', () => {
  const c = montarConteudo(misto(), [], familia);

  test('o que não foi verificado é dito, e a situação geral não promete mais', () => {
    const t = c.resultados[0];
    expect(linha(t, 'Capacidade corrigida (Iz)')).toEqual(['não verificada', '25,65 A', '12,47 A', '18,06 A']);
    expect(linha(t, 'Situação da ampacidade')).toEqual(['não verificada', 'ATENDE', 'ATENDE', 'ATENDE']);
    expect(linha(t, 'Situação geral')).toEqual(['ATENDE (só a queda foi verificada)', 'ATENDE', 'ATENDE', 'ATENDE']);
    expect(linha(t, 'Seção mínima')![0]).toMatch(/^[\d,]+ mm² \(só queda de tensão\)$/);
    expect(linha(c.dados[1], 'Método (Tabela 33)')).toEqual(['ampacidade não verificada', '7', '63', '7']);
    expect(linha(c.dados[1], 'Temperatura')).toEqual(['—', '30 °C (ambiente)', '20 °C (solo)', '30 °C (ambiente)']);
    expect(linha(c.dados[1], 'Resistividade térmica do solo')).toEqual(['—', '—', '2,5 K·m/W', '—']);
    expect(linha(c.dados[1], 'Condutores carregados')![3]).toBe('4 (com neutro carregado)');
    expect(c.premissas).toContain('Ampacidade não verificada, por falta dos dados da instalação (cenário 1)');
    expect(c.memoria[0].verificacao).toContain('Ampacidade não verificada.');
    expect(c.memoria[0].verificacao).not.toContain('Iz');
  });

  test('a conclusão leva os dois avisos, cada um uma vez', () => {
    const linhas = c.conclusao.split('\n');
    expect(linhas[0]).toMatch(/A ampacidade não foi verificada\.$/);
    expect(linhas.slice(4)).toEqual([`Sem verificação de ampacidade (cenário 1): ${SO_QUEDA}`, NAO_VERIFICADOS]);
    const escrita = montarConteudo({ ...misto(), textos: { objetivo: '', conclusao: 'Minha.' } }, [], familia);
    expect(escrita.conclusao.split('\n')).toEqual(['Minha.', ...linhas.slice(4)]);
    // O aviso antigo no texto não dispensa o que diz de quais cenários se fala.
    const antiga = montarConteudo({ ...misto(), textos: { objetivo: '', conclusao: `Minha. ${SO_QUEDA}` } }, [], familia);
    expect(antiga.conclusao.split('\n')).toEqual([`Minha. ${SO_QUEDA}`, ...linhas.slice(4)]);
  });

  test('o valor do guia é atribuído ao guia, e o aviso sai uma vez', () => {
    expect(c.normas).toContain('Ampacidade: ABNT NBR 5410:2004, Tabelas 33, 36, 40, 41 e 42; item 6.2.5.6.1');
    expect(c.normas).toContain(
      'Fator de agrupamento: Guia Prysmian BT Rev. 9, tabela 15, que cita a IEC 60364-5-52:2009 (cenário 3)');
    expect(vezes(tudo(c), 'vai até 6 circuitos')).toBe(1);
    expect(c.premissas.find((p) => p.includes('vai até 6 circuitos'))).toMatch(/^Atenção \(cenário 3\): /);
  });

  test('solo acima de 2,5 K·m/W em cabo direto: o fator 0,90 é do guia, e a Tabela 41 não é citada', () => {
    const n = montarConteudo(base(enterrado(3, 3)), [], familia).normas;
    expect(n).toContain('Ampacidade: ABNT NBR 5410:2004, Tabelas 33, 36, 40 e 44');
    expect(n).toContain(
      'Fator de resistividade do solo: Guia Prysmian BT Rev. 9, tabela 12, que cita a IEC 60364-5-52:2009 (cenário 1)');
  });

  test('nenhuma premissa contradiz o neutro carregado', () => {
    expect(c.premissas).toContain('Na queda de tensão, circuitos trifásicos considerados equilibrados.');
    expect(topicos(c)).toMatch(/4 condutores carregados.*0,86/);
    const bi = montarConteudo(base(comInstalacao({ instalacao: instalacao({ condutoresCarregados: 3 }) })), []);
    expect(topicos(bi)).not.toContain('sem neutro carregado');
    expect(topicos(bi)).toContain('Na queda de tensão, circuitos bifásicos considerados entre fases, sem corrente no neutro.');
  });
});

test('o aviso da classe de 90 °C chega ao documento uma vez', () => {
  const c = montarConteudo(base(comInstalacao({
    cabo: cabo({ isolacao: 'HEPR', secao: 10, r: 2 }), instalacao: instalacao({ classe: 90 }),
  })), []);
  expect(vezes(tudo(c), 'pode ficar subestimada')).toBe(1);
  expect(c.normas.join()).toContain('Tabelas 33, 37, 40 e 42');
});

test('métodos com faixa de V/De: a condição acompanha a descrição, e as letras são explicadas', () => {
  const c = montarConteudo(base(comInstalacao({ instalacao: instalacao({ metodo: '22-2', circuitos: 1 }) })), [], [],
    { 22: 'Descrição inventada' });
  expect(linha(c.dados[1], 'Método (Tabela 33)')).toEqual(['22']);
  expect(linha(c.dados[1], 'Descrição do método')).toEqual(['Descrição inventada (V ≥ 20 De)']);
  expect(c.premissas.join('\n')).toMatch(/De, o diâmetro externo do conduto/);
});

test('corrente e capacidade quase iguais saem com as mesmas casas em todo o documento', () => {
  const c = montarConteudo(base(comInstalacao({ carga: { tipo: 'potencia', w: 10.801 * 220 * 0.92, rendimento: 1 } })), [], familia);
  expect(linha(c.resultados[0], 'Corrente')).toEqual(['10,801 A']);
  expect(linha(c.resultados[0], 'Capacidade corrigida (Iz)')).toEqual(['10,800 A']);
  expect(c.conclusao).toContain('de 10,801 A, é superior à capacidade de condução corrigida, de 10,800 A');
  expect(c.memoria[0].verificacao).toContain('10,801 A; capacidade de condução corrigida (Iz) de 10,800 A');
  expect(c.memoria[0].passos[0]).toMatchObject({ titulo: 'Corrente de projeto', casas: 3 });
});

test('no Word: tabela, equações dos fatores sem repetição e o texto completo', async () => {
  const e = misto();
  const c = montarConteudo(e, [], familia, { 7: 'Descrição inventada & <curta>' });
  const d = await abrirDocx(await gerarWord(c, e, { responsavel: '', registro: '', logotipo: null }));
  expect(d.corrido).toContain('Descrição inventada & <curta>');
  expect(d.equacoes).toContain('Iz = Itab · ft · fa · fn');
  expect(d.equacoes).toContain('Iz = 18,06 A');
  const referencias = d.paragrafos.filter((p) => p.texto.startsWith('Referência:'));
  expect(referencias.some((p) => p.texto.startsWith('Referência: ABNT NBR 5410:2004: Tabela 33'))).toBe(true);
  expect(referencias.map((p) => p.texto).join()).not.toMatch(/atende|Corrente/i);
  expect(d.equacoes.filter((x) => x.startsWith('fn'))).toEqual(['fn = 0,86']);
  expect(vezes(d.corrido, NAO_VERIFICADOS)).toBe(1);
  expect(d.tabelas.some((t) => t[0][0] === 'Dado' && t[1][0] === 'Método (Tabela 33)')).toBe(true);
});

describe('condutores em paralelo', () => {
  const paralelos = comInstalacao({
    sistema: 'tri', tensao: 380, carga: { tipo: 'corrente', a: 100 }, condutoresPorFase: 2, cabo: familia[4],
    instalacao: instalacao({ condutoresCarregados: 3, circuitos: 2 }),
  });
  const c = montarConteudo(base(paralelos), [], familia);

  test('a seção mínima nunca sai sem o número de condutores por fase', () => {
    expect(linha(c.resultados[0], 'Capacidade corrigida (Iz)')).toEqual(['80,00 A']);
    expect(linha(c.resultados[0], 'Seção mínima')).toEqual(['16 mm², com 2 condutores por fase, definida pela ampacidade']);
    expect(c.conclusao).toContain('é de 16 mm², com 2 condutores por fase, definida pela ampacidade.');
    const mistos = montarConteudo(base({ ...paralelos, instalacao: undefined }, paralelos), [], familia);
    expect(linha(mistos.resultados[0], 'Seção mínima')![0]).toMatch(/ mm², com 2 condutores por fase \(só queda de tensão\)$/);
  });

  test('a premissa e os fatores incluem os condutores por fase', () => {
    expect(c.premissas.join('\n')).toContain('multiplicada pelos fatores de correção e pelo número de condutores por fase.');
    expect(c.memoria[0].verificacao).toContain('n = 2, condutores por fase');
    expect(topicos(montarConteudo(base(comInstalacao()), []))).not.toContain('condutores por fase');
  });
});

test('elevação de tensão fora do limite: a situação geral não fala em queda', () => {
  const e = base(comInstalacao({
    natureza: 'capacitiva', fp: 0.2, carga: { tipo: 'corrente', a: 10 }, limitePct: 0.01, cabo: { ...familia[1], r: 0.1, x: 1 },
  }));
  const c = montarConteudo(e, [], familia);
  expect(linha(c.resultados[0], 'Situação geral')).toEqual(['NÃO ATENDE (elevação de tensão)']);
  expect(c.memoria[0].verificacao).toContain('Verificação da elevação de tensão: elevação calculada de');
  expect(c.memoria[0].verificacao).toContain('Situação geral: NÃO ATENDE (elevação de tensão).');
  expect(c.conclusao).toContain('a elevação de tensão calculada é de');
  expect(c.conclusao).toContain('atende ao critério de ampacidade');
});

test('corrente contínua com instalação', () => {
  const c = montarConteudo(base(comInstalacao({
    sistema: 'cc', tensao: 48, carga: { tipo: 'corrente', a: 12 }, comprimento: 5, limitePct: 5,
  })), [], familia);
  expect(linha(c.resultados[0], 'Situação geral')).toEqual(['NÃO ATENDE (ampacidade)']);
  expect(linha(c.dados[1], 'Condutores carregados')).toEqual(['2']);
  expect(c.premissas.join('\n')).toContain('Em corrente contínua');
  expect(c.premissas.join('\n')).not.toMatch(/cos φ|bifásic/);
  expect(c.conclusao).toContain('A corrente de projeto, de 12,00 A, é superior à capacidade de condução corrigida, de 10,80 A');
});

test('o aviso da emissão diz que a ampacidade é verificada e quem não a atende', () => {
  expect(avisoDaAmpacidade(base(entrada()))).toBe('');
  const INICIO = 'A ampacidade agora é verificada.';
  expect(avisoDaAmpacidade(base(comInstalacao({ cabo: familia[4] }), entrada())))
    .toBe(`${INICIO} O cenário com a instalação informada atende a ela. Sem a instalação, não verificado: cenário “B”.`);
  expect(avisoDaAmpacidade(base(comInstalacao(), entrada(), comInstalacao())))
    .toBe(`${INICIO} Não atendem a ela: cenário “A” e cenário “C”. Sem a instalação, não verificado: cenário “B”.`);
  expect(avisoDaAmpacidade(base(comInstalacao(), entrada(), entrada())))
    .toBe(`${INICIO} Não atende a ela: cenário “A”. Sem a instalação, não verificados: cenário “B” e cenário “C”.`);
  expect(avisoDaAmpacidade(base(comInstalacao({ cabo: familia[4] })))).toBe(`${INICIO} O cenário atende a ela.`);
  expect(avisoDaAmpacidade(base(comInstalacao({ cabo: familia[4] }), comInstalacao({ cabo: familia[4] }))))
    .toBe(`${INICIO} Todos os cenários atendem a ela.`);
});

describe('paralelos com menos circuitos, conferidos', () => {
  const c = montarConteudo(base(comInstalacao({
    sistema: 'tri', tensao: 380, carga: { tipo: 'corrente', a: 100 }, condutoresPorFase: 2, cabo: familia[4],
    instalacao: instalacao({ condutoresCarregados: 3, circuitos: 1, paralelosConferidos: true }),
  })), [], familia);
  const NOTA = '1 circuito para 2 condutores por fase';

  test('a nota acompanha a situação da ampacidade onde ela aparece', () => {
    expect(linha(c.resultados[0], 'Situação da ampacidade')).toEqual([`ATENDE (${NOTA})`]);
    expect(c.memoria[0].verificacao).toContain(`Situação da ampacidade: ATENDE, com o agrupamento de ${NOTA}.`);
    expect(c.conclusao).toContain(`atende ao critério de ampacidade, com o agrupamento de ${NOTA}.`);
    expect(c.premissas.join('\n')).toMatch(/Atenção \(cenário 1\): .*cada conjunto em paralelo conta como um circuito/);
  });

  test('sem conferir, o relatório não sai', () => {
    expect(() => montarConteudo(base(comInstalacao({ condutoresPorFase: 2, instalacao: instalacao({ circuitos: 1 }) })), []))
      .toThrow(/cenário “A” está incompleto.*2 condutores por fase/);
  });
});

test('mais de um circuito: a premissa do grupo, uma vez e no lugar da antiga', () => {
  const premissas = (circuitos: number) =>
    montarConteudo(base(comInstalacao({ instalacao: instalacao({ circuitos }) })), []).premissas.join('\n');
  expect(vezes(premissas(2), 'mesma temperatura máxima de serviço')).toBe(1);
  expect(premissas(2)).toMatch(/três tamanhos padronizados consecutivos/);
  expect(premissas(2)).not.toContain('seções semelhantes');
  expect(premissas(1)).not.toMatch(/mesma temperatura máxima|seções semelhantes/);
  expect(premissas(1)).toContain('Não se consideram harmônicas nem cabos em mais de uma camada.');
});

test('cabo de 90 °C calculado a 70 °C é dito nas premissas', () => {
  const premissas = (classe: 70 | 90) => montarConteudo(base(comInstalacao({
    cabo: cabo({ isolacao: 'HEPR', secao: 10, r: 2 }), instalacao: instalacao({ classe }),
  })), []).premissas.join('\n');
  expect(premissas(70)).toMatch(/Cabo de 90 °C calculado na classe de 70 °C.*\(cenário 1\)/);
  expect(premissas(90)).not.toContain('calculado na classe');
});

test('De é definido pelo método e pelo tipo de cabo de cada cenário', () => {
  const com = (metodo: string, tipoCabo: 'isolado' | 'unipolar' | 'multipolar') =>
    comInstalacao({ instalacao: instalacao({ metodo, tipoCabo, circuitos: 1 }) });
  const p = montarConteudo(base(com('21-1', 'multipolar'), com('21-1', 'unipolar'), com('22-2', 'isolado'), comInstalacao()), [])
    .premissas.filter((t) => t.includes('De, '));
  expect(p).toHaveLength(3);
  expect(p[0]).toMatch(/o diâmetro externo do cabo \(cenário 1\)$/);
  expect(p[1]).toMatch(/2,2 vezes.*3 vezes.*\(cenário 2\)$/);
  expect(p[2]).toMatch(/do conduto.*\(cenário 3\)$/);
});

test('com elevação de tensão, a seção mínima não fala em queda sozinha', () => {
  const catalogo = familia.map((c) => ({ ...c, r: 0.1, x: 4 / c.secao }));
  const e = base(comInstalacao({
    natureza: 'capacitiva', fp: 0.2, carga: { tipo: 'corrente', a: 10 }, comprimento: 100, limitePct: 1, cabo: catalogo[0],
    instalacao: instalacao({ circuitos: 1 }),
  }));
  const c = montarConteudo(e, [], catalogo);
  expect(linha(c.resultados[0], 'Seção mínima')![0]).toMatch(/ mm², definida pelo limite de queda ou elevação de tensão$/);
  expect(c.conclusao).toMatch(/definida pelo limite de queda ou elevação de tensão\./);
  expect(tudo(c)).not.toContain('definida pela queda de tensão');
  const nenhuma = montarConteudo({ ...e, cenarios: [{ ...e.cenarios[0], entrada: { ...e.cenarios[0].entrada!, limitePct: 0.001 } }] }, [], catalogo);
  expect(linha(nenhuma.resultados[0], 'Seção mínima'))
    .toEqual(['Nenhuma seção desta família atende ao limite de queda ou elevação de tensão.']);
});
