import type { EstudoQuadros } from '../../../estudos/tipos';
import { formatarContraLimite, paraCampo } from '../../../nucleo/numeros';
import { carga, circuito, estudoDeExemplo, estudoDoRoteiro, estudoQuadros, projeto, quadro } from '../../../testes/quadros';
import type { Circuito, DadosDoUnifilar, Projeto } from '../projeto';
import { calcularComRascunhos } from '../rascunhos';
import { situacaoDoQuadro } from '../resumo';
import type { TipoCarga } from '../tiposDeCarga';
import { COLUNAS, LINHAS_POR_FOLHA, montarFolhas, type Folha } from './folhas';

const QUANDO = new Date(2026, 11, 25, 10);
const folhasDe = (e: EstudoQuadros) => montarFolhas(e, calcularComRascunhos(e.projeto, e.rascunhos), QUANDO);
const estudoCom = (p: Partial<Projeto>, rascunhos: EstudoQuadros['rascunhos'] = {}) =>
  estudoQuadros({ rascunhos, projeto: projeto({ quadros: [quadro('QDG')], ...p }) });
const celula = (f: Folha, alvoId: string, coluna: (typeof COLUNAS)[number]) =>
  f.linhas.find((l) => l.alvoId === alvoId)!.celulas[COLUNAS.indexOf(coluna)];
const saida = (f: Folha, alvoId: string) => f.saidas.find((s) => s.alvoId === alvoId)!;
const varios = (n: number, dados: Parameters<typeof circuito>[4] = {}): Circuito[] => Array.from({ length: n }, (_, i) =>
  circuito(`c${i + 1}`, 'QDG', 'ABC'[i % 3], [carga({ potencia: 500 })], { numero: String(i + 1), ...dados }));
const DADOS: DadosDoUnifilar = { barramento: null, dps: null, reservas: null, entrada: '' };

describe('projeto do roteiro', () => {
  const [f, ...outras] = folhasDe(estudoDoRoteiro());

  test('resumo, entrada e reservas', () => {
    expect(outras).toEqual([]);
    expect(f.resumo).toEqual([
      'Local: Térreo', 'Potência instalada: 15,59 kVA (14,83 kW)', 'Fator de potência: 0,95', expect.stringMatching(/^Demanda: \d+,\d\d kVA/),
      expect.stringMatching(/^Fator de demanda: 0,\d\d/), 'Corrente do alimentador: 26,46 A',
    ]);
    expect(f.situacao).toEqual({ texto: 'ATENDE', alerta: false });
    expect(f.entrada).toMatchObject({
      origem: 'Rede', tensoes: '380/220 V · 3F+N+T', medidor: true, cabo: '3×6 (6) + T 6 mm²', disjuntor: '3P 32 A C', disjuntorEm: null, marca: null,
    });
    expect(f.entrada!.detalhes).toEqual(['PVC 70 °C · 15 m', 'queda 0,76%']);
    expect(f.saidas.filter((s) => s.tipo === 'reserva')).toHaveLength(2);
    expect([f.dps, f.barramento]).toEqual([null, null]);
  });

  test('cada circuito, no desenho e na tabela', () => {
    expect(f.linhas.map((l) => l.celulas[COLUNAS.indexOf('ΔV acum. (%)')])).toEqual(['2,08', '2,74', '2,24', '2,50', '1,62']);
    expect(f.saidas.slice(0, 5).map((s) => [s.fases, s.disjuntor, s.numero, s.cabo, s.destino])).toEqual([
      ['A', '1P 10 A C', '1', '1×1,5 (1,5) + T 1,5 mm²', 'Iluminação'],
      ['C', '1P 10 A C', '2', '1×2,5 (2,5) + T 2,5 mm²', 'Tomadas'],
      ['AB', '2P 16 A C', '3', '2×2,5 (2,5) + T 2,5 mm²', 'Chuveiro'],
      ['C', '1P 10 A C', '4', '1×2,5 (2,5) + T 2,5 mm²', 'Ar-condicionado'],
      ['ABC', '3P 10 A C', '5', '3×2,5 (2,5) + T 2,5 mm²', 'Bomba'],
    ]);
    expect(f.linhas[0].celulas).toEqual(['1', 'Iluminação', '1.000', '0,92', 'A', '220', '4,94', '1,5', '1,5', '1,5', 'PVC', '2', 'B1', '10',
      '20', '2,08', '4,94', '', '']);
    // A potência do motor é a elétrica: 3680 W no eixo / 0,85.
    expect(celula(f, 'bomba', 'Pot. (W)')).toBe('4.329');
  });

  test('totais: circuitos e demanda em linhas próprias', () => {
    const [circuitos, demanda] = f.totais;
    expect(circuitos.rotulo).toBe('Soma total');
    expect(circuitos.celulas[COLUNAS.indexOf('Pot. (W)')]).toBe('14.829');
    expect(circuitos.celulas.slice(-3)).toEqual(['27,15', '22,21', '27,50']);
    expect(demanda.rotulo).toMatch(/^Corrente demandada do quadro/);
    expect(demanda.celulas[COLUNAS.indexOf('Ib (A)')]).toBe('26,46');
  });

  test('carimbo', () => {
    expect(f.carimbo).toMatchObject({
      obra: 'Obra fictícia', cliente: 'Cliente fictício', local: 'Local', responsavel: 'Responsável', registro: 'CREA 0', art: '1',
      data: '25/12/2026', revisao: '00', situacao: { texto: 'ATENDE', alerta: false },
    });
    expect([f.quadroId, f.quadro, f.numero, f.total, f.continua]).toEqual(['QDG', 'QDG', 1, 1, false]);
  });
});

// Gerador simples com semente: os mesmos projetos em toda execução.
function sorteio(semente: number) {
  let x = semente;
  const ate = (n: number) => { x = (x * 48271) % 2147483647; return x % n; };
  return { ate, um: <T,>(itens: readonly T[]) => itens[ate(itens.length)] };
}
function projetoSorteado(semente: number): EstudoQuadros {
  const { ate, um } = sorteio(semente + 1);
  const quadros = ['QDG', 'QD1', 'QD2'].slice(0, 1 + ate(3)).map((id, i) => quadro(id, {
    paiId: i ? um(['QDG', 'QD1'].slice(0, i)) : null,
    alimentador: { comprimento: 5 + ate(60), condutoresPorFase: um([1, 1, 2]), circuitosInformados: 2 },
  }));
  const circuitos = Array.from({ length: 1 + ate(25) }, (_, i) => circuito(`c${i}`, um(quadros).id, um(['A', 'B', 'C', 'AB', 'BC', 'ABC']), [
    carga({ tipo: um(['iluminacao', 'especifico', 'agua'] satisfies TipoCarga[]), quantidade: 1 + ate(6), potencia: 200 + ate(4000), fp: um([1, 0.92, 0.8]) }),
  ], {
    ...(ate(3) === 0 && { comNeutro: true }),
    trecho: { comprimento: ate(9) ? 5 + ate(80) : null, secao: ate(5) ? null : 2.5, disjuntor: ate(7) ? null : 32, circuitosInformados: 1 + ate(3) },
  }));
  return estudoCom({ quadros, circuitos, ...(ate(2) && { tensaoLinha: 380, tensaoFase: 220 }) });
}

test('em projetos sorteados, cada número do desenho e da tabela é o do resultado', () => {
  const vistas = { atende: 0, 'nao-atende': 0, pendente: 0 };
  for (let semente = 0; semente < 60; semente++) {
    const e = projetoSorteado(semente);
    const p = e.projeto;
    const r = calcularComRascunhos(p, {});
    const folhas = montarFolhas(e, r, QUANDO);
    const saidas = folhas.flatMap((f) => f.saidas).filter((s) => s.tipo !== 'reserva');
    expect(saidas).toHaveLength(p.circuitos.length + p.quadros.length - 1);
    for (const s of saidas) {
      const f = folhas.find((x) => x.linhas.some((l) => l.alvoId === s.alvoId))!;
      const c = p.circuitos.find((x) => x.id === s.alvoId);
      const { trecho, n, neutro } = c ? { trecho: c.trecho, n: c.fases.length, neutro: c.comNeutro }
        : { trecho: p.quadros.find((q) => q.id === s.alvoId)!.alimentador, n: 3, neutro: true };
      const t = c ? r.circuitos[s.alvoId!] : r.quadros[s.alvoId!];
      const d = t.dimensionado;
      expect(s.condutores).toEqual({ fases: n, neutro });
      if (!d) {
        expect([c ? s.marca : s.marca?.includes('PENDENTE') && 'PENDENTE', s.disjuntor, s.cabo]).toEqual(['PENDENTE', `${n}P –`, 'cabo –']);
        for (const coluna of ['Fase (mm²)', 'Neutro (mm²)', 'Terra (mm²)', 'Disj. (A)', 'ΔV acum. (%)'] as const) {
          expect(celula(f, s.alvoId!, coluna)).toBe('–');
        }
        vistas.pendente++;
        continue;
      }
      const k = trecho.condutoresPorFase;
      const conjunto = `${n}×${paraCampo(d.secao)}${d.neutro === null ? '' : ` (${paraCampo(d.neutro)})`} + T ${paraCampo(d.terra)}`;
      expect(s.cabo).toBe(k > 1 ? `${k}×[${conjunto}] mm²` : `${conjunto} mm²`);
      expect(s.disjuntor).toBe(`${n}P ${paraCampo(d.in)} A C`);
      expect(celula(f, s.alvoId!, 'Ib (A)')).toBe(formatarContraLimite(t.ib, d.in));
      expect(celula(f, s.alvoId!, 'Disj. (A)')).toBe(paraCampo(d.in));
      expect(celula(f, s.alvoId!, 'Fase (mm²)')).toBe(`${k > 1 ? `${k}×` : ''}${paraCampo(d.secao)}`);
      expect(celula(f, s.alvoId!, 'Neutro (mm²)')).toBe(d.neutro === null ? 'não há' : `${k > 1 ? `${k}×` : ''}${paraCampo(d.neutro)}`);
      expect(celula(f, s.alvoId!, 'ΔV acum. (%)')).toBe(t.quedaAcumuladaPct ? formatarContraLimite(t.quedaAcumuladaPct, 5) : '–');
      if (!d.atende) { expect(s.marca).toMatch(/^NÃO ATENDE/); vistas['nao-atende']++; } else if (c ? !t.pendencias.length : situacaoDoQuadro(p, r, s.alvoId!).classe === 'atende') { expect(s.marca).toBeNull(); vistas.atende++; }
      expect(f.linhas.find((l) => l.alvoId === s.alvoId)!.marca).toBe(s.marca);
    }
  }
  expect(Math.min(...Object.values(vistas))).toBeGreaterThan(20);
});

describe('campos por terminar', () => {
  const circuitos = [circuito('c1', 'QDG', 'A', [carga({ id: 'k1', potencia: 1000 })], { numero: '1', trecho: { comprimento: 12 } })];
  const unifilar: DadosDoUnifilar = {
    barramento: 100, reservas: 3, entrada: 'Obs', dps: { quantidade: 4, tensao: 275, classe: 'II', corrente: 40 },
  };
  const com = (rascunhos: EstudoQuadros['rascunhos']) => folhasDe(estudoCom({ quadros: [quadro('QDG', { unifilar })], circuitos }, rascunhos))[0];

  test('sem rascunho, os dados do desenho saem', () => {
    const f = com({});
    expect([f.barramento, f.dps, f.saidas.filter((s) => s.tipo === 'reserva').length]).toEqual(
      ['Barramento 100 A', ['4 DPS · 275 V', 'classe II · 40 kA'], 3]);
  });

  test('do desenho: “–”, nunca o último valor, e sem virar pendência', () => {
    const f = com({ QDG: Object.fromEntries(['barramento', 'reservas', 'quantidade', 'tensao', 'corrente'].map((c) => [`unifilar:${c}`, '1,'])) });
    expect([f.barramento, f.dps]).toEqual(['Barramento – A', ['– DPS · – V', 'classe II · – kA']]);
    expect(f.saidas.filter((s) => s.tipo === 'reserva').map((s) => s.destino)).toEqual(['Espaços de reserva: –']);
    expect(f.situacao).toEqual({ texto: 'ATENDE', alerta: false });
  });

  test('comprimento e carga: o que depende deles sai “–”', () => {
    const comprimento = com({ c1: { comprimento: '12,' } });
    expect(celula(comprimento, 'c1', 'Comp. (m)')).toBe('–');
    expect([saida(comprimento, 'c1').cabo, saida(comprimento, 'c1').marca]).toEqual(['cabo –', 'PENDENTE']);
    const f = com({ k1: { potencia: '1.250' } });
    expect((['Pot. (W)', 'FP', 'Ib (A)', 'A (A)'] as const).map((c) => celula(f, 'c1', c))).toEqual(['–', '–', '–', '–']);
    expect(f.resumo.slice(1)).toEqual(['Potência instalada: –', 'Fator de potência: –', 'Demanda: –', 'Fator de demanda: –', 'Corrente do alimentador: –']);
    expect(f.totais[0].celulas.slice(-3)).toEqual(['–', '–', '–']);
    expect(f.situacao.texto).toMatch(/^PENDENTE/);
  });

  test('disjuntor e seção: o valor antigo não sai', () => {
    for (const campo of ['disjuntor', 'secao']) {
      const f = com({ c1: { [campo]: 'x' } });
      expect([saida(f, 'c1').disjuntor, saida(f, 'c1').cabo, saida(f, 'c1').marca]).toEqual(['1P –', 'cabo –', 'PENDENTE']);
    }
  });

  test('tensão por terminar', () => {
    const f = com({ projeto: { tensaoLinha: '38,,' } });
    expect(f.entrada!.tensoes).toBe('–/127 V · 3F+N+T');
    expect(f.carimbo.situacao.alerta).toBe(true);
  });
});

describe('o que não está bom não parece bom', () => {
  test('reprovado', () => {
    const [f] = folhasDe(estudoCom({ circuitos: [circuito('c1', 'QDG', 'A', [carga({ potencia: 5000 })], { trecho: { secao: 2.5, comprimento: 200 } })] }));
    expect([saida(f, 'c1').marca, f.linhas[0].marca, f.situacao, f.carimbo.situacao]).toEqual(
      ['NÃO ATENDE', 'NÃO ATENDE', { texto: 'NÃO ATENDE', alerta: true }, { texto: 'NÃO ATENDE', alerta: true }]);
  });

  test('só com cargas de reserva: não dimensionado', () => {
    const [f] = folhasDe(estudoCom({ circuitos: [...varios(1), circuito('r', 'QDG', 'B', [carga({ reserva: true })])] }));
    expect(saida(f, 'r').marca).toBe('NÃO DIMENSIONADO');
    // A carga de reserva não falta na soma.
    expect(f.totais[0].celulas.slice(-3)).toEqual(['3,94', '0,00', '0,00']);
  });

  test('problema num quadro abaixo é dito na folha do quadro de cima', () => {
    const folhas = folhasDe(estudoCom({
      quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' })],
      circuitos: [...varios(1), circuito('ruim', 'QD1', 'A', [carga({ potencia: 3000 })], { trecho: { secao: 2.5, comprimento: 300 } })],
    }));
    expect(folhas[0].situacao.texto).toBe('NÃO ATENDE'); // o de cima não atende enquanto o de baixo não atende
    expect(folhas[0].notas).toContainEqual({ texto: 'Quadros abaixo deste que não atendem, têm pendência ou não foram dimensionados: QD1.', alerta: true });
    expect(folhas[1].entrada).toMatchObject({ origem: 'Vem de QDG', medidor: false, disjuntorEm: 'no QDG' });
    expect(folhas[1].entrada!.disjuntor).toBe(saida(folhas[0], 'QD1').disjuntor);
    expect(saida(folhas[0], 'QD1')).toMatchObject({ tipo: 'quadro', fases: 'ABC', destino: 'QD1' });
  });

  test('problema no alimentador de cima é dito, com o nome, nas folhas de todos os de baixo', () => {
    const folhas = folhasDe(estudoCom({
      quadros: [quadro('QDG', { alimentador: { secao: 2.5 } }), quadro('QD1', { paiId: 'QDG' }), quadro('QD2', { paiId: 'QD1' })],
      circuitos: [circuito('c', 'QD2', 'ABC', [carga({ potencia: 20000 })])],
    }));
    const nota = { texto: 'Alimentador acima deste quadro com problema: QDG (NÃO ATENDE).', alerta: true };
    expect(folhas.map((f) => f.notas.some((x) => x.texto === nota.texto && x.alerta))).toEqual([false, true, true]);
    const pendente = folhasDe(estudoCom({
      quadros: [quadro('QDG', { alimentador: { comprimento: null } }), quadro('QD1', { paiId: 'QDG' })], circuitos: [circuito('c', 'QD1', 'A', [carga()])],
    }));
    expect(pendente[1].notas[0].texto).toBe('Alimentador acima deste quadro com problema: QDG (PENDENTE).');
  });

  test('barramento de um quadro ligado a outro, sem o geral: compara com o disjuntor do alimentador', () => {
    const folhas = folhasDe(estudoCom({
      quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG', geral: null, unifilar: { ...DADOS, barramento: 5 } })], circuitos: [circuito('c', 'QD1', 'A', [carga()])],
    }));
    expect(folhas[1].notas[0].texto).toBe('Barramento de 5 A menor que o disjuntor do alimentador, de 10 A.');
  });

  test('cargas a distribuir, barramento menor e reservas abaixo do mínimo viram notas', () => {
    const [f] = folhasDe(estudoCom({
      quadros: [quadro('QDG', { alimentador: { disjuntor: 100, secao: 50 }, unifilar: { ...DADOS, barramento: 63, reservas: 1 } })],
      circuitos: varios(3), aDistribuir: [carga()],
    }));
    const alertas = f.notas.filter((n) => n.alerta).map((n) => n.texto);
    expect(alertas).toEqual([
      'Barramento de 63 A menor que o disjuntor geral de 100 A.',
      'Espaços de reserva: 1, abaixo do mínimo de 2 da NBR 5410, Tabela 59.',
      expect.stringContaining('há uma carga a distribuir'),
    ]);
  });

  test('quadros em círculo: há folhas, todas pendentes e sem números', () => {
    const folhas = folhasDe(estudoCom({ quadros: [quadro('X', { paiId: 'Y' }), quadro('Y', { paiId: 'X' })], circuitos: [] }));
    expect(folhas.map((f) => f.situacao.alerta)).toEqual([true, true]);
    expect(folhas[0].resumo[1]).toBe('Potência instalada: –');
  });
});

describe('quadro vazio e circuitos incompletos', () => {
  test('vazio', () => {
    const [f] = folhasDe(estudoCom({ circuitos: [] }));
    expect([f.linhas, f.saidas.length, f.situacao.alerta]).toEqual([[], 2, true]);
    expect(f.totais[0].celulas.slice(-3)).toEqual(['–', '–', '–']);
  });

  test('sem carga, sem número, sem nome e sem fases', () => {
    const [f] = folhasDe(estudoCom({ circuitos: [circuito('c', 'QDG', '', [], { numero: ' ', nome: ' ', comNeutro: true })] }));
    expect(saida(f, 'c')).toMatchObject({
      fases: '–', disjuntor: '–', condutores: null, numero: 's/nº', cabo: 'cabo –', destino: 'Sem nome', marca: 'PENDENTE',
    });
    expect(celula(f, 'c', 'Tensão (V)')).toBe('–');
  });
});

describe('corrente do alimentador', () => {
  const com = (reservaPct: number, fator: number | null, n = 1) => folhasDe(estudoCom({
    quadros: [quadro('QDG', { reservaPct, ...(fator !== null && { ajuste: { fator, motivo: 'Uso', daTabela: null } }) })],
    circuitos: Array.from({ length: n }, (_, i) => circuito(`c${i}`, 'QDG', 'A', [carga({ potencia: 5000 })])),
  }))[0];

  test('a do maior trecho ligado não é dita com reserva', () => {
    const f = com(20, 0.5);
    expect(f.resumo.at(-1)).toBe('Corrente do alimentador: 39,37 A (a do maior trecho ligado)');
    expect(f.totais[1].rotulo).toBe('Corrente demandada do quadro (A, B, C com reserva de 20%; Ib: maior trecho)');
    expect([f.totais[1].celulas[COLUNAS.indexOf('Ib (A)')], ...f.totais[1].celulas.slice(-3)]).toEqual(['39,37', '23,62', '0,00', '0,00']);
  });

  test('a da demanda, com a reserva arredondada', () => {
    const f = com(100 / 3, null, 2);
    expect(f.resumo.at(-1)).toMatch(/ A \(com reserva de 33,33%\)$/);
    expect(f.totais[1].rotulo).toBe('Corrente demandada do quadro, com reserva de 33,33%');
  });
});

test('observação e eletroduto longos demais para o desenho vão inteiros para a tabela', () => {
  const longo = 'Comando por temporizador e fotocélula, com chave seletora manual e automática no próprio quadro';
  const [f] = folhasDe(estudoCom({ circuitos: [
    circuito('a', 'QDG', 'A', [carga()], { observacao: longo, trecho: { eletroduto: longo, circuitosInformados: null } }),
    circuito('b', 'QDG', 'B', [carga()], { observacao: 'Comando por temporizador', trecho: { eletroduto: 'E1', circuitosInformados: null } }),
  ] }));
  expect(f.linhas.map((l) => l.extra)).toEqual([`Obs.: ${longo} · Eletroduto: ${longo}`, '']);
});

describe('continuação', () => {
  test('a quantidade por folha é constante; a numeração é do projeto', () => {
    expect(LINHAS_POR_FOLHA).toBe(18);
    const folhas = folhasDe(estudoCom({
      quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' })], circuitos: [...varios(40), circuito('d', 'QD1', 'A', [carga()])],
    }));
    expect(folhas.map((f) => [f.quadroId, f.numero, f.total, f.continua, f.saidas.length])).toEqual([
      ['QDG', 1, 4, true, 18], ['QDG', 2, 4, true, 18], ['QDG', 3, 4, false, 12], ['QD1', 4, 4, false, 3],
    ]);
    expect(folhas.map((f) => [f.continuaNa, f.continuacaoDa])).toEqual([
      ['continua na folha 2', null], ['continua na folha 3', 'continuação da folha 1'], [null, 'continuação da folha 2'], [null, null],
    ]);
    // A entrada só na primeira; os totais só na última, com todos os circuitos.
    expect(folhas.map((f) => f.entrada !== null)).toEqual([true, false, false, true]);
    expect(folhas.slice(0, 3).map((f) => f.totais.map((t) => t.rotulo))).toEqual([
      ['Totais na folha 3'], ['Totais na folha 3'],
      ['Soma total das folhas 1 a 3', expect.stringMatching(/^Corrente demandada/)],
    ]);
    expect(folhas[2].totais[0].celulas[COLUNAS.indexOf('Pot. (W)')]).toBe('21.000'); // 40 circuitos e o quadro de baixo
  });

  test('circuitos antes dos quadros, reservas no fim', () => {
    const [f] = folhasDe(estudoDeExemplo());
    const tipos = f.saidas.map((s) => s.tipo);
    expect(tipos).toEqual([...Array<string>(14).fill('circuito'), 'quadro', 'reserva']);
    expect(f.saidas.at(-1)!.destino).toBe('4 espaços de reserva');
  });

  test.each([[14, 18, 'Reserva'], [15, 16, '4 espaços de reserva'], [18, 19, '4 espaços de reserva'], [19, 18, null]])(
    '%i circuitos: nenhuma folha só de reservas', (n, naPrimeira, ultima) => {
      const folhas = folhasDe(estudoCom({ circuitos: varios(n) }));
      expect([folhas.length, folhas[0].saidas.length]).toEqual([ultima ? 1 : 2, naPrimeira]);
      if (ultima) expect(folhas[0].saidas.at(-1)!.destino).toBe(ultima);
      expect(folhas.every((f) => f.linhas.length > 0)).toBe(true);
    });

  test('textos que enchem a tabela passam saídas para a folha seguinte, sem perder nenhuma', () => {
    const folhas = folhasDe(estudoCom({ circuitos: varios(18, { observacao: 'Observação '.repeat(60) }) }));
    expect(folhas.length).toBeGreaterThan(1);
    expect(folhas.flatMap((f) => f.linhas.map((l) => l.alvoId))).toEqual(varios(18).map((c) => c.id));
    expect(folhas.flatMap((f) => f.saidas.flatMap((s) => s.alvoId ?? []))).toEqual(varios(18).map((c) => c.id));
  });

  test('um número absurdo de reservas não gera folhas sem fim', () => {
    const folhas = folhasDe(estudoCom({ quadros: [quadro('QDG', { unifilar: { ...DADOS, reservas: 1e6 } })], circuitos: varios(1) }));
    expect([folhas.length, folhas[0].saidas[1].destino]).toEqual([1, '1000000 espaços de reserva']);
  });
});
