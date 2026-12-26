// O que o desenho mostrou na última emissão: cada mudança é dita no quadro ou no circuito dela.
import type { Circuito, DadosDoUnifilar, Projeto, Quadro } from '../modulos/quadros/projeto';
import { carga, circuito, estudoQuadros, HEPR, projeto, quadro } from '../testes/quadros';
import { exportarBackup, exportarEstudo, importar, lerArquivo } from './arquivo';
import { banco } from './banco';
import { comEmissao } from './emissao';
import { detalharDivergenciasQuadros, novaEmissaoQuadros } from './emissaoQuadros';
import { abrirEstudo, salvarEstudo } from './estudos';
import { versaoMinima } from './modulos';
import type { EstudoQuadros } from './tipos';

const DADOS: DadosDoUnifilar = {
  barramento: 100, dps: { quantidade: 4, tensao: 275, classe: 'I+II', corrente: 12.5 }, reservas: 4, entrada: 'Leito',
};
// Seção e disjuntor fixos e folgados: mudar um dado do desenho não muda o resultado calculado.
const fixo = { secao: 70, disjuntor: 100 };
const base = (): EstudoQuadros => estudoQuadros({
  rascunhos: {}, emissoes: [],
  projeto: projeto({
    quadros: [
      quadro('QDG', { local: 'Térreo', alimentador: { ...fixo, comprimento: 10 }, unifilar: structuredClone(DADOS) }),
      quadro('QD1', { paiId: 'QDG', alimentador: fixo }), quadro('QD2', { paiId: 'QDG', alimentador: fixo }),
      quadro('VAZIO', { paiId: 'QDG', alimentador: { comprimento: 5 } }),
    ],
    circuitos: [
      circuito('c1', 'QDG', 'A', [carga({ id: 'k1' })], { numero: '1', trecho: { secao: 10, disjuntor: 32 } }),
      circuito('c2', 'QDG', 'A', [carga({ id: 'k2' })], { numero: '2' }),
      circuito('c3', 'QD1', 'ABC', [carga({ id: 'k3', potencia: 20000 })], { numero: '1', trecho: fixo }),
      circuito('sem-carga', 'QDG', 'B', [], { numero: '' }),
    ],
    aDistribuir: [carga({ id: 'k4' })],
  }),
});
const emitir = (e: EstudoQuadros, comUnifilar = true) => comEmissao(e, novaEmissaoQuadros(e, 'x', new Date(2026, 0, 5), comUnifilar));
const campos = (e: EstudoQuadros) => detalharDivergenciasQuadros(e).map((d) => [d.alvoId, ...d.campos]);

const noQuadro = (mudar: (q: Quadro) => void, id = 'QDG') => (e: EstudoQuadros) => mudar(e.projeto.quadros.find((q) => q.id === id)!);
const noCircuito = (mudar: (c: Circuito) => void, id = 'c1') => (e: EstudoQuadros) => mudar(e.projeto.circuitos.find((c) => c.id === id)!);
const trocar = (lista: { id: string }[], a: string, b: string) => {
  const [i, j] = [a, b].map((id) => lista.findIndex((x) => x.id === id));
  [lista[i], lista[j]] = [lista[j], lista[i]];
};
const desenho = (dados: Partial<DadosDoUnifilar>) => noQuadro((q) => { q.unifilar = { ...DADOS, ...dados }; });

const MUDANCAS: [string, (e: EstudoQuadros) => void, (string | null)[]][] = [
  ['número', noCircuito((c) => { c.numero = '1A'; }), ['c1', 'numero']],
  ['nome do circuito', noCircuito((c) => { c.nome = 'Copa'; }), ['c1', 'nome']],
  ['fases', noCircuito((c) => { c.fases = ['C']; }, 'sem-carga'), ['sem-carga', 'fases']],
  ['neutro reduzido', noCircuito((c) => { c.trecho.neutroReduzido = true; }, 'c3'), ['c3', 'neutro']],
  ['sem neutro', noCircuito((c) => { c.comNeutro = false; }, 'c3'), ['c3', 'neutro']],
  ['curva do circuito', noCircuito((c) => { c.trecho.curva = 'D'; }), ['c1', 'curva']],
  ['eletroduto do circuito', noCircuito((c) => { c.trecho.eletroduto = 'E7'; }, 'sem-carga'), ['sem-carga', 'eletroduto']],
  ['condutores por fase', noCircuito((c) => { c.trecho.condutoresPorFase = 2; }, 'sem-carga'), ['sem-carga', 'condutoresPorFase']],
  ['observação do circuito', noCircuito((c) => { c.observacao = 'Temporizador'; }), ['c1', 'observacao']],
  ['circuito em outro quadro', noCircuito((c) => { c.quadroId = 'VAZIO'; }, 'sem-carga'), ['sem-carga', 'quadroId']],
  ['ordem dos circuitos', (e) => trocar(e.projeto.circuitos, 'c1', 'c2'), ['QDG', 'saidas']],
  ['nome do quadro', noQuadro((q) => { q.nome = 'Geral'; }), ['QDG', 'nome']],
  ['local', noQuadro((q) => { q.local = 'Subsolo'; }), ['QDG', 'local']],
  ['quadro de origem', noQuadro((q) => { q.paiId = 'QD2'; }, 'VAZIO'), ['VAZIO', 'paiId']],
  ['ordem dos quadros', (e) => trocar(e.projeto.quadros, 'QD1', 'QD2'), ['QDG', 'saidas']],
  ['barramento', desenho({ barramento: 125 }), ['QDG', 'barramento']],
  ['barramento por terminar', (e) => { e.rascunhos = { QDG: { 'unifilar:barramento': '1,' } }; }, ['QDG', 'barramento']],
  ['DPS', desenho({ dps: null }), ['QDG', 'dps']],
  ['classe do DPS', desenho({ dps: { ...DADOS.dps!, classe: 'II' } }), ['QDG', 'dps']],
  ['DPS por terminar', (e) => { e.rascunhos = { QDG: { 'unifilar:corrente': '1,' } }; }, ['QDG', 'dps']],
  ['reservas', desenho({ reservas: 5 }), ['QDG', 'reservas']],
  ['reservas por terminar', (e) => { e.rascunhos = { QDG: { 'unifilar:reservas': '1,' } }; }, ['QDG', 'reservas']],
  ['observação da entrada', desenho({ entrada: 'Outra' }), ['QDG', 'entrada']],
  ['neutro do alimentador', noQuadro((q) => { q.alimentador.neutroReduzido = true; }), ['QDG', 'quedaAcumuladaPct', 'neutro']],
  ['curva do alimentador', noQuadro((q) => { q.alimentador.curva = 'D'; }), ['QDG', 'curva']],
  ['eletroduto do alimentador', noQuadro((q) => { q.alimentador.eletroduto = 'E7'; }, 'VAZIO'), ['VAZIO', 'eletroduto']],
  ['comprimento sem carga', noQuadro((q) => { q.alimentador.comprimento = 50; }, 'VAZIO'), ['VAZIO', 'comprimento']],
  ['isolação sem carga', noQuadro((q) => { q.alimentador.origemCabo = HEPR; }, 'VAZIO'), ['VAZIO', 'isolacao']],
  ['reserva para crescimento sem carga', noQuadro((q) => { q.reservaPct = 20; }, 'VAZIO'), ['VAZIO', 'reservaPct']],
  ['medidor', (e) => { e.projeto.semMedidor = true; }, [null, 'medidor']],
  ['cargas a distribuir', (e) => { e.projeto.aDistribuir.push(carga({ reserva: true })); }, [null, 'aDistribuir']],
];

test.each(MUDANCAS)('%s mudou depois: dito uma vez, onde mudou; desfeito, some', (_, mudar, dito) => {
  const e = emitir(base());
  const { projeto: p, rascunhos } = structuredClone(e);
  expect(campos(e)).toEqual([]);
  mudar(e);
  expect(campos(e)).toEqual([dito]);
  expect(campos({ ...e, projeto: p, rascunhos })).toEqual([]);
});

test.each(MUDANCAS)('%s mudou, mas a emissão saiu sem o diagrama: nada a apontar', (_, mudar) => {
  const e = emitir(base(), false);
  expect(e.emissoes[0]).not.toHaveProperty('unifilar');
  mudar(e);
  // A do neutro reduzido também muda a queda, que é resultado.
  expect(campos(e).flatMap(([, ...c]) => c).filter((c) => c !== 'quedaAcumuladaPct')).toEqual([]);
});

test('ordem dos quadros ligados à origem: dita no projeto', () => {
  const e = base();
  e.projeto.quadros[1].paiId = null;
  const emitido = emitir(e);
  trocar(emitido.projeto.quadros, 'QDG', 'QD1');
  expect(campos(emitido)).toEqual([[null, 'raizes']]);
});

test('tensão que nenhum resultado usa ainda também se compara', () => {
  const e = base();
  Object.assign(e.projeto, { circuitos: [], aDistribuir: [] });
  const emitido = emitir(e);
  Object.assign(emitido.projeto, { tensaoLinha: 380, tensaoFase: 220 });
  expect(campos(emitido)).toEqual([[null, 'tensaoLinha', 'tensaoFase']]);
});

test('potência do quadro que muda sem mudar a corrente dele: dita; com a corrente, basta ela', () => {
  const e = base();
  // Mesmos VA, com outro FP.
  e.projeto.circuitos[0].cargas = [carga({ id: 'k1', unidade: 'VA' })];
  const emitido = emitir(e);
  const outraCorrente = structuredClone(emitido);
  emitido.projeto.circuitos[0].cargas[0].fp = 0.8;
  expect(campos(emitido).find(([id]) => id === 'QDG')).toContain('instalada');
  outraCorrente.projeto.circuitos[2].cargas[0].potencia = 25000;
  const doQuadro = campos(outraCorrente).find(([id]) => id === 'QD1')!;
  expect(doQuadro).toContain('ib');
  expect(doQuadro).not.toContain('instalada');
  expect(doQuadro).not.toContain('demanda');
});

test('com a seção já dita, a do neutro que a acompanha não se repete; tudo de um alvo sai numa linha só', () => {
  const e = emitir(base());
  Object.assign(e.projeto.circuitos[0], { nome: 'Copa' });
  Object.assign(e.projeto.circuitos[0].trecho, { secao: 16 });
  const [d, ...outras] = campos(e);
  expect(outras).toEqual([]);
  expect(d).toEqual(expect.arrayContaining(['c1', 'secao', 'nome']));
  expect(d).not.toContain('neutro');
  // Já ficar sem neutro é outra coisa.
  e.projeto.circuitos[0].comNeutro = false;
  expect(campos(e)[0]).toEqual(expect.arrayContaining(['secao', 'neutro']));
});

test('incluir ou excluir um circuito não acusa a ordem dos outros', () => {
  const e = emitir(base());
  e.projeto.circuitos.splice(0, 1);
  e.projeto.circuitos.unshift(circuito('novo', 'QDG', 'A', []));
  const linhas = detalharDivergenciasQuadros(e);
  expect(linhas.flatMap((d) => d.campos)).not.toContain('saidas');
  expect(linhas.filter((d) => d.presenca !== 'mantido').map((d) => d.alvoId)).toEqual(['novo', 'c1']);
});

test('o valor padrão digitado, ou o vazio, é o mesmo desenho', () => {
  const e = base();
  delete e.projeto.quadros[0].unifilar;
  Object.assign(e.projeto.circuitos[3], { nome: '' });
  const emitido = emitir(e);
  emitido.projeto.quadros[0].unifilar = { barramento: null, dps: null, reservas: 2, entrada: '  ' };
  emitido.projeto.quadros[1].local = ' – ';
  Object.assign(emitido.projeto.circuitos[3], { nome: 'Sem nome', numero: 's/nº', observacao: ' ' });
  expect(campos(emitido)).toEqual([]);
});

test('registro com menos partes: silêncio nas que faltam, e só nelas', () => {
  const e = emitir(base());
  const { unifilar } = e.emissoes[0];
  delete unifilar!.medidor;
  for (const c of unifilar!.circuitos!) delete c.nome;
  Object.assign(e.projeto, { semMedidor: true });
  Object.assign(e.projeto.circuitos[0], { nome: 'Copa', numero: '9' });
  expect(campos(e)).toEqual([['c1', 'numero']]);
  delete unifilar!.circuitos;
  expect(campos(e)).toEqual([]);
});

// ---- Leitura ----

type Solto = Record<string, any>;
const mexer = (texto: string, mudar: (unifilar: Solto) => void) => {
  const conteudo = JSON.parse(texto) as { estudo: { emissoes: Solto[] } };
  mudar(conteudo.estudo.emissoes[0].unifilar);
  return JSON.stringify(conteudo);
};

describe('ida e volta', () => {
  beforeEach(async () => {
    localStorage.clear();
    await Promise.all(banco.tables.map((t) => t.clear()));
  });

  test('por arquivo e por backup, o registro volta igual e nada diverge', async () => {
    const e = emitir(base());
    expect(versaoMinima(e)).toBe(5);
    await salvarEstudo(e);
    for (const texto of [exportarEstudo(e), (await exportarBackup()).texto]) {
      await banco.estudos.clear();
      const lido = lerArquivo(texto);
      if (!lido.ok) throw new Error(lido.mensagem);
      await importar(lido.conteudo, 'substituir');
      const volta = (await abrirEstudo(e.id)) as EstudoQuadros;
      expect(volta.emissoes).toStrictEqual(e.emissoes);
      expect(campos(volta)).toEqual([]);
    }
  });

  test('parte que esta versão não conhece: aceita, ignorada na comparação e guardada ao salvar', async () => {
    const texto = mexer(exportarEstudo(emitir(base())), (u) => {
      u.nova = { a: [1] };
      u.quadros[0].nova = 'x';
      u.circuitos[0].nova = null;
    });
    const lido = lerArquivo(texto);
    if (!lido.ok || lido.conteudo.tipo !== 'estudo') throw new Error('leitura');
    await importar(lido.conteudo, 'substituir');
    const aberto = (await abrirEstudo('quadros-1')) as EstudoQuadros;
    expect(campos(aberto)).toEqual([]);
    await salvarEstudo({ ...aberto, nome: 'Outro' });
    const { unifilar } = ((await abrirEstudo('quadros-1')) as EstudoQuadros).emissoes[0];
    expect(unifilar).toMatchObject({ nova: { a: [1] }, quadros: [{ nova: 'x' }, {}, {}, {}], circuitos: [{ nova: null }, {}, {}, {}] });
  });
});

test.each<[string, (u: Solto) => void]>([
  ['texto no lugar do registro', () => {}],
  ['medidor', (u) => { u.medidor = 'sim'; }],
  ['quadros', (u) => { u.quadros = {}; }],
  ['identificação', (u) => { delete u.quadros[0].id; }],
  ['identificação repetida', (u) => { u.circuitos[1].id = u.circuitos[0].id; }],
  ['curva', (u) => { u.circuitos[0].curva = 'Z'; }],
  ['nome', (u) => { u.circuitos[0].nome = 7; }],
  ['barramento', (u) => { u.quadros[0].barramento = 'x'; }],
  ['DPS', (u) => { u.quadros[0].dps = { classe: 'IV' }; }],
  ['saídas', (u) => { u.quadros[0].saidas = [1]; }],
  ['demanda', (u) => { u.quadros[0].demanda = { kw: '1', kva: 1 }; }],
])('o leitor recusa valor torto: %s', (caso, mudar) => {
  const texto = exportarEstudo(emitir(base()));
  expect(lerArquivo(texto).ok).toBe(true);
  const conteudo = JSON.parse(mexer(texto, mudar)) as { estudo: { emissoes: Solto[] } };
  if (caso.startsWith('texto')) conteudo.estudo.emissoes[0].unifilar = 'x';
  expect(lerArquivo(JSON.stringify(conteudo)).ok).toBe(false);
});

// ---- Projetos sorteados ----

function sortear(semente: number): EstudoQuadros {
  let s = semente;
  const um = <T,>(lista: T[]): T => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return lista[(s >>> 8) % lista.length];
  };
  const trecho = () => ({
    comprimento: um([5, 30, 90, null]), eletroduto: um(['', 'E1 ']), secao: um([null, null, 70]), curva: um(['B', 'C', 'D'] as const),
    condutoresPorFase: um([1, 1, 2]), neutroReduzido: um([false, true]),
  });
  const quadros = ['Q0', 'Q1', 'Q2', 'Q3'].map((id, i) => quadro(id, {
    nome: um([id, '', ' x ']), local: um(['', '–', 'Sala']), paiId: i ? um([null, `Q${i - 1}`, 'Q0']) : null, reservaPct: um([0, 20]), alimentador: trecho(),
    ...(um([true, false]) && { unifilar: { ...DADOS, reservas: um([null, 0, 2]), barramento: um([null, 63]), dps: um([null, DADOS.dps]) } }),
  }));
  const p: Projeto = projeto({
    quadros, ...(um([true, false]) && { semMedidor: true as const }), aDistribuir: um([[], [carga()]]),
    circuitos: Array.from({ length: 6 }, (_, i) => circuito(`c${i}`, um(quadros).id, um(['', 'A', 'AB', 'ABC']), [
      carga({ tipo: um(['agua', 'iluminacao', 'especifico']), potencia: um([0, 500, 6000]), fp: um([1, 0.83]), reserva: um([false, false, true]) }),
    ], { numero: um(['', '1', 'A 2']), nome: um(['', 'Sala']), observacao: um(['', 'x']), trecho: trecho() })),
  });
  return estudoQuadros({
    projeto: p, emissoes: [],
    rascunhos: um<EstudoQuadros['rascunhos']>([{}, { Q0: { 'unifilar:barramento': '1,', 'unifilar:tensao': '' } }, { Q1: { comprimento: '1,' } },
      { projeto: { tensaoLinha: 'x' } }]),
  });
}

test('projeto que não mudou nunca diverge do que emitiu, antes e depois de ir a um arquivo', () => {
  for (let semente = 1; semente <= 60; semente++) {
    const e = emitir(sortear(semente));
    expect([semente, detalharDivergenciasQuadros(e)]).toEqual([semente, []]);
    const lido = lerArquivo(exportarEstudo(e));
    if (!lido.ok || lido.conteudo.tipo !== 'estudo') throw new Error(`semente ${semente}`);
    expect(detalharDivergenciasQuadros(lido.conteudo.estudo as EstudoQuadros)).toEqual([]);
  }
});
