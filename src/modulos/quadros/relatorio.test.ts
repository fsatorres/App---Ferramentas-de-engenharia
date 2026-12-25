import { nomeArquivo, gerarWord } from '../../relatorio/modelo';
import { comEmissao, novaEmissaoQuadros } from '../../estudos/emissao';
import { computado, formatar } from '../../nucleo/numeros';
import { carga, estudoDeExemplo } from '../../testes/quadros';
import { abrirDocx } from '../../testes/word';
import { AVISO_DIMENSIONAMENTO } from './dimensionamento';
import { calcularComRascunhos } from './rascunhos';
import { conclusaoSugerida, montarConteudo, resumoDosResultados, situacaoDoProjeto } from './relatorio';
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
  expect(cargas.map((t) => t.length - 1)).toEqual([14, 14, 12]);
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
