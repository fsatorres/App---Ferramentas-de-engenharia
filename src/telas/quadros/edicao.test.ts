import { exportarEstudo, lerArquivo } from '../../estudos/arquivo';
import { CABECALHO, lerColagem } from '../../modulos/quadros/colar';
import { calcularProjeto } from '../../modulos/quadros/calculo';
import { calcularComRascunhos } from '../../modulos/quadros/rascunhos';
import { novaEmissaoQuadros } from '../../estudos/emissaoQuadros';
import { salvarEstudo } from '../../estudos/estudos';
import { versaoMinima } from '../../estudos/modulos';
import { estudoQuadros, projetoComCurto } from '../../testes/quadros';
import { carga, circuito, corfio, HEPR, projeto, quadro } from '../../testes/quadros';
import type { EstudoQuadros } from '../../estudos/tipos';
import {
  adicionarCircuito, adicionarQuadro, atualizarFamilia, distribuirCarga, duplicarCircuito, enxugar, escolherFamilia, escreverDisjuntores, voltarTodosOsFatores,
  colarCircuitos, escreverAjuste, escreverCarga, escreverNaCarga, escreverNoTrecho, excluirCircuito, excluirQuadro, moverCircuito, mudarCarga, mudarInstalacao,
  escolherGeral, marcarTrafo, mudarQuadro, retirarTrafo, trafoAlterado, escreverEntrada, escreverNoUnifilar, escreverObservacao, marcarDps, mudarTrecho, tipoDaCarga,
} from './edicao';

const inicial = (): EstudoQuadros => estudoQuadros({
  rascunhos: {}, emissoes: [],
  projeto: projeto({
    quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' })],
    circuitos: [circuito('c1', 'QDG', 'A', [carga({ id: 'k1' })]), circuito('c2', 'QD1', 'A', [carga({ id: 'k2' })])],
    cabos: corfio,
  }),
});
const c = (e: EstudoQuadros, id: string) => e.projeto.circuitos.find((x) => x.id === id)!;
// O que se edita tem de poder ser gravado.
const gravavel = (e: EstudoQuadros) => salvarEstudo(e);

test('número: válido vai para o projeto e tira o rascunho; o ilegível fica como texto', async () => {
  let e = escreverNoTrecho('c1', 'comprimento', '12,')(inicial());
  expect(c(e, 'c1').trecho.comprimento).toBe(1);
  expect(e.rascunhos.c1.comprimento).toBe('12,');
  await gravavel(e);
  e = escreverNoTrecho('c1', 'comprimento', '12,5')(e);
  expect(c(e, 'c1').trecho.comprimento).toBe(12.5);
  expect(e.rascunhos).toEqual({});
});

test('vazio é null onde cabe; onde não cabe, fica o rascunho', async () => {
  let e = escreverNoTrecho('QD1', 'comprimento', '')(inicial());
  expect(e.projeto.quadros[1].alimentador.comprimento).toBeNull();
  expect(e.rascunhos).toEqual({});
  e = escreverNoTrecho('QD1', 'condutoresPorFase', '')(e);
  expect(e.projeto.quadros[1].alimentador.condutoresPorFase).toBe(1);
  expect(e.rascunhos.QD1.condutoresPorFase).toBe('');
  await gravavel(e);
});

test('escrever a potência num circuito sem carga cria a carga; o texto ilegível não zera nada', async () => {
  let e = adicionarCircuito('QDG', 'novo')(inicial());
  e = escreverCarga('novo', 'potencia', '1.5')(e);
  expect(c(e, 'novo').cargas).toHaveLength(1);
  e = escreverCarga('novo', 'potencia', '1.250')(e);
  const [k] = c(e, 'novo').cargas;
  expect(k.potencia).toBe(1.5);
  expect(e.rascunhos[k.id].potencia).toBe('1.250');
  await gravavel(e);
});

test('duplicar dá ids novos ao circuito e às cargas, leva os rascunhos e não repete o número', async () => {
  let e = escreverCarga('c1', 'potencia', 'x')(inicial());
  e = duplicarCircuito('c1')(e);
  const [, novo] = e.projeto.circuitos;
  expect(novo.id).not.toBe('c1');
  expect(novo.cargas[0].id).not.toBe('k1');
  expect(novo.numero).not.toBe(c(e, 'c1').numero);
  expect(e.rascunhos[novo.cargas[0].id]).toEqual({ potencia: 'x' });
  expect(calcularComRascunhos(e.projeto, e.rascunhos).circuitos[novo.id].dimensionado).toBeNull();
  await gravavel(e);
});

test('mover circuito só troca com os do mesmo quadro', () => {
  let e = adicionarCircuito('QDG', 'c3')(inicial());
  e = moverCircuito('c3', -1)(e);
  expect(e.projeto.circuitos.map((x) => x.id)).toEqual(['c3', 'c2', 'c1']);
});

test('excluir leva circuitos, quadros abaixo e rascunhos; o último quadro fica', () => {
  let e = adicionarQuadro('QD1', 'QD9')(inicial());
  e = escreverCarga('c2', 'potencia', 'x')(e);
  e = excluirQuadro('QD1')(e);
  expect(e.projeto.quadros.map((q) => q.id)).toEqual(['QDG']);
  expect(e.projeto.circuitos.map((x) => x.id)).toEqual(['c1']);
  expect(e.rascunhos).toEqual({});
  expect(excluirQuadro('QDG')(e)).toBe(e);
  e = excluirCircuito('c1')(e);
  expect(e.projeto.circuitos).toEqual([]);
});

test('trocar o tipo apaga o fator da carga específica e o cv', () => {
  let e = mudarCarga('k1', { ajuste: { fator: 0.5, motivo: 'm', daTabela: null } })(inicial());
  e = mudarCarga('k1', { tipo: 'motor-tri' })(e);
  expect(c(e, 'c1').cargas[0].ajuste).toBeUndefined();
  e = mudarCarga('k1', { cv: '5' })(e);
  e = mudarCarga('k1', { tipo: 'tug' })(e);
  expect(c(e, 'c1').cargas[0].cv).toBeUndefined();
});

test('distribuir leva a carga para o circuito', () => {
  let e = inicial();
  e = { ...e, projeto: { ...e.projeto, aDistribuir: [carga({ id: 'solta' })] } };
  e = distribuirCarga('solta', 'c1')(e);
  expect(e.projeto.aDistribuir).toEqual([]);
  expect(c(e, 'c1').cargas.map((x) => x.id)).toEqual(['k1', 'solta']);
});

test('fator alterado só entra com motivo; antes disso é rascunho', async () => {
  const chave = { parcela: 'especifico-k1' };
  let e = escreverAjuste(chave, { fator: '0,5' }, 1)(inicial());
  expect(c(e, 'c1').cargas[0].ajuste).toBeUndefined();
  expect(e.rascunhos.projeto).toEqual({ 'fator:especifico-k1': '0,5', 'motivo:especifico-k1': '' });
  e = escreverAjuste(chave, { motivo: 'Medição' }, 1)(e);
  expect(c(e, 'c1').cargas[0].ajuste).toEqual({ fator: 0.5, motivo: 'Medição', daTabela: 1 });
  expect(e.rascunhos).toEqual({});
  await gravavel(e);
  e = escreverAjuste(chave, { fator: '', motivo: '' }, 1)(e);
  expect(c(e, 'c1').cargas[0].ajuste).toBeUndefined();
});

test('fator do alimentador e da parcela da demanda', () => {
  let e = escreverAjuste({ quadroId: 'QD1' }, { fator: '2', motivo: 'm' }, 0.9)(inicial());
  expect(e.projeto.quadros[1].ajuste).toBeUndefined();
  expect(e.rascunhos.QD1).toEqual({ fator: '2', motivo: 'm' });
  e = escreverAjuste({ parcela: 'd1' }, { fator: '0,7', motivo: 'm' }, 0.86)(e);
  expect(e.projeto.ajustes.d1).toEqual({ fator: 0.7, motivo: 'm', daTabela: 0.86 });
});

test('trocar de cabo copia a família do catálogo e retira as sem uso', async () => {
  let e = inicial();
  const bwf = e.projeto.quadros[0].alimentador.origemCabo;
  e = enxugar(e);
  expect(new Set(e.projeto.cabos.map((x) => x.origem))).toEqual(new Set([bwf]));
  for (const id of ['QDG', 'QD1', 'c1', 'c2']) e = enxugar(escolherFamilia(id, { origemCabo: HEPR }, corfio)(e));
  expect(new Set(e.projeto.cabos.map((x) => x.origem))).toEqual(new Set([HEPR]));
  expect(c(e, 'c1').trecho.instalacao).toMatchObject({ classe: 90, tipoCabo: 'unipolar' });
  expect(c(e, 'c1').trecho.tempCondutor).toBe(90);
  expect(calcularProjeto(e.projeto).atende).toBe(true);
  // A cópia do projeto se mantém até o usuário pedir a atualização.
  const mudado = corfio.map((x) => ({ ...x, r: x.r * 2 }));
  e = escolherFamilia('c1', { origemCabo: HEPR }, mudado)(e);
  expect(e.projeto.cabos[0].r).toBe(corfio.find((x) => x.id === e.projeto.cabos[0].id)!.r);
  e = atualizarFamilia('c1', mudado)(e);
  expect(e.projeto.cabos.find((x) => x.arranjo === e.projeto.cabos[0].arranjo)!.r).toBeGreaterThan(corfio.find((x) => x.id === e.projeto.cabos[0].id)!.r);
  await gravavel(e);
});

test('conferência dos paralelos cai quando muda o que foi conferido', () => {
  let e = mudarTrecho('c1', (t) => ({ ...t, paralelosConferidos: true }))(inicial());
  expect(c(e, 'c1').trecho.paralelosConferidos).toBe(true);
  e = escreverNoTrecho('c1', 'condutoresPorFase', '3')(e);
  expect(c(e, 'c1').trecho.paralelosConferidos).toBe(false);
});

test('eletroduto e solo: rascunho sem campo some; a temperatura alterada é pedida de novo', async () => {
  let e = escreverNoTrecho('c1', 'circuitosInformados', 'x')(inicial());
  e = escreverNoTrecho('c1', 'eletroduto', 'E1')(e);
  expect(e.rascunhos).toEqual({});
  e = mudarInstalacao('c1', { metodo: '61A', tipoCabo: 'unipolar' })(e);
  expect(c(e, 'c1').trecho.instalacao).toMatchObject({ temperatura: 20, resistividadeSolo: 2.5 });
  e = escreverNoTrecho('c1', 'temperatura', '35')(e);
  e = mudarInstalacao('c1', { metodo: '7' })(e);
  expect(e.rascunhos.c1).toEqual({ temperatura: '' });
  await gravavel(e);
});

test('disjuntores: ponto e vírgula, espaço ou linha separam; vírgula é ambígua e fica por terminar', () => {
  expect(escreverDisjuntores('20; 10\n16  25')(inicial()).projeto.disjuntores).toEqual([10, 16, 20, 25]);
  for (const texto of ['10,16', '10, 16', '10; 16,', '10.16', '10.5', '10; 12.5', '10.0; 16.0']) {
    const e = escreverDisjuntores(texto)(inicial());
    expect(e.projeto.disjuntores).toEqual(inicial().projeto.disjuntores);
    expect(e.rascunhos.projeto.disjuntores).toBe(texto);
  }
});

test('fator de uma parcela do quadro: rascunho até ter o motivo, sem tocar nos outros quadros nem na instalação', async () => {
  const alvo = { quadroId: 'QD1', parcela: 'd2' };
  const antes = inicial();
  let e = escreverAjuste(alvo, { fator: '0,5' }, 0.75)(antes);
  expect(e.rascunhos).toEqual({ QD1: { 'fator:d2': '0,5', 'motivo:d2': '' } });
  expect(versaoMinima(e)).toBe(4); // já no rascunho: a 0.3.0 não teria onde o terminar
  await gravavel(e);
  e = escreverAjuste(alvo, { motivo: 'Medição' }, 0.75)(e);
  expect(e.rascunhos).toEqual({});
  expect(e.projeto.quadros[1].ajustes).toEqual({ d2: { fator: 0.5, motivo: 'Medição', daTabela: 0.75 } });
  expect([e.projeto.quadros[0], e.projeto.ajustes, e.projeto.quadros[1].ajuste]).toEqual([antes.projeto.quadros[0], {}, undefined]);
  await gravavel(e);
  expect(voltarTodosOsFatores(e).projeto.quadros).toEqual(e.projeto.quadros);
  expect(escreverAjuste(alvo, { fator: '', motivo: '' }, 0.75)(e)).toEqual(antes);
});

test('excluir o quadro leva os fatores por terminar dele', () => {
  const e = escreverAjuste({ quadroId: 'QD1', parcela: 'd2' }, { fator: '0,' }, null)(inicial());
  expect(excluirQuadro('QD1')(e).rascunhos).toEqual({});
});

test('primeiro fator da instalação já nasce só no total; o que vem da 0.3.0 continua por avisar', () => {
  const escrever = escreverAjuste({ parcela: 'd2' }, { fator: '0,5', motivo: 'm' }, null);
  const novo = escrever(inicial());
  expect(novo.projeto.fatoresSoNoTotal).toBe(true);
  expect(escreverAjuste({ parcela: 'd2' }, { fator: '', motivo: '' }, null)(novo)).toEqual(inicial());
  const antigo = inicial();
  antigo.projeto.ajustes = { d1: { fator: 0.5, motivo: 'x', daTabela: null } };
  expect(escrever(antigo).projeto.fatoresSoNoTotal).toBeUndefined();
});

test('voltar todos os fatores: os das parcelas e os das cargas específicas, com o que estiver por terminar', () => {
  const e = inicial();
  e.projeto.ajustes = { d1: { fator: 2, motivo: 'x', daTabela: null } };
  e.projeto.circuitos[0].cargas[0].ajuste = { fator: 0.5, motivo: 'y', daTabela: null };
  e.rascunhos = { projeto: { 'fator:d2': '0,', quedaInicialPct: 'x' } };
  const saida = voltarTodosOsFatores(e);
  expect(saida.projeto.ajustes).toEqual({});
  expect(saida.projeto.circuitos[0].cargas[0].ajuste).toBeUndefined();
  expect(saida.rascunhos).toEqual({ projeto: { quedaInicialPct: 'x' } });
});

test('tomada em circuito que ficou com o uso de iluminação: 2,5 mm² ao editar, duplicar, importar e colar', async () => {
  let e = inicial();
  e.projeto.circuitos[0] = circuito('c1', 'QDG', 'A', [carga({ id: 'k1', tipo: 'iluminacao', quantidade: 10, potencia: 100, fp: 0.92 })], { uso: 'iluminacao' });
  const de = (x: EstudoQuadros, id: string) => calcularComRascunhos(x.projeto, x.rascunhos).circuitos[id];
  expect(de(e, 'c1').dimensionado!.secao).toBe(1.5);
  e = tipoDaCarga('copia', 'tug')(duplicarCircuito('c1', 'copia')(e));
  const colada = lerColagem(`${CABECALHO}\n9\tCopa\tI\tTomadas de uso geral\t10\t100\t0,92\tA\t\t1`, c(e, 'c1'))[0];
  if (!colada.ok) throw new Error(colada.motivo);
  e = colarCircuitos('QDG', [colada.circuito], ['colado'])(e);
  expect(c(e, 'copia').uso).toBe('iluminacao');
  const lido = lerArquivo(exportarEstudo(e));
  if (!lido.ok || lido.conteudo.tipo !== 'estudo') throw new Error('arquivo');
  for (const x of [e, lido.conteudo.estudo as EstudoQuadros]) {
    expect(de(x, 'c1').dimensionado!.secao).toBe(1.5);
    for (const id of ['copia', 'colado']) {
      expect(de(x, id).dimensionado!.secao).toBe(2.5);
      expect(de(x, id).avisos.join()).toMatch(/uso é de iluminação/);
    }
  }
});

test('rendimento: vazio é não informado, o ilegível fica por terminar, e some com o cv ou com outro tipo', async () => {
  let e = mudarCarga('k1', { tipo: 'motor-mono' })(inicial());
  e = escreverNaCarga('k1', 'rendimento', '0,9')(e);
  expect(c(e, 'c1').cargas[0].rendimento).toBe(0.9);
  await gravavel(e);
  expect(c(escreverNaCarga('k1', 'rendimento', '')(e), 'c1').cargas[0].rendimento).toBeNull();
  await gravavel(escreverNaCarga('k1', 'rendimento', '')(e));
  e = escreverNaCarga('k1', 'rendimento', '0,')(e);
  expect(e.rascunhos.k1).toEqual({ rendimento: '0,' });
  expect(mudarCarga('k1', { cv: '1' })(e).rascunhos).toEqual({});
  const outra = mudarCarga('k1', { tipo: 'tug' })(e);
  expect(outra.rascunhos).toEqual({});
  expect(c(outra, 'c1').cargas[0].rendimento).toBeUndefined();
});

// ---- Dados do unifilar ----

const VAZIO = { barramento: null, dps: null, reservas: null, entrada: '' };

test('unifilar: o campo do quadro existe enquanto há dado, gravado ou por terminar', async () => {
  const antes = inicial();
  let e = escreverNoUnifilar('QD1', 'barramento', '12,')(antes);
  expect(e.projeto.quadros[1].unifilar).toEqual(VAZIO); // sem ele, a 0.3.1 abriria do banco e tomaria o texto por pendência
  expect(e.rascunhos).toEqual({ QD1: { 'unifilar:barramento': '12,' } });
  expect(versaoMinima(e)).toBe(5);
  await gravavel(e);
  e = escreverNoUnifilar('QD1', 'barramento', '125')(e);
  expect(e.projeto.quadros[1].unifilar).toEqual({ ...VAZIO, barramento: 125 });
  expect(e.rascunhos).toEqual({});
  await gravavel(e);
  expect(escreverNoUnifilar('QD1', 'barramento', '')(e)).toStrictEqual(antes);
  expect(escreverEntrada('QD1', '')(escreverEntrada('QD1', 'aparente')(antes))).toStrictEqual(antes);
});

test('unifilar: número que não serve ao campo fica por terminar', () => {
  const texto = (campo: 'barramento' | 'reservas', valor: string) =>
    escreverNoUnifilar('QDG', campo, valor)(inicial()).rascunhos.QDG?.[`unifilar:${campo}`];
  expect(['0', '-63', '1.250'].map((v) => texto('barramento', v))).toEqual(['0', '-63', '1.250']);
  expect(['-1', '2,5'].map((v) => texto('reservas', v))).toEqual(['-1', '2,5']);
  expect([texto('reservas', '0'), texto('barramento', '62,5')]).toEqual([undefined, undefined]);
});

test('unifilar: tirar o DPS leva os dados e os textos por terminar dele, e só dele', () => {
  const antes = escreverNoUnifilar('QDG', 'reservas', '2,')(inicial());
  let e = marcarDps('QDG', true)(antes);
  e = escreverNoUnifilar('QDG', 'tensao', '275')(e);
  e = escreverNoUnifilar('QDG', 'corrente', '20,')(e);
  expect(e.projeto.quadros[0].unifilar!.dps).toEqual({ quantidade: null, tensao: 275, classe: 'II', corrente: null });
  expect(marcarDps('QDG', false)(e)).toStrictEqual(antes);
});

test('unifilar: excluir o quadro leva os textos por terminar; duplicar copia a observação, e colar não', () => {
  expect(excluirQuadro('QD1')(escreverNoUnifilar('QD1', 'reservas', 'x')(inicial())).rascunhos).toEqual({});
  const e = duplicarCircuito('c1', 'copia')(escreverObservacao('c1', 'Temporizador')(inicial()));
  expect(c(e, 'copia').observacao).toBe('Temporizador');
  expect(escreverObservacao('c1', '')(escreverObservacao('c1', 'x')(inicial()))).toStrictEqual(inicial());
  const colada = lerColagem(`${CABECALHO}\n9\tCopa\tF\tTomadas de uso geral\t10\t100\t0,92\tA\t\t1`, c(e, 'c1'))[0];
  if (!colada.ok) throw new Error(colada.motivo);
  expect(c(colarCircuitos('QDG', [colada.circuito], ['colado'])(e), 'colado')).not.toHaveProperty('observacao');
});

test('"Atualizar e recalcular" uma família não a muda de lugar: o cabo dos circuitos novos fica o mesmo', () => {
  const de = (origem: string) => corfio.filter((x) => x.origem === origem);
  const [bwf, corfitox] = ['Corfio BWF Flexível 750 V', 'Corfio Corfitox Flexível 750 V'];
  const mudado = corfio.map((x) => ({ ...x, r: x.r * 2 }));
  for (const [primeira, segunda] of [[bwf, corfitox], [corfitox, bwf]]) {
    let e = inicial();
    e.projeto.cabos = [...de(primeira), ...de(segunda)];
    e = mudarTrecho('c1', (t) => ({ ...t, origemCabo: primeira }))(e);
    const antes = e.projeto.cabos;
    e = atualizarFamilia('c1', mudado)(e);
    expect(e.projeto.cabos.map((x) => x.origem)).toEqual(antes.map((x) => x.origem));
    expect(e.projeto.cabos[0].r).toBeCloseTo(antes[0].r * 2);
    e = adicionarCircuito('QDG', 'novo')(e);
    expect(c(e, 'novo').trecho.origemCabo).toBe(primeira);
  }
});

describe('dados do curto-circuito de cada disjuntor', () => {
  const com = () => {
    const e = estudoQuadros({ rascunhos: {}, emissoes: [], projeto: projetoComCurto() });
    const { particulares } = e.projeto.curto!;
    const { conferido } = particulares.c1;
    Object.assign(particulares, { c3: { analisar: true, linhaId: 'l2', disparo: 300, conferido }, 'c3:secundario': { ...particulares['c3:secundario'], conferido } });
    return e;
  };
  const de = (e: EstudoQuadros) => e.projeto.curto!.particulares;
  const alvos = (e: EstudoQuadros) => Object.keys(de(e)).sort();
  const TODOS = ['QD1:geral', 'c1', 'c2', 'c3', 'c3:secundario'];

  test('duplicar leva a escolha da linha e os valores próprios, nunca a conferência', async () => {
    const antes = com();
    const e = duplicarCircuito('c3', 'novo')(antes);
    expect(de(e).novo).toEqual({ analisar: true, linhaId: 'l2', disparo: 300 });
    expect(de(e)['novo:secundario']).toEqual({ disparo: 200, energia: { ik: 5, i2t: 30000, tensao: 220 } });
    for (const alvo of TODOS) expect(de(e)[alvo]).toBe(de(antes)[alvo]);
    // A cópia de um circuito analisado também é; a conferência fica no original.
    const copia = duplicarCircuito('c1', 'novo')(antes);
    expect(de(copia).novo).toEqual({ analisar: true });
    const { circuitos } = calcularComRascunhos(copia.projeto, {});
    expect([circuitos.c1, circuitos.novo].map((x) => x.curto!.interrupcao.classe)).toEqual(['atende', 'atende']);
    await gravavel(e);
  });

  test('excluir o circuito ou o quadro apaga os dele e os de baixo', () => {
    expect(alvos(excluirCircuito('c3')(com()))).toEqual(['QD1:geral', 'c1', 'c2']);
    expect(alvos(excluirQuadro('QD1')(com()))).toEqual(['c1', 'c3', 'c3:secundario']);
  });

  test('retirar o transformador ou o disjuntor geral apaga os que deixaram de existir', () => {
    expect(alvos(retirarTrafo('c3')(com()))).toEqual(['QD1:geral', 'c1', 'c2', 'c3']);
    expect(alvos(escolherGeral('QD1', null)(com()))).toEqual(['c1', 'c2', 'c3', 'c3:secundario']);
  });

  test.each<[string, (e: EstudoQuadros) => EstudoQuadros, (e: EstudoQuadros) => EstudoQuadros]>([
    ['ligar o quadro à origem e voltar', mudarQuadro('QD1', { paiId: null }), mudarQuadro('QD1', { paiId: 'QDG' })],
    ['marcar o transformador e desmarcar', marcarTrafo('QD1'), retirarTrafo('QD1')],
  ])('%s: o disjuntor geral mantém os valores próprios, o texto por terminar e o “não atende”', async (_, ida, volta) => {
    const e = com();
    de(e)['QD1:geral'] = { capacidade: { ka: 3, tensao: 380 } };
    const classe = (x: EstudoQuadros) => calcularComRascunhos(x.projeto, x.rascunhos).quadros.QD1.curtoDoGeral?.interrupcao.classe;
    expect(classe(e)).toBe('nao-atende');
    const fora = ida(e);
    expect(classe(fora)).toBeUndefined();
    // Também no que se grava enquanto ele não vale.
    const salvo = await salvarEstudo(fora) as EstudoQuadros;
    expect(de(volta(salvo))['QD1:geral']).toEqual({ capacidade: { ka: 3, tensao: 380 } });
    expect(classe(volta(salvo))).toBe('nao-atende');
    const comTexto = { ...e, rascunhos: { 'QD1:geral': { 'curto:capacidade': '4,' } } };
    expect(volta(await salvarEstudo(ida(comTexto)) as EstudoQuadros).rascunhos).toEqual(comTexto.rascunhos);
    // A revisão emitida só leva o que vale.
    expect(novaEmissaoQuadros(fora, 'x', new Date(2026, 0, 5)).curto!.particulares).not.toHaveProperty('QD1:geral');
  });

  test('retirado o disjuntor geral, o texto por terminar dele também não é gravado', async () => {
    const e = escolherGeral('QD1', null)(com());
    const salvo = await salvarEstudo({ ...e, rascunhos: { 'QD1:geral': { 'curto:capacidade': '4,' } } }) as EstudoQuadros;
    expect(salvo.rascunhos).toEqual({});
  });

  test('desmarcar o transformador pede confirmação se o disjuntor depois dele tem dados próprios', () => {
    for (const id of ['c1', 'QD1']) {
      const e = marcarTrafo(id)(com());
      expect(trafoAlterado(e, id)).toBe(false);
      const p = e.projeto;
      expect(trafoAlterado({ ...e, projeto: { ...p, curto: { ...p.curto!, particulares: { [`${id}:secundario`]: { disparo: 5 } } } } }, id)).toBe(true);
    }
  });

  test.each([true, false])('enxugar mantém a família do cabo da fonte, usada só ali (ligado: %s)', (ligado) => {
    const e = com();
    const fonte = e.projeto.curto!.fonte;
    if (fonte.modo !== 'transformador') throw new Error('fonte');
    e.projeto.curto!.ligado = ligado;
    fonte.cabo!.origemCabo = HEPR;
    const familias = (x: EstudoQuadros) => new Set(x.projeto.cabos.map((c) => c.origem));
    expect(familias(enxugar(e))).toContain(HEPR);
    fonte.cabo = null;
    expect(familias(enxugar(e))).not.toContain(HEPR);
  });

  test('os textos por terminar do disjuntor geral saem com o quadro ou com ele', () => {
    const e = { ...com(), rascunhos: { 'QD1:geral': { 'curto:capacidade': '1,' } } };
    expect(excluirQuadro('QD1')(e).rascunhos).toEqual({});
    expect(escolherGeral('QD1', null)(e).rascunhos).toEqual({});
    expect(escolherGeral('QD1', { corrente: 63 })(e).rascunhos).toEqual(e.rascunhos);
  });

  test('outra edição não os toca', () => {
    const e = com();
    expect(escreverNoTrecho('c1', 'comprimento', '9')(e).projeto.curto).toBe(e.projeto.curto);
  });
});
