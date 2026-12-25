import corfioCsv from '../../catalogo/dados/cabos-corfio-bt.csv?raw';
import prysmianCsv from '../../catalogo/dados/cabos-prysmian-bt.csv?raw';
import { lerCsv } from '../../catalogo/csv';
import { ORIGEM_PADRAO } from '../../catalogo/fabrica';
import type { Cabo } from '../../nucleo/tipos';
import { calcularProjeto } from './calculo';
import { DISJUNTORES } from './dimensionamento';
import { cabosEmUso, novoCircuito, novoProjeto, ordemDosQuadros, type Projeto, type Quadro } from './projeto';

const ler = (texto: string): Cabo[] => {
  const lido = lerCsv(texto);
  if (!lido.ok) throw new Error('planilha de cabos');
  return lido.cabos;
};
const corfio = ler(corfioCsv);
const prysmian = ler(prysmianCsv);

describe('projeto novo', () => {
  test('valores iniciais', () => {
    const p = novoProjeto([...prysmian, ...corfio]);
    expect(p).toMatchObject({
      tensaoLinha: 220, tensaoFase: 127, atividade: 'escritorio', origem: 'entrega-bt', quedaInicialPct: 0,
      desprezarLeves: false, circuitos: [], aDistribuir: [], ajustes: {}, disjuntores: DISJUNTORES,
    });
    expect(p.quadros).toHaveLength(1);
    expect(p.quadros[0]).toMatchObject({ nome: 'QDG', paiId: null, reservaPct: 0 });
    expect(p.quadros[0].alimentador).toMatchObject({
      origemCabo: ORIGEM_PADRAO, arranjo: null, comprimento: null, condutoresPorFase: 1, tempCondutor: 70,
      secao: null, disjuntor: null, eletroduto: '', circuitosInformados: null,
      paralelosConferidos: false,
      instalacao: { metodo: '7', tipoCabo: 'isolado', classe: 70, agrupamento: 'feixe' },
    });
  });

  test('copia só as famílias em uso: as duas do arranjo automático', () => {
    const p = novoProjeto([...prysmian, ...corfio]);
    expect(new Set(p.cabos.map((c) => `${c.origem}|${c.arranjo}`))).toEqual(new Set([
      `${ORIGEM_PADRAO}|2 condutores justapostos`, `${ORIGEM_PADRAO}|3 condutores em trifólio`,
    ]));
    expect(p.cabos).toHaveLength(32);
    expect(corfio).not.toContain(p.cabos[0]);
  });

  test('sem o cabo padrão, usa a primeira família, com a classe e o método dela', () => {
    const hepr = corfio.filter((c) => c.isolacao === 'HEPR');
    expect(novoProjeto(hepr).quadros[0].alimentador).toMatchObject({
      origemCabo: hepr[0].origem, arranjo: null, tempCondutor: 90, instalacao: { tipoCabo: 'unipolar', classe: 90 },
    });
    const tripolares = prysmian.filter((c) => c.arranjo === 'cabo tripolar');
    const p = novoProjeto(tripolares);
    expect(p.quadros[0].alimentador).toMatchObject({
      origemCabo: tripolares[0].origem, arranjo: 'cabo tripolar', instalacao: { metodo: '8', tipoCabo: 'multipolar' },
    });
    expect(p.cabos.length).toBeGreaterThan(0);
  });

  test('catálogo vazio: sem cabo, com pendência', () => {
    const p = novoProjeto([]);
    expect(p.quadros[0].alimentador.origemCabo).toBe('');
    expect(p.cabos).toEqual([]);
    expect(calcularProjeto(p).quadros[p.quadros[0].id].pendencias).toContain('Escolha o cabo.');
  });
});

test('circuito novo: numeração livre, uma fase com neutro e o cabo do projeto', () => {
  const p = novoProjeto(corfio);
  const id = p.quadros[0].id;
  const primeiro = novoCircuito(p, id);
  expect(primeiro).toMatchObject({ quadroId: id, numero: '1', uso: 'forca', fases: ['A'], comNeutro: true, cargas: [] });
  expect(primeiro.trecho.origemCabo).toBe(ORIGEM_PADRAO);
  const segundo = novoCircuito({ ...p, circuitos: [{ ...primeiro, numero: '2' }] }, id);
  expect(segundo.numero).toBe('3');
  expect(segundo.id).not.toBe(primeiro.id);
  // O objeto da instalação não é compartilhado.
  expect(segundo.trecho.instalacao).not.toBe(primeiro.trecho.instalacao);
});

test('cabosEmUso segue o arranjo escolhido', () => {
  const { alimentador } = novoProjeto(corfio).quadros[0];
  const plano = '3 condutores em plano, justapostos';
  const usados = cabosEmUso([{ ...alimentador, arranjo: plano }], corfio);
  expect(usados).toHaveLength(16);
  expect(usados.every((c) => c.arranjo === plano)).toBe(true);
});

describe('ordem dos quadros', () => {
  const com = (...ligacoes: [string, string | null][]): Projeto => {
    const p = novoProjeto(corfio);
    return { ...p, quadros: ligacoes.map(([id, paiId]): Quadro => ({ ...p.quadros[0], id, paiId, nome: id })) };
  };
  const ordem = (p: Projeto) => ordemDosQuadros(p)?.map((q) => q.id) ?? null;

  test('cada quadro depois do pai, com os de baixo logo a seguir', () => {
    expect(ordem(com(['c', 'b'], ['a', null], ['d', 'a'], ['b', 'a'], ['e', null]))).toEqual(['a', 'd', 'b', 'c', 'e']);
    expect(ordem(com())).toEqual([]);
  });

  test('ciclo, pai inexistente e quadro repetido: null', () => {
    expect(ordem(com(['a', 'b'], ['b', 'a']))).toBeNull();
    expect(ordem(com(['r', null], ['a', 'b'], ['b', 'a']))).toBeNull();
    expect(ordem(com(['a', 'a']))).toBeNull();
    expect(ordem(com(['a', null], ['b', 'x']))).toBeNull();
    expect(ordem(com(['a', null], ['a', null]))).toBeNull();
  });
});

test('o padrão novo é o Corfitox; projeto que já usava o BWF segue com ele nos circuitos novos', () => {
  const BWF = 'Corfio BWF Flexível 750 V';
  expect(ORIGEM_PADRAO).toBe('Corfio Corfitox Flexível 750 V');
  const doBwf = novoProjeto(corfio.filter((c) => c.origem === BWF));
  const origemDoNovo = (cabos: typeof corfio) => novoCircuito({ ...doBwf, cabos }, doBwf.quadros[0].id).trecho.origemCabo;
  const [bwf, corfitox] = [BWF, ORIGEM_PADRAO].map((o) => corfio.filter((c) => c.origem === o));
  const hepr = corfio.filter((c) => c.isolacao === 'HEPR');
  expect(origemDoNovo(bwf)).toBe(BWF);
  // Escolhidos depois num circuito: o padrão do projeto não muda.
  expect(origemDoNovo([...bwf, ...corfitox])).toBe(BWF);
  expect(origemDoNovo([...hepr, ...bwf])).toBe(BWF);
  expect(origemDoNovo([...corfitox, ...bwf])).toBe(ORIGEM_PADRAO);
  // Sem BWF nem padrão no começo, vale a primeira família, como antes.
  expect(origemDoNovo([...hepr, ...corfitox])).toBe(hepr[0].origem);
});
