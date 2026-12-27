import type { EstudoQuadros } from '../../../estudos/tipos';
import { carga, circuito, estudoQuadros, monofasico, projetoComCurto, quadro, trafoDaCarga, transformador } from '../../../testes/quadros';
import { ler, sobreposicoes } from '../../../testes/desenho';
import { LINHAS_PRONTAS } from '../linhasProntas';
import { casasNoPonto, textoDaCorrente } from '../curto';
import type { Projeto, TrafoDaCarga } from '../projeto';
import { calcularComRascunhos } from '../rascunhos';
import { desenharDiagrama, desenharFolha } from './desenho';
import { montarFolhas, type Folha } from './folhas';

const calculo = (e: EstudoQuadros) => calcularComRascunhos(e.projeto, e.rascunhos);
const folhasDe = (e: EstudoQuadros) => montarFolhas(e, calculo(e), new Date(2026, 11, 26));
const estudoCom = (projeto: Projeto, dados: Partial<EstudoQuadros> = {}) => estudoQuadros({ rascunhos: {}, projeto, ...dados });
const textos = (svg: string) => [...ler(svg).querySelectorAll('text')].map((t) => t.textContent!);
const notas = (f: Folha) => f.notas.map((n) => n.texto).join(' ');
const daSaida = (f: Folha, alvo: string) => f.saidas.find((s) => s.alvoId === alvo)!;

test('com o curto: Ik máxima no barramento de cada quadro, com os dígitos das telas', () => {
  const e = estudoCom(projetoComCurto());
  const r = calculo(e);
  const folhas = folhasDe(e);
  for (const f of folhas) {
    const { maxima } = r.curto!.quadros[f.quadroId];
    const dito = `Ik máx. ${textoDaCorrente(maxima, casasNoPonto(r.curto!, maxima))}`;
    expect(f.ik).toBe(dito);
    for (const desenhar of [desenharFolha, desenharDiagrama]) expect(textos(desenhar(f))).toContain(dito);
  }
});

test('capacidade de interrupção, com a tensão, junto de cada disjuntor', () => {
  const e = estudoCom(projetoComCurto());
  const [qdg, qd1] = folhasDe(e);
  expect(daSaida(qdg, 'c1').interrupcao).toBe('Int. 20 kA/380 V');
  // O disjuntor do alimentador aparece no quadro de cima e na entrada do de baixo.
  expect(daSaida(qdg, 'QD1').interrupcao).toBe('Int. 20 kA/380 V');
  expect(qd1.entrada!.interrupcao).toBe('Int. 20 kA/380 V');
  expect(qd1.entrada!.geralInterrupcao).toEqual({ texto: 'Int. 15 kA/380 V', alerta: false });
  expect(qdg.entrada!.interrupcao).toBe('Int. 20 kA/380 V');
  // Com transformador no circuito, o de antes e o de depois, cada um com a sua tensão.
  expect(daSaida(qdg, 'c3').interrupcao).toBe('Int. 20 kA/380 V');
  expect(daSaida(qdg, 'c3').trafo!.depois.map((x) => x.texto)).toContain('Int. 30 kA/220 V');
  for (const desenhar of [desenharFolha, desenharDiagrama]) {
    expect(textos(desenhar(qdg)).filter((t) => t === 'Int. 20 kA/380 V').length).toBeGreaterThanOrEqual(4);
    expect(textos(desenhar(qd1))).toEqual(expect.arrayContaining(['Int. 20 kA/380 V', 'Int. 15 kA/380 V']));
  }
});

// Os polos da especificação são os que a folha desenha, nos dois trechos.
test.each<[string, string, boolean, TrafoDaCarga, [string, string]]>([
  ['uma fase; depois, fase e neutro', 'A', true, monofasico({ tensaoLinha: 220, comNeutro: true, secundario: { disjuntor: 20, secao: 4 } }), ['1P 16 A C', '1P 20 A C']],
  ['duas fases; depois, dois condutores', 'AB', false, monofasico({ tensaoLinha: 220, secundario: { disjuntor: 20, secao: 4 } }), ['2P 16 A C', '2P 20 A C']],
  ['três fases nos dois', 'ABC', false, trafoDaCarga({ secundario: { disjuntor: 20, secao: 4 } }), ['3P 16 A C', '3P 20 A C']],
])('especificação com os polos da folha: %s', (_, fases, comNeutro, transformador, esperados) => {
  const p = projetoComCurto();
  p.circuitos.push(circuito('t', 'QDG', fases, [carga({ potencia: 1000 })], { comNeutro, transformador, trecho: { ...p.circuitos[0].trecho } }));
  p.curto!.particulares.t = { analisar: true };
  const e = estudoCom(p);
  const { linhas } = calculo(e).curto!;
  const saida = daSaida(folhasDe(e)[0], 't');
  const naFolha = [saida.disjuntor, saida.trafo!.depois.map((x) => x.texto).find((x) => /^\dP /.test(x))];
  expect(naFolha).toEqual(esperados);
  ['t', 't:secundario'].forEach((alvo, i) => expect(linhas[alvo].especificacao).toContain(`Disjuntor ${esperados[i].replace(' C', ', curva C')}, mínimo`));
});

test('as notas dizem o que o curto verificou, sem lista do que não; desligado, o de sempre', () => {
  const p = projetoComCurto();
  const [ligado] = folhasDe(estudoCom(p));
  expect(notas(ligado)).toContain('Curto-circuito: capacidade de interrupção dos disjuntores analisados e disparo no fim da linha. Int.: capacidade de interrupção.');
  expect(notas(ligado)).not.toMatch(/não verifica|seletividade|choques|Barramento e DPS/i);
  delete p.curto!.verificarDisparo;
  expect(notas(folhasDe(estudoCom(p))[0])).not.toContain('disparo');
  p.curto!.ligado = false;
  const [desligado] = folhasDe(estudoCom(p));
  expect(notas(desligado)).toContain('Não verifica curto-circuito, capacidade de interrupção, seletividade nem proteção contra choques.');
  expect(notas(desligado)).not.toContain('Int.');
});

test('com o curto desligado ou ausente, o desenho é o mesmo', () => {
  const desligado = projetoComCurto();
  desligado.curto!.ligado = false;
  const { curto: _, ...sem } = desligado;
  const desenhos = (p: Projeto) => folhasDe(estudoCom(p)).flatMap((f) => [desenharFolha(f), desenharDiagrama(f)]);
  expect(desenhos(desligado)).toEqual(desenhos(sem));
  expect(desenhos(sem).join('')).not.toMatch(/Ik máx|Int\. /);
});

test('linha sem curva B, C ou D: o disjuntor não leva letra em lugar nenhum da folha', () => {
  const p = projetoComCurto();
  const nsxm = LINHAS_PRONTAS.find((x) => x.nome === 'ComPacT NSXm E')!;
  p.curto!.disjuntores.push({ id: 'cx', ...structuredClone(nsxm) });
  p.curto!.particulares.c1 = { analisar: true, linhaId: 'cx' };
  const [qdg] = folhasDe(estudoCom(p));
  expect(daSaida(qdg, 'c1').disjuntor).toBe('1P 16 A');
  expect(daSaida(qdg, 'c2' in qdg ? 'c2' : 'QD1').disjuntor).toBe('3P 50 A C');
});

test('o geral que não interrompe é marcado junto da capacidade', () => {
  const p = projetoComCurto();
  p.curto!.particulares['QD1:geral'] = { capacidade: { ka: 1, tensao: 380 } };
  const qd1 = folhasDe(estudoCom(p))[1];
  expect(qd1.entrada!.geralInterrupcao).toEqual({ texto: 'Int. 1 kA/380 V', alerta: true, marca: 'NÃO ATENDE' });
  for (const desenhar of [desenharFolha, desenharDiagrama]) {
    expect(sobreposicoes(desenhar(qd1))).toEqual([]);
    expect(textos(desenhar(qd1))).toContain('NÃO ATENDE');
  }
});

test('a linha do transformador ao quadro sai nas notas da folha dele', () => {
  const p = projetoComCurto();
  Object.assign(p.quadros[1], { transformador: transformador({ secundario: { ...p.quadros[1].alimentador, comprimento: 7 } }) });
  const [qdg, qd1] = folhasDe(estudoCom(p));
  expect(notas(qd1)).toMatch(/7 m entre o transformador.*QD1.*5\.3\.5\.3 a\)/);
  expect(notas(qdg)).not.toContain('5.3.5.3');
});

test('quadro só de reserva com o geral fixo: como sem o curto, sem marca nem alerta', () => {
  const p = projetoComCurto();
  p.quadros.push({ ...quadro('QR', { paiId: 'QDG', geral: { corrente: 63 } }), alimentador: structuredClone(p.quadros[1].alimentador) });
  p.circuitos.push(circuito('r', 'QR', 'A', [carga({ reserva: true })], { trecho: structuredClone(p.circuitos[0].trecho) }));
  const e = estudoCom(p);
  const folha = folhasDe(e).find((f) => f.entrada?.geral === '3P 63 A')!;
  expect(calcularComRascunhos(p, {}).curto!.linhas).not.toHaveProperty('QR:geral');
  expect(folha.entrada!.geralInterrupcao).toBeUndefined();
  expect(textos(desenharFolha(folha))).not.toContain('PENDENTE');
});

test('sem capacidade ou sem Ik: “–”, nunca ATENDE', () => {
  const p = projetoComCurto();
  p.curto!.disjuntores = [];
  p.curto!.particulares = {};
  p.curto!.fonte = { modo: 'corrente', maxima: null, minima: null };
  for (const f of folhasDe(estudoCom(p))) {
    expect(f.ik).toBe('Ik máx. –');
    expect(f.situacao.texto).not.toBe('ATENDE');
    // Só os alimentadores são analisados aqui: os circuitos não têm marca.
    for (const s of f.saidas.filter((x) => x.alvoId !== null)) expect(s.interrupcao).toBe(s.tipo === 'quadro' ? 'Int. –' : undefined);
  }
});

const LONGO = 'Alimentação do conjunto de motobombas de recalque e da central de água gelada do edifício anexo, WWWWW MMMMM';

// Muitas saídas, transformador em quadro e em circuito, nomes longos, reprovações e pendências.
function carregado(quantas: number, nome: string, medidor: boolean, geral: boolean): EstudoQuadros {
  const p = projetoComCurto();
  const base = p.quadros[1];
  const n = nome || 'Tomadas';
  if (!medidor) p.semMedidor = true;
  p.curto!.particulares['QD1:geral'] = { capacidade: { ka: geral ? 1 : 100, tensao: 380 } };
  p.curto!.particulares.QDG = { capacidade: { ka: 100, tensao: 1000 } };
  p.quadros[0] = { ...p.quadros[0], nome: n, local: nome, unifilar: {
    barramento: 63, reservas: null, entrada: LONGO, dps: { quantidade: 4, tensao: 275, classe: 'I+II', corrente: 12.5 },
  } };
  p.quadros.push({ ...quadro('QD2', { paiId: 'QDG', nome: nome || 'QD2', unifilar: {
    barramento: 100, reservas: null, entrada: LONGO, dps: { quantidade: 4, tensao: 275, classe: 'II', corrente: 20 },
  } }), alimentador: structuredClone(base.alimentador), transformador: transformador({ nome: n, secundario: { ...base.alimentador, disjuntor: null, secao: null } }) });
  p.circuitos.push(circuito('t1', 'QD2', 'ABC', [carga({ potencia: 3000 })], { nome: n }));
  for (let i = 0; i < quantas; i++) {
    p.circuitos.push(circuito(`x${i}`, ['QDG', 'QD1', 'QD2'][i % 3], ['A', 'AB', 'ABC'][i % 3], [carga({ potencia: 1000 + i })], {
      nome: n, observacao: i % 2 ? n : '', comNeutro: true, numero: String(i + 10),
      trecho: { ...structuredClone(p.circuitos[0].trecho), comprimento: [20, 900, null][i % 3], disjuntor: null, secao: null, eletroduto: i % 4 ? '' : n },
      ...(i % 7 === 0 && { transformador: trafoDaCarga({ nome: n, secundario: structuredClone(p.circuitos[2].transformador!.secundario) }) }),
    }));
  }
  return estudoCom(p, nome ? { nome, cliente: nome, local: nome, responsavel: nome } : {});
}

describe.each([['curtos', ''], ['longos', LONGO], ['longos sem espaço', 'W'.repeat(120)]])('nomes %s', (_, nome) => {
  test.each([[0, false, false], [0, true, true], [5, true, false], [18, false, true], [40, true, true]] as const)(
    '%i saídas, medidor %s, geral reprovado %s: nada por cima de nada', (quantas, medidor, geral) => {
      for (const f of folhasDe(carregado(quantas, nome, medidor, geral))) {
        const naFolha = desenharFolha(f);
        for (const svg of [naFolha, desenharDiagrama(f)]) expect([f.titulo, f.numero, ...sobreposicoes(svg)]).toEqual([f.titulo, f.numero]);
        // O diagrama, a tabela e o carimbo continuam um abaixo do outro, dentro da folha.
        expect(ler(naFolha).getAttribute('viewBox')).toBe('0 0 420 297');
      }
    });
});
