// A fonte preenchida sozinha no Word e na folha: o que é estimado sai como estimado, e de onde vieram os números.
import { comEmissao } from '../../estudos/emissao';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import { gerarWord } from '../../relatorio/modelo';
import { carga, circuito, estudoQuadros, projeto, projetoComCurto } from '../../testes/quadros';
import { abrirDocx } from '../../testes/word';
import { FONTE_AUTOMATICA, type FonteDeCurto, type Projeto } from './projeto';
import { calcularComRascunhos } from './rascunhos';
import { conclusaoSugerida, montarConteudo } from './relatorio';
import { montarFolhas } from './unifilar/folhas';

const PERFIL = { responsavel: 'Responsável fictício', registro: 'CREA 0', logotipo: null };
type DoTrafo = Extract<FonteDeCurto, { modo: 'transformador' }>;
const ESTIMADA = 'Potência do transformador estimada. Se a real for maior, o curto é maior: confirme com a placa ou com a concessionária.';
const SEM_PERDAS = 'Sem as perdas do transformador, o curto real pode ser até cerca de 5% maior que o calculado.';

function com(dados: Partial<DoTrafo> = {}): EstudoQuadros {
  const p: Projeto = projetoComCurto();
  delete p.curto!.verificarDisparo;
  p.curto!.fonte = { ...FONTE_AUTOMATICA, ...dados };
  return estudoQuadros({ rascunhos: {}, projeto: p, textos: { objetivo: '', conclusao: '' } });
}
const gerar = async (e: EstudoQuadros) => {
  const emissao = novaEmissaoQuadros(e, 'Emissão inicial', new Date(2026, 0, 5));
  const d = await abrirDocx(await gerarWord(montarConteudo(e, { memoriaCompleta: true }), comEmissao(e, emissao), PERFIL));
  const tabela = d.tabelas.find((t) => t[0].includes('Fonte do curto-circuito'))!;
  return { texto: d.paragrafos.map((p) => p.texto).join('\n'), fonte: Object.fromEntries(tabela.slice(1)) as Record<string, string> };
};
const notas = (e: EstudoQuadros) => montarFolhas(e, calcularComRascunhos(e.projeto, e.rascunhos), new Date(2026, 11, 26))
  .flatMap((f) => f.notas.map((n) => n.texto)).join(' ');

test('automática: a tabela da fonte diz estimada e a origem dos números; o aviso vai à conclusão, às premissas e à folha', async () => {
  const e = com();
  const { texto, fonte } = await gerar(e);
  const r = calcularComRascunhos(e.projeto, e.rascunhos).curto!;
  expect(fonte.Alimentação).toBe('Transformador próprio');
  expect(fonte.Tipo).toBe('A óleo');
  expect(fonte['Potência (kVA)']).toMatch(/^[\d,]+, estimada pelo disjuntor principal de 125 A, que equivale a [\d,]+ kVA$/);
  expect(fonte['Impedância (%)']).toBe(String(r.fonte!.impedancia).replace('.', ','));
  expect(fonte['Origem da impedância e das perdas']).toBe(r.fonte!.citacao);
  expect(fonte).not.toHaveProperty('Modo');
  expect(texto).toContain('Potência do transformador estimada pelo disjuntor principal de 125 A');
  expect(texto).toContain(`Impedância e perdas do transformador por tabela, classe 15 kV: ${r.fonte!.citacao}.`);
  expect(conclusaoSugerida(e)).toContain(ESTIMADA);
  expect(notas(e)).toContain(ESTIMADA);
});

test('potência escolhida, com a tabela: a confirmar com a placa; nada de estimada, nem na folha', async () => {
  const e = com({ automatica: undefined, potencia: 300 });
  const { texto, fonte } = await gerar(e);
  expect(fonte['Potência (kVA)']).toBe('300');
  expect(fonte['Origem da impedância e das perdas']).toBe('ETU-109.6 da Energisa, v2.0 (12/2023), Tabela 9, nível A; valores de tabela, a confirmar com a placa');
  expect(texto).not.toContain('transformador estimada');
  expect(notas(e)).not.toContain('estimad');
});

test('impedância digitada, sem perdas: valores informados, e a premissa do curto até 5% maior', async () => {
  const { texto, fonte } = await gerar(com({ automatica: undefined, deTabela: undefined, potencia: 150, impedancia: 4 }));
  expect(fonte['Perdas em vazio (W)']).toBe('não informadas');
  expect(fonte['Origem da impedância']).toBe('valores informados');
  expect(texto).toContain(SEM_PERDAS);
  expect(texto).not.toContain('por tabela, classe 15 kV');
});

test('rede da rua: suposição dita, e o ramal que falta', async () => {
  const { texto, fonte } = await gerar(com({ alimenta: 'rua', tipo: undefined }));
  expect(fonte.Alimentação).toBe('Rede da rua (baixa tensão)');
  expect(fonte['Potência (kVA)']).toBe('150, estimada: suposição para o transformador da rua');
  expect(fonte['Ramal, do transformador até a entrada']).toBe('não há');
  expect(texto).toContain('Supõe-se um a óleo de 150 kVA');
  expect(texto).toContain('Sem o ramal, do transformador até a entrada');
});

test('fonte digitada na 0.7.1, sem os campos novos: a tabela como era', async () => {
  const e = com();
  e.projeto.curto!.fonte = { modo: 'transformador', potencia: 150, impedancia: 3.5, perdasVazio: 245, perdasTotais: 1500, potenciaDeCurto: null, cabo: null };
  const { texto, fonte } = await gerar(e);
  expect(Object.keys(fonte)).toEqual(['Modo', 'Ligação', 'Potência (kVA)', 'Impedância (%)', 'Perdas em vazio (W)', 'Perdas totais (W)', 'Secundário (V)',
    'Potência de curto-circuito da média tensão (MVA)', 'Cabo até a origem']);
  expect(texto).not.toMatch(/por tabela, classe|estimada/);
});

test('fonte da 0.7.1 editada, sem o tipo: o Word não diz "A óleo"; com valores de tabela, diz', async () => {
  const antiga = { modo: 'transformador', alimenta: 'proprio', potencia: 150, impedancia: 3.5, perdasVazio: 245, perdasTotais: 1500, potenciaDeCurto: null, cabo: null } as const;
  const e = com();
  e.projeto.curto!.fonte = antiga;
  const { fonte } = await gerar(e);
  expect(fonte.Alimentação).toBe('Transformador próprio');
  expect(fonte).not.toHaveProperty('Tipo');
  e.projeto.curto!.fonte = { ...antiga, deTabela: true, impedancia: null, perdasVazio: null, perdasTotais: null };
  expect((await gerar(e)).fonte.Tipo).toBe('A óleo');
});

test.each([
  [40, 'Impedância do transformador, classe 15 kV: a de 30 kVA, a favor da segurança (ETU-109.6 da Energisa, v2.0 (12/2023), Tabela 9, nível A).'],
  [1200, 'Impedância do transformador, classe 15 kV: a de 750 kVA, a favor da segurança.'],
])('potência fora da tabela (%s kVA): a premissa sem dois-pontos dobrados', async (potencia, premissa) => {
  const { texto } = await gerar(com({ automatica: undefined, potencia }));
  expect(texto).toContain(premissa);
  expect(texto).not.toContain('por tabela, classe 15 kV: estimativa');
});

test('sem cargas e sem disjuntor fixado: o Word diz que é o menor da tabela', async () => {
  const e = com();
  e.projeto.circuitos = [];
  e.projeto.quadros = [{ ...e.projeto.quadros[0], alimentador: { ...e.projeto.quadros[0].alimentador, disjuntor: null } }];
  e.projeto.curto!.particulares = {};
  const { texto, fonte } = await gerar(e);
  expect(fonte['Potência (kVA)']).toBe('15, o menor da tabela: o projeto ainda não tem cargas');
  expect(texto).toContain('Potência do transformador estimada em 15 kVA, o menor da tabela: o projeto ainda não tem cargas.');
  expect(texto).not.toContain('demanda de 0 kVA');
});

test.each([[1, 'Há 1 pendência, listada em Pendências e avisos.'], [2, 'Há 2 pendências, listadas em Pendências e avisos.']])(
  'conclusão com %s pendência(s)', (quantas, frase) => {
    // Um circuito sem o comprimento é uma pendência.
    const p = projeto({ circuitos: ['a', 'b'].map((id, i) => circuito(id, 'QDG', 'A', [carga({ id: `k${id}` })], i < quantas ? { trecho: { comprimento: null } } : {})) });
    const e = estudoQuadros({ rascunhos: {}, projeto: p, textos: { objetivo: '', conclusao: '' } });
    expect(calcularComRascunhos(p, {}).pendencias).toHaveLength(quantas);
    expect(conclusaoSugerida(e)).toContain(frase);
  });
