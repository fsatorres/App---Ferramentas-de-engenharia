import { nomeArquivo, gerarWord } from '../../relatorio/modelo';
import { comEmissao } from '../../estudos/emissao';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import { computado, formatar } from '../../nucleo/numeros';
import { carga, estudoDeExemplo } from '../../testes/quadros';
import { abrirDocx } from '../../testes/word';
import { AVISO_DIMENSIONAMENTO } from './dimensionamento';
import { calcularComRascunhos } from './rascunhos';
import { conclusaoSugerida, montarConteudo, resumoDosResultados, situacaoDoProjeto } from './relatorio';
import { PREMISSAS_DO_CALCULO } from './resumo';
import type { EstudoQuadros } from '../../estudos/tipos';

const PERFIL = { responsavel: 'Responsável fictício', registro: 'CREA 0', logotipo: null };
const gerar = async (e: EstudoQuadros, opcoes = {}) => {
  const emissao = novaEmissaoQuadros(e, 'Emissão inicial', new Date(2026, 0, 5));
  return abrirDocx(await gerarWord(montarConteudo(e, opcoes), comEmissao(e, emissao), PERFIL));
};
const calculo = (e: EstudoQuadros) => calcularComRascunhos(e.projeto, e.rascunhos);
const situacao = (e: EstudoQuadros) => situacaoDoProjeto(e.projeto, calculo(e));
const afirmaQueAtende = /(?<!não )(?<!NÃO )\batendem?\b/i;

// Um campo por terminar, um circuito que não atende, um fator alterado e uma seção fixada.
function comProblemas(): EstudoQuadros {
  const e = estudoDeExemplo();
  const [c1, c2, c3] = e.projeto.circuitos;
  e.rascunhos = { [c2.id]: { comprimento: '12,' } };
  c3.trecho.secao = 2.5;
  c3.trecho.disjuntor = 16; // chuveiro de 20 A num disjuntor de 16 A
  c1.trecho.secao = 4;
  e.projeto.ajustes = { d2: { fator: 0.55, motivo: 'Medição no local', daTabela: null } };
  c1.cargas.push(carga({ id: 'res', descricao: 'Bomba reserva', reserva: true, quantidade: 2 }));
  return e;
}

test('o exemplo de 40 circuitos atende, com tudo calculado', () => {
  const e = estudoDeExemplo();
  expect(e.projeto.circuitos).toHaveLength(40);
  expect(calculo(e).pendencias).toEqual([]);
  expect(situacao(e)).toMatchObject({ texto: 'ATENDE', naoAtendem: [] });
});

test('as partes saem na ordem, com as tabelas dos quadros em página deitada e cabeçalho repetido', async () => {
  const doc = await gerar(estudoDeExemplo());
  const titulos = doc.paragrafos.filter((p) => p.estilo === 'Heading1').map((p) => p.texto);
  expect(titulos).toEqual([
    '1 Objetivo', '2 Normas e premissas', '3 Dados da instalação', '4 Relação de carga', '5 Demanda', '6 Árvore de quadros',
    '7 Quadros e circuitos', '8 Correntes por fase', '9 Quedas acumuladas', '10 Pendências e avisos', '11 Memória de cálculo',
    '12 Conclusões', '13 Anexos', 'Responsável técnico',
  ]);
  const secoes = [...doc.documento.getElementsByTagName('w:sectPr')].map((s) => s.getElementsByTagName('w:pgSz')[0]);
  expect(secoes.map((s) => s.getAttribute('w:orient'))).toEqual(['portrait', 'landscape', 'portrait']);
  expect(Number(secoes[1].getAttribute('w:w'))).toBeGreaterThan(Number(secoes[1].getAttribute('w:h')));
  for (const linha of [...doc.documento.getElementsByTagName('w:tbl')].map((t) => t.getElementsByTagName('w:tr'))) {
    expect(linha[0].getElementsByTagName('w:tblHeader')).toHaveLength(1);
    expect([...linha].every((l) => l.getElementsByTagName('w:cantSplit').length === 1)).toBe(true);
  }
  // Todas as partes do arquivo são XML bem formado.
  for (const nome of Object.keys(doc.arquivos).filter((n) => n.endsWith('.xml') || n.endsWith('.rels'))) doc.xml(nome);
});

test('cada quadro tem os circuitos nas duas tabelas, com nº e nome, e o resultado calculado', async () => {
  const e = estudoDeExemplo();
  const r = calculo(e);
  const doc = await gerar(e);
  const comCabecalho = (...colunas: string[]) => doc.tabelas.filter((t) => colunas.every((c) => t[0].includes(c)));
  const cargas = comCabecalho('Nº', 'Circuito', 'Carga (W)', 'Cabo', 'Seção (mm²)', 'Terra (mm²)');
  const protecao = comCabecalho('Nº', 'Circuito', 'Disjuntor (In, curva, polos)', 'Iz (A)', 'Situação');
  expect(cargas).toHaveLength(3);
  expect(protecao).toHaveLength(3);
  expect(cargas.map((t) => t.length - 1)).toEqual([15, 15, 12]); // QDG e QD1 com o quadro de baixo
  const primeiro = r.circuitos['QDG-1'];
  expect(cargas[0][1].slice(0, 6)).toEqual(['1', 'Iluminação 1', '480', '0,92', 'A', formatar(primeiro.ib, 2)]);
  expect(protecao[0][1]).toEqual(expect.arrayContaining(['1', 'Iluminação 1', `${primeiro.dimensionado!.in}, C, 1P`, 'ATENDE']));
  expect(doc.corrido).toContain('entre fases');
});

test('a memória traz os alimentadores e um circuito de cada tipo, o de maior Ib; a completa traz todos', async () => {
  const e = estudoDeExemplo();
  const subtitulos = async (opcoes: object) => (await gerar(e, opcoes)).paragrafos
    .filter((p) => p.estilo === 'Heading2').map((p) => p.texto);
  const curta = await subtitulos({});
  expect(curta.filter((t) => t.includes('Alimentador'))).toHaveLength(3);
  // Iluminação 1F, força 1F, força 2F e força 3F, todos no mesmo método.
  expect(curta).toHaveLength(7);
  expect(await subtitulos({ memoriaCompleta: true })).toHaveLength(43);
});

test('na memória, o que vem de conta sai com 6 algarismos significativos', async () => {
  const e = estudoDeExemplo();
  e.projeto.quadros[2].alimentador.comprimento = 8.1234567;
  const r = calculo(e);
  const doc = await gerar(e);
  const ib = r.quadros.QD2.ib;
  expect(doc.equacoes.join('\n')).toContain(computado(ib));
  expect(doc.equacoes.join('\n')).toContain('8,1234567'); // o que o usuário digitou sai como digitado
  expect(doc.equacoes.join('\n')).not.toMatch(/\d,\d{10,}/);
});

test('a conclusão sugerida de um projeto que atende diz o que não foi verificado', () => {
  const texto = conclusaoSugerida(estudoDeExemplo());
  expect(texto).toContain('Todos os trechos dimensionados atendem aos critérios verificados: seção mínima');
  expect(texto).toContain('ATENDE');
  for (const parte of [AVISO_DIMENSIONAMENTO, 'partida de motores', 'eletroduto', 'harmônicas', 'categoria de atendimento']) {
    expect(texto).toContain(parte);
  }
});

test('o que não se verifica aparece uma vez', async () => {
  const doc = await gerar(estudoDeExemplo());
  expect(doc.corrido.split(AVISO_DIMENSIONAMENTO)).toHaveLength(2);
});

test('com pendências e um circuito reprovado, nunca diz que atende', async () => {
  const e = comProblemas();
  expect(situacao(e).texto).toBe('NÃO ATENDE, COM PENDÊNCIAS');
  const texto = conclusaoSugerida(e);
  expect(texto).toContain('NÃO ATENDE, COM PENDÊNCIAS');
  expect(texto).not.toMatch(afirmaQueAtende);
  const doc = await gerar(e);
  const resumo = doc.tabelas.find((t) => t.some((l) => l[0] === 'Situação do projeto'))!;
  expect(resumo).toContainEqual(['Situação do projeto', 'NÃO ATENDE, COM PENDÊNCIAS']);
  expect(doc.corrido).toContain('“12,” não é um número claro');
});

test('o circuito com campo por terminar sai sem valores calculados nem o último valor válido', async () => {
  const doc = await gerar(comProblemas());
  const linhas = doc.tabelas.filter((t) => t[0].includes('Compr. (m)')).flatMap((t) => t.filter((l) => l[1] === 'Tomadas 2'));
  expect(linhas[0]).toContain('–');
  expect(linhas[0]).not.toContain('12');
  const protecao = doc.tabelas.filter((t) => t[0].includes('Iz (A)')).flatMap((t) => t.filter((l) => l[1] === 'Tomadas 2'))[0];
  expect(protecao.slice(2)).toEqual(['–', '–', expect.any(String), '–', '–', expect.stringMatching(/pendência/)]);
});

test('fator alterado sai com o motivo, o fixado como fixado e as reservas à parte, sem soma', async () => {
  const doc = await gerar(comProblemas());
  const demanda = doc.tabelas.find((t) => t[0].includes('Fator usado'))!;
  expect(demanda.find((l) => l[0] === 'Aquecimento de água')).toEqual(expect.arrayContaining(['0,55', 'Medição no local']));
  expect(doc.corrido).toContain('4 (fixada)');
  expect(doc.corrido).toContain('16, C, 2P (fixado)');
  const reservas = doc.tabelas.find((t) => t[0].includes('Reservas'))!;
  expect(reservas).toHaveLength(2);
  expect(reservas[1]).toEqual(expect.arrayContaining(['Bomba reserva', '2']));
});

test('queda acumulada acima do total é NÃO ATENDE, e meta de alimentador só avisa', () => {
  const e = estudoDeExemplo();
  e.projeto.quedaInicialPct = 6;
  expect(situacao(e).texto).toContain('NÃO ATENDE');
  expect(conclusaoSugerida(e)).not.toMatch(afirmaQueAtende);
});

test('a conclusão do usuário não é trocada, e a situação calculada vai junto', () => {
  const e = comProblemas();
  e.textos.conclusao = 'Meu texto.';
  const { conclusao } = montarConteudo(e);
  expect(conclusao).toContain('Meu texto.');
  expect(conclusao).toContain('Situação calculada: NÃO ATENDE, COM PENDÊNCIAS');
  expect(conclusao).toContain(AVISO_DIMENSIONAMENTO);
});

test('o projeto vazio sai sem afirmar nada', async () => {
  const e = estudoDeExemplo();
  e.projeto.circuitos = [];
  expect(situacao(e).texto).toBe('COM PENDÊNCIAS');
  const doc = await gerar(e);
  expect(doc.corrido).not.toMatch(/NaN|Infinity|undefined/);
});

test('o resumo dos resultados muda quando muda um número que a conclusão pode citar', () => {
  const e = estudoDeExemplo();
  const antes = resumoDosResultados(e);
  e.projeto.circuitos[0].cargas[0].quantidade = 13;
  expect(resumoDosResultados(e)).not.toBe(antes);
  expect(nomeArquivo(e)).toBe('Edificação de exemplo_R00.docx');
});

test('a queda entre fase e neutro do alimentador é dita na tabela e na memória', async () => {
  const doc = await gerar(estudoDeExemplo());
  const quedas = doc.tabelas.find((t) => t[0].includes('ΔV (V)'))!;
  expect(quedas.find((l) => l[0] === 'Alimentador de QDG')![1]).toBe('fase-neutro');
  expect(doc.corrido).toContain('Tensão na carga (fase-neutro)');
});

test('com os pouco carregados e um fator do guia, as premissas e normas dizem quais', () => {
  const e = estudoDeExemplo();
  e.projeto.desprezarLeves = true;
  const [c1, c2, c3] = e.projeto.circuitos;
  for (const c of [c1, c2, c3]) c.trecho.eletroduto = 'E1';
  c1.trecho.secao = 4; // pouco carregado, sem passar de três seções consecutivas
  const enterrado = e.projeto.circuitos[5];
  Object.assign(enterrado.trecho, { circuitosInformados: 8 });
  Object.assign(enterrado.trecho.instalacao, {
    metodo: '61A', tipoCabo: 'unipolar', agrupamento: 'eletrodutos-enterrados', distancia: 'nula', temperatura: 20,
    resistividadeSolo: 2.5,
  });
  const { premissas, normas } = montarConteudo(e);
  expect(premissas.find((t) => t.includes('6.2.5.5.2'))).toContain('Desconsiderados: QDG, Circuito 1 “Iluminação 1”');
  expect(normas.find((t) => t.includes('Prysmian'))).toContain('QDG, Circuito 6');
});

test('nas normas, cada tabela usada aparece sem repetir o nome da norma', () => {
  const [daNorma] = montarConteudo(estudoDeExemplo()).normas;
  expect(daNorma.match(/NBR 5410/g)).toHaveLength(1);
});

// ---- Fatores alterados em cada alimentador ----

const comChuveirosA = (fator: number) => {
  const e = estudoDeExemplo();
  for (const q of e.projeto.quadros) q.ajustes = { d2: { fator, motivo: 'Medição no local', daTabela: null } };
  return e;
};
const abaixoDaTabela = (e: EstudoQuadros, id: string) =>
  calculo(e).quadros[id].avisos.filter((a) => a.includes('abaixo do da tabela'));

test('o fator de um quadro abaixo do da tabela avisa no alimentador dele', () => {
  const e = comChuveirosA(0.55); // no QDG (8 aparelhos) a tabela dá 0,53; no QD1 (5), 0,62; no QD2 (2), 0,75
  // A frase do fator leva junto as duas correntes.
  const dito = (tabela: string) => [expect.stringMatching(new RegExp(
    `^Aquecimento de água: fator 0,55 abaixo do da tabela para este quadro, ${tabela}\\. Motivo: Medição no local\\. `
    + 'Com os fatores alterados, a corrente do alimentador é de [\\d,]+ A, contra [\\d,]+ A só com os fatores da tabela\\.$'))];
  expect(abaixoDaTabela(e, 'QDG')).toEqual([]);
  expect(abaixoDaTabela(e, 'QD1')).toEqual(dito('0,62'));
  expect(abaixoDaTabela(e, 'QD2')).toEqual(dito('0,75'));
});

test('fator acima do da tabela não avisa, e sem fator alterado também não', () => {
  const avisos = (e: EstudoQuadros) => Object.values(calculo(e).quadros).map((q) => q.avisos.filter((a) => !a.includes('meta de')));
  const semAjuste = avisos(estudoDeExemplo());
  expect(avisos(comChuveirosA(0.9))).toEqual(semAjuste);
  expect(semAjuste.flat().join(' ')).not.toContain('abaixo do da tabela');
});

test('o fator do quadro e o de uma carga específica abaixo da tabela também avisam', () => {
  const e = estudoDeExemplo();
  e.projeto.quadros[2].ajuste = { fator: 0.5, motivo: 'Uso alternado.', daTabela: null };
  e.projeto.circuitos[0].cargas.push(carga({
    id: 'forno', descricao: 'Forno de teste', ajuste: { fator: 0.4, motivo: 'Uso eventual', daTabela: null },
  }));
  expect(abaixoDaTabela(e, 'QD2')).toEqual([expect.stringMatching(
    /^Fator do alimentador 0,5 abaixo do da tabela para este quadro, 0,\d\d \(média das parcelas\)\. Motivo: Uso alternado\. Com os fatores alterados/)]);
  expect(abaixoDaTabela(e, 'QDG')).toEqual([expect.stringContaining(
    'Forno de teste: fator 0,4 abaixo do da tabela para este quadro, 1,00. Motivo: Uso eventual.')]);
  e.projeto.quadros[2].ajuste.fator = 1;
  expect(abaixoDaTabela(e, 'QD2')).toEqual([]);
});

test('o relatório mostra, por alimentador, o fator da tabela do quadro, o usado, o motivo e o aviso', async () => {
  const doc = await gerar(comChuveirosA(0.55));
  const tabela = doc.tabelas.find((t) => t[0].includes('Fator da tabela do quadro'))!;
  expect(tabela.slice(1)).toEqual([
    ['QDG', 'Aquecimento de água', '0,53', '0,55', 'Medição no local'],
    ['QD1', 'Aquecimento de água', '0,62', '0,55', 'Medição no local'],
    ['QD2', 'Aquecimento de água', '0,75', '0,55', 'Medição no local'],
  ]);
  expect(doc.corrido).not.toContain('valem só para a demanda total');
  const avisos = doc.tabelas.find((t) => t[0].join() === 'Onde,Aviso')!;
  expect(avisos.filter((l) => l[1].includes('abaixo do da tabela')).map((l) => l[0])).toEqual(['Quadro QD1', 'Quadro QD2']);
});

test('o fator da instalação sai só na tabela dela, com a nota; cada quadro, com o seu e o próprio motivo', async () => {
  const e = estudoDeExemplo();
  e.projeto.ajustes = { d2: { fator: 0.4, motivo: 'Medição na entrada', daTabela: null } };
  e.projeto.quadros[1].ajustes = { d2: { fator: 0.7, motivo: 'Uso simultâneo', daTabela: null } };
  const doc = await gerar(e);
  const instalacao = doc.tabelas.find((t) => t[0].includes('Fonte') && t[0].includes('Fator usado'))!;
  expect(instalacao.find((l) => l[0] === 'Aquecimento de água')!.slice(3, 7)).toEqual(['0,53', '0,4', expect.any(String), 'Medição na entrada']);
  expect(doc.tabelas.find((t) => t[0].includes('Fator da tabela do quadro'))!.slice(1))
    .toEqual([['QD1', 'Aquecimento de água', '0,62', '0,7', 'Uso simultâneo']]);
  expect(doc.corrido).toContain('valem só para a demanda total da instalação');
});

// ---- Situação, cargas a distribuir e memória do alimentador ----

test('o que reprova e também tem dado faltando sai como as duas coisas', async () => {
  const e = estudoDeExemplo();
  const c = e.projeto.circuitos[0];
  // Reserva com a potência por terminar: o circuito é dimensionado, mas falta um dado dele.
  c.cargas.push(carga({ id: 'res', reserva: true }));
  e.rascunhos = { res: { potencia: '' } };
  c.trecho.disjuntor = 100; // maior que o cabo de 4 mm²
  c.trecho.secao = 4;
  const r = calculo(e);
  expect(r.circuitos[c.id].dimensionado!.atende).toBe(false);
  expect(situacao(e).texto).toBe('NÃO ATENDE, COM PENDÊNCIAS');
  const doc = await gerar(e);
  const linha = doc.tabelas.filter((t) => t[0].includes('Iz (A)')).flatMap((t) => t).find((l) => l[1] === 'Iluminação 1')!;
  expect(linha.at(-1)).toBe('NÃO ATENDE, COM PENDÊNCIAS');
  expect(doc.tabelas.find((t) => t[0].includes('Local'))![1].at(-1)).toBe('NÃO ATENDE, COM PENDÊNCIAS');
});

test('com cargas a distribuir, a árvore, os alimentadores e a memória dizem que não as incluem', async () => {
  const nota = 'os alimentadores ainda não a incluem, e a situação deles não a considera';
  expect((await gerar(estudoDeExemplo())).corrido).not.toContain('ainda não a incluem');
  const e = estudoDeExemplo();
  e.projeto.aDistribuir = [carga()];
  expect((await gerar(e)).corrido.split(nota)).toHaveLength(5);
});

test('a memória do alimentador vai das correntes por fase ao Ib e nomeia o piso quando ele governa', async () => {
  const semPiso = (await gerar(estudoDeExemplo())).corrido;
  expect(semPiso).toContain('Corrente de projeto do alimentador');
  expect(semPiso).not.toContain('Vale o piso');
  const e = estudoDeExemplo();
  e.projeto.quadros[2].ajuste = { fator: 0.1, motivo: 'Teste do piso', daTabela: null };
  const r = calculo(e);
  const maior = e.projeto.circuitos.filter((c) => c.quadroId === 'QD2')
    .find((c) => r.circuitos[c.id].ib === r.quadros.QD2.ib)!;
  expect((await gerar(e)).corrido).toContain(`Vale o piso: a corrente de QD2, Circuito ${maior.numero} “${maior.nome}”`);
});

test('o comprimento máximo só sai nos circuitos: no alimentador viria da meta, que não reprova', async () => {
  const doc = await gerar(estudoDeExemplo());
  const titulos = doc.paragrafos.map((p) => p.texto).filter((t) => t.startsWith('Comprimento máximo'));
  expect(titulos).toEqual(Array(4).fill('Comprimento máximo'));
});

test('a situação na memória não termina em dois pontos finais', async () => {
  const e = estudoDeExemplo();
  Object.assign(e.projeto.circuitos[0].trecho, { disjuntor: 100, secao: 4 });
  expect((await gerar(e, { memoriaCompleta: true })).corrido).not.toContain('.).');
});

test('onde o fator da tabela varia por carga sai a faixa, e a corrente de cada alimentador com e sem a alteração', async () => {
  const e = estudoDeExemplo();
  e.projeto.quadros = [e.projeto.quadros[0]];
  const solda = (potencia: number, id: string) => carga({ id, tipo: 'solda-arco', potencia });
  e.projeto.circuitos = [
    { ...e.projeto.circuitos[0], id: 'a', fases: ['A'], cargas: [solda(10000, 's1')] },
    { ...e.projeto.circuitos[0], id: 'b', fases: ['B'], cargas: [solda(10000, 's2')] },
    { ...e.projeto.circuitos[0], id: 'c', fases: ['A'], cargas: [carga({ id: 'x', potencia: 8000 })] },
  ];
  e.projeto.quadros[0].ajustes = { 'd7-arco': { fator: 0.86, motivo: 'Medição no local', daTabela: null } };
  const doc = await gerar(e);
  const fatores = doc.tabelas.find((t) => t[0].includes('Fator da tabela do quadro'))!;
  expect(fatores[1][2]).toBe('0,70 a 1,00 (média 0,85)');
  const correntes = doc.tabelas.find((t) => t[0].includes('Ib só com os fatores da tabela (A)'))!;
  expect(correntes[1]).toEqual(['QDG', '130,71', '141,73']);
  expect(doc.corrido).toContain('contra 141,73 A só com os fatores da tabela');
});

test('a legenda das correntes por fase diz o que está a distribuir', async () => {
  const e = estudoDeExemplo();
  e.projeto.aDistribuir = [carga()];
  const textos = (await gerar(e)).paragrafos.map((p) => p.texto);
  const legenda = textos.indexOf('Com a demanda e a reserva para crescimento.');
  expect(textos[legenda + 1]).toContain('a distribuir');
});

test('o relatório diz o rendimento dos motores e a conta da potência elétrica', async () => {
  const e = estudoDeExemplo();
  Object.assign(e.projeto.circuitos[4].cargas[0], { cv: undefined, potencia: 2200, fp: 0.85, rendimento: 0.8 });
  const doc = await gerar(e, { memoriaCompleta: true });
  expect(doc.corrido).toContain('Motor da bomba (rendimento 0,8)');
  expect(doc.corrido).toContain('Potência elétrica: Motor da bomba');
  expect(doc.equacoes).toContain('Pel = 1 · 2.200 / 0,8');
  e.projeto.circuitos[4].cargas[0].rendimento = null;
  const sem = await gerar(e);
  expect(sem.corrido).toContain('Motor da bomba (rendimento por informar)');
  expect(sem.corrido).toContain('informe o rendimento, ou 1 se a potência já for a elétrica absorvida');
  expect(situacao(e).texto).toBe('COM PENDÊNCIAS');
});

test('duas fases com neutro: a queda sai como fase-neutro na tabela e na memória; as premissas dizem o que se supõe', async () => {
  const e = estudoDeExemplo();
  e.projeto.circuitos[2].comNeutro = true;
  const doc = await gerar(e, { memoriaCompleta: true });
  const quedas = doc.tabelas.find((t) => t[0].includes('ΔV (V)'))!;
  expect(quedas.find((l) => l[0].includes('Chuveiro 3'))![1]).toBe('fase-neutro');
  expect(doc.corrido).toMatch(/carga equilibrada entre as três fases/);
  expect(doc.corrido).toMatch(/duas fases com neutro.*metade em cada fase/);
  for (const premissa of PREMISSAS_DO_CALCULO) expect(doc.corrido.split(premissa)).toHaveLength(2);
});

test('duas fases com neutro e FP diferentes: o Word diz a soma usada, com a corrente e o FP dela', async () => {
  const e = estudoDeExemplo();
  Object.assign(e.projeto.circuitos[2], { comNeutro: true, cargas: [
    carga({ potencia: 22930, unidade: 'VA', fp: 1 }), carga({ potencia: 677, unidade: 'VA', fp: 0.5 }),
  ], trecho: { ...e.projeto.circuitos[2].trecho, comprimento: 100, secao: 70 } });
  const doc = await gerar(e, { memoriaCompleta: true });
  expect(doc.corrido).toContain('com as cargas entre fase e neutro, metade em cada fase, somadas com os ângulos; retorno pelo neutro');
  const kva = Math.hypot(22930 + 677 / 2, 677 * Math.sqrt(0.75));
  const doCircuito = doc.equacoes.filter((x) => x.includes(computado(kva / 2 / 127)));
  expect(doCircuito).toHaveLength(1);
  expect(doCircuito[0]).toContain(computado((22930 + 677 / 2) / kva));
});

test('a premissa diz que a meta só avisa, e o aviso traz a seção que a cumpriria', async () => {
  const e = estudoDeExemplo();
  const { premissas } = montarConteudo(e);
  expect(premissas.join()).toMatch(/seção automática de um alimentador sai da capacidade.*meta de queda dele.*só gera aviso/);
  e.projeto.quadros[0].alimentador.comprimento = 30;
  const d = calculo(e).quadros.QDG.dimensionado!;
  expect(d.criterio).not.toBe('queda');
  const doc = await gerar(e);
  expect(doc.corrido).not.toMatch(/pela meta de queda/);
  const avisos = doc.tabelas.find((t) => t[0].join() === 'Onde,Aviso')!;
  expect(avisos.filter(([onde, a]) => onde === 'Quadro QDG' && /acima da meta de .* a seção de \d+ mm² a cumpriria\.$/.test(a))).toHaveLength(1);
  expect(situacao(e).texto).toBe('ATENDE');
  // Só o total aumenta a seção, e a memória o diz.
  e.projeto.quadros[0].alimentador.comprimento = 200;
  expect(calculo(e).quadros.QDG.dimensionado!.criterio).toBe('queda');
  expect((await gerar(e)).corrido).toContain('Critério: queda acumulada abaixo do total.');
});
