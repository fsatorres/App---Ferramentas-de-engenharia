import type { EstudoQuadros } from '../../../estudos/tipos';
import { carga, circuito, estudoDeExemplo, estudoDoRoteiro, estudoQuadros, projeto, quadro } from '../../../testes/quadros';
import type { DadosDoUnifilar, Projeto } from '../projeto';
import { calcularComRascunhos } from '../rascunhos';
import { areasDasSaidas, desenharDiagrama, desenharFolha } from './desenho';
import { COLUNAS, montarFolhas, type Folha } from './folhas';
import { larguraDoTexto, quebrar, VERMELHO } from './simbolos';

const folhasDe = (e: EstudoQuadros) => montarFolhas(e, calcularComRascunhos(e.projeto, e.rascunhos), new Date(2026, 11, 25));
const estudoCom = (p: Partial<Projeto>, dados: Partial<EstudoQuadros> = {}) =>
  estudoQuadros({ rascunhos: {}, projeto: projeto({ quadros: [quadro('QDG')], ...p }), ...dados });

function ler(svg: string): Element {
  const documento = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(documento.querySelector('parsererror')).toBeNull();
  return documento.documentElement;
}
const textos = (raiz: Element) => [...raiz.querySelectorAll('text')].map((t) => t.textContent!);
const daSaida = (raiz: Element, alvoId: string) => [...raiz.querySelectorAll('[data-alvo]')].find((g) => g.getAttribute('data-alvo') === alvoId)!;

const LONGO = 'Alimentação do conjunto de motobombas de recalque e da central de água gelada do edifício anexo, WWWWW MMMMM';
const SEM_ESPACO = 'W'.repeat(120);
const CHEIO: DadosDoUnifilar = {
  barramento: 63, reservas: null, entrada: LONGO, dps: { quantidade: 4, tensao: 275, classe: 'I+II', corrente: 12.5 },
};

// `quantas` saídas de circuito, algumas pendentes, reprovadas e com condutores em paralelo.
function carregado(quantas: number, nome: string, unifilar: DadosDoUnifilar | undefined = undefined): EstudoQuadros {
  const n = nome || 'Tomadas';
  return estudoCom({
    quadros: [quadro('QDG', { nome: nome || 'QDG', local: nome, alimentador: { disjuntor: 800, secao: 240, condutoresPorFase: 3, circuitosInformados: 3 }, unifilar }),
      quadro('QD1', { nome: nome || 'QD1', paiId: 'QDG', alimentador: { eletroduto: nome, circuitosInformados: null } })],
    circuitos: Array.from({ length: Math.max(0, quantas) }, (_, i) => circuito(`c${i}`, 'QDG', ['A', 'AB', 'ABC'][i % 3], [carga({ potencia: 1000 + i })], {
      numero: nome ? `${i + 1} e ${n}` : String(i + 1), nome: n, comNeutro: true, observacao: i % 2 ? n : '',
      trecho: [{ eletroduto: n, circuitosInformados: null }, { comprimento: null }, { secao: 2.5, comprimento: 900 },
        { secao: 240, condutoresPorFase: 10, circuitosInformados: 10, disjuntor: 800 }, {}][i % 5],
    })),
    aDistribuir: nome ? [carga()] : [],
  }, nome ? { nome, cliente: nome, local: nome, responsavel: nome, registro: nome, art: nome, revisao: nome } : {});
}

// ---- Sobreposição ----

type Caixa = { x1: number; y1: number; x2: number; y2: number; que: string };
const n = (e: Element, a: string) => Number(e.getAttribute(a));

// Largura por excesso; altura do acento da maiúscula até a perna do “g”.
function caixas(raiz: Element): { textos: Caixa[]; tracos: Caixa[] } {
  const saida = { textos: [] as Caixa[], tracos: [] as Caixa[] };
  const traco = (que: string, x1: number, y1: number, x2: number, y2: number) => saida.tracos.push({ x1, y1, x2, y2, que });
  for (const e of raiz.querySelectorAll('text, line, rect, path, circle')) {
    expect(e.closest('[transform]')).toBeNull();
    if (e.tagName === 'text') {
      const tamanho = n(e, 'font-size');
      const largura = larguraDoTexto(e.textContent!, tamanho, e.getAttribute('font-weight') === 'bold');
      const inicio = { start: 0, middle: 0.5, end: 1 }[e.getAttribute('text-anchor') ?? 'start']!;
      const x1 = n(e, 'x') - largura * inicio;
      saida.textos.push({ x1, x2: x1 + largura, y1: n(e, 'y') - 0.9 * tamanho, y2: n(e, 'y') + 0.22 * tamanho, que: e.textContent! });
    } else if (e.tagName === 'line') traco('linha', n(e, 'x1'), n(e, 'y1'), n(e, 'x2'), n(e, 'y2'));
    else if (e.tagName === 'circle') traco('círculo', n(e, 'cx') - n(e, 'r'), n(e, 'cy') - n(e, 'r'), n(e, 'cx') + n(e, 'r'), n(e, 'cy') + n(e, 'r'));
    else if (e.tagName === 'path') {
      const v = e.getAttribute('d')!.match(/-?[\d.]+/g)!.map(Number);
      const xs = v.filter((_, i) => i % 2 === 0);
      const ys = v.filter((_, i) => i % 2);
      traco('seta', Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    } else if (!e.hasAttribute('data-fundo')) {
      const [x, y, l, a] = ['x', 'y', 'width', 'height'].map((k) => n(e, k));
      for (const [x1, y1, x2, y2] of [[x, y, x + l, y], [x, y + a, x + l, y + a], [x, y, x, y + a], [x + l, y, x + l, y + a]]) traco('borda', x1, y1, x2, y2);
    }
  }
  return saida;
}
const cruzam = (a: Caixa, b: Caixa) => {
  const [x1, x2, y1, y2] = [Math.min(b.x1, b.x2), Math.max(b.x1, b.x2), Math.min(b.y1, b.y2), Math.max(b.y1, b.y2)];
  const folga = 1e-6;
  return a.x1 < x2 - folga && x1 < a.x2 - folga && a.y1 < y2 - folga && y1 < a.y2 - folga
    // Linhas horizontais e verticais não têm espessura.
    || (x1 === x2 && x1 > a.x1 && x1 < a.x2 && y1 < a.y2 && y2 > a.y1) || (y1 === y2 && y1 > a.y1 && y1 < a.y2 && x1 < a.x2 && x2 > a.x1);
};
function sobreposicoes(svg: string): string[] {
  const raiz = ler(svg);
  const [x, y, l, a] = raiz.getAttribute('viewBox')!.split(' ').map(Number);
  const c = caixas(raiz);
  return [
    ...c.textos.flatMap((t, i) => c.textos.slice(i + 1).filter((o) => cruzam(t, o)).map((o) => `“${t.que}” e “${o.que}”`)),
    ...c.textos.flatMap((t) => c.tracos.filter((o) => cruzam(t, o)).map((o) => `“${t.que}” e ${o.que} ${o.x1},${o.y1}`)),
    ...[...c.textos, ...c.tracos].filter((t) => t.x1 < x || t.y1 < y || t.x2 > x + l || t.y2 > y + a).map((t) => `fora da folha: ${t.que}`),
  ];
}

test('o teste de sobreposição acusa texto sobre texto, sobre linha e fora da folha', () => {
  const svg = (miolo: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${miolo}</svg>`;
  const texto = (x: number, y: number) => `<text x="${x}" y="${y}" font-size="3">Tomadas</text>`;
  expect(sobreposicoes(svg(texto(10, 10) + texto(12, 11)))).toHaveLength(1);
  expect(sobreposicoes(svg(`${texto(10, 10)}<line x1="0" y1="9" x2="50" y2="9"/>`))).toHaveLength(1);
  expect(sobreposicoes(svg(texto(95, 10)))).toHaveLength(1);
  expect(sobreposicoes(svg(`${texto(10, 10)}<line x1="0" y1="12" x2="50" y2="12"/>`))).toEqual([]);
});

describe.each([['curtos', ''], ['longos', LONGO], ['longos sem espaço', SEM_ESPACO]])('nomes %s', (_, nome) => {
  test.each([0, 1, 5, 18, 40])('%i saídas: nada por cima de nada, letra de pelo menos 1,8 mm', (quantas) => {
    const folhas = [undefined, CHEIO].flatMap((dados) => folhasDe(carregado(quantas, nome, dados)));
    for (const f of folhas) {
      const naFolha = desenharFolha(f);
      for (const svg of [naFolha, desenharDiagrama(f)]) {
        expect(sobreposicoes(svg)).toEqual([]);
        const raiz = ler(svg);
        // Altura da maiúscula: 0,716 do tamanho da letra, na Arial.
        for (const t of raiz.querySelectorAll('text')) expect(n(t, 'font-size') * 0.716).toBeGreaterThanOrEqual(1.8);
        // No Word, encaixado na área de texto de uma A4 deitada: 1,5 mm.
        const [, , l, a] = raiz.getAttribute('viewBox')!.split(' ').map(Number);
        if (svg !== naFolha) expect(1.8258 * Math.min(257 / l, 160 / a)).toBeGreaterThanOrEqual(1.5);
      }
      const raiz = ler(desenharFolha(f));
      expect(raiz.getAttribute('viewBox')).toBe('0 0 420 297');
      // Diagrama, tabela e carimbo, um abaixo do outro.
      const [d, t, c] = ['diagrama', 'tabela', 'carimbo'].map((parte) => {
        const { textos: a, tracos: b } = caixas(raiz.querySelector(`[data-parte="${parte}"]`)!);
        return { topo: Math.min(...[...a, ...b].map((x) => x.y1)), base: Math.max(...[...a, ...b].map((x) => x.y2)) };
      });
      expect(d.base).toBeLessThan(t.topo);
      expect(t.base).toBeLessThan(c.topo);
    }
  });
});

// ---- Conteúdo ----

const PONTA = (e: Element) => [n(e, 'x2'), n(e, 'y2')];

test('polos e traços de cada saída, com o neutro e a proteção marcados na ponta de cima', () => {
  const e = estudoCom({
    circuitos: ['A', 'AB', 'BC', 'ABC'].flatMap((fases) => [true, false].filter((neutro) => neutro || fases !== 'A').map((comNeutro) =>
      circuito(`${fases}${comNeutro}`, 'QDG', fases, [carga()], { comNeutro }))),
  });
  const raiz = ler(desenharFolha(folhasDe(e)[0]));
  for (const c of e.projeto.circuitos) {
    const g = daSaida(raiz, c.id);
    const quantos = (tipo: string) => g.querySelectorAll(`[data-traco="${tipo}"]`).length;
    expect([quantos('fase'), quantos('neutro'), quantos('terra')]).toEqual([c.fases.length, c.comNeutro ? 1 : 0, 1]);
    expect(g.querySelectorAll('[data-traco]')).toHaveLength(c.fases.length + (c.comNeutro ? 1 : 0) + 1);
    expect(textos(g)).toContain(`${c.fases.length}P 10 A C`);
    for (const t of g.querySelectorAll('[data-traco]')) expect(n(t, 'y2')).toBeLessThan(n(t, 'y1'));
    const neutro = g.querySelector('[data-traco="neutro"]');
    if (neutro) expect([n(g.querySelector('circle')!, 'cx'), n(g.querySelector('circle')!, 'cy')]).toEqual(PONTA(neutro));
    const [, topo] = PONTA(g.querySelector('[data-traco="terra"]')!);
    expect([...g.querySelectorAll('line')].some((l) => n(l, 'y1') === topo && n(l, 'y2') === topo)).toBe(true);
  }
});

test('tudo o que a folha diz está no desenho', () => {
  for (const f of [...folhasDe(estudoDoRoteiro()), ...folhasDe(estudoDeExemplo())]) {
    const raiz = ler(desenharFolha(f));
    const ditos = textos(raiz);
    for (const l of f.linhas) {
      const g = [...raiz.querySelectorAll('[data-linha]')].find((x) => x.getAttribute('data-linha') === l.alvoId)!;
      expect(textos(g)).toEqual([...l.celulas, l.extra].filter(Boolean));
    }
    for (const t of f.totais) expect(ditos).toContain(t.rotulo);
    expect(ditos).toEqual(expect.arrayContaining([
      ...f.resumo, `Situação do quadro: ${f.situacao.texto}`, `Folha ${f.numero}/${f.total}`, 'Símbolos: IEC 60617',
      ...(f.entrada ? ['Barra de terra', f.entrada.cabo, ...f.entrada.detalhes] : []),
      ...[f.continuaNa, f.continuacaoDa].filter((x) => x !== null),
    ]));
  }
});

describe('projeto com tudo: cada texto da folha sai no desenho', () => {
  const cheio = (dados: Partial<EstudoQuadros> = {}) => {
    const e = estudoCom({
      quadros: [
        quadro('QDG', { local: 'Térreo', reservaPct: 20, alimentador: { secao: 2.5, comprimento: 30 },
          unifilar: { barramento: 20, reservas: 1, entrada: 'Eletroduto aparente', dps: { quantidade: 4, tensao: 275, classe: 'I+II', corrente: 12.5 } } }),
        quadro('QD1', { paiId: 'QDG', local: 'Sala', unifilar: { barramento: 100, reservas: null, entrada: 'Leito', dps: null } }),
      ],
      circuitos: [
        circuito('c1', 'QDG', 'A', [carga({ potencia: 3000 })], { numero: '11', nome: 'Tomadas', observacao: 'Comando', trecho: { eletroduto: 'E1', circuitosInformados: null } }),
        circuito('c2', 'QDG', 'ABC', [carga({ potencia: 9000 })], { numero: '12', nome: 'Forno', trecho: { comprimento: null } }),
        circuito('c3', 'QD1', 'BC', [carga({ potencia: 3000 })], { numero: '21', nome: 'Chuveiro' }),
      ],
      aDistribuir: [carga()],
    }, dados);
    return folhasDe(e);
  };
  const folhas = cheio();

  test.each([['folha', desenharFolha], ['só o diagrama', desenharDiagrama]])('%s', (_, desenhar) => {
    for (const f of folhas) {
      const raiz = ler(desenhar(f));
      const e = f.entrada!;
      const ditos = textos(raiz.querySelector('[data-parte="diagrama"]')!);
      const juntos = ditos.join(' ');
      expect(ditos).toEqual(expect.arrayContaining([
        e.origem, e.tensoes, e.cabo, ...e.detalhes, e.observacao, e.disjuntor, ...(e.marca ? [e.marca] : []), ...(e.disjuntorEm ? [e.disjuntorEm] : []),
        f.barramento, ...(f.dps ?? []), 'Barra de terra', f.quadro,
      ]));
      for (const t of [...f.resumo, ...f.notas.map((x) => x.texto), `Situação do quadro: ${f.situacao.texto}`]) expect(juntos).toContain(t);
      // Um disjuntor por saída, o da entrada e, num quadro ligado a outro, o geral; os traços da entrada fora das saídas.
      expect(raiz.querySelectorAll('[data-simbolo="disjuntor"]')).toHaveLength(f.saidas.filter((s) => s.tipo !== 'reserva').length + (e.geral ? 2 : 1));
      const daEntrada = [...raiz.querySelectorAll('[data-traco]')].filter((t) => !t.closest('[data-alvo]')).map((t) => t.getAttribute('data-traco'));
      expect(daEntrada).toEqual(['fase', 'fase', 'fase', 'neutro', 'terra']);
      for (const s of f.saidas) {
        if (s.tipo === 'reserva') { expect(ditos.filter((t) => t === s.destino)).toHaveLength(f.saidas.filter((x) => x.destino === s.destino).length); continue; }
        const g = daSaida(raiz, s.alvoId!);
        expect(textos(g)).toEqual(expect.arrayContaining([
          s.fases, s.disjuntor, s.destino,
          // No Word, a observação sai embaixo da linha e diz de quem é.
          ...[s.numero, s.observacao && desenhar === desenharDiagrama ? `${s.numero || s.destino}: ${s.observacao}` : s.observacao, s.marca ?? ''].filter(Boolean), [s.cabo, s.eletroduto].filter(Boolean).join(' · '),
        ]));
        expect(g.querySelectorAll('[data-simbolo="disjuntor"]')).toHaveLength(1);
      }
      // O que não está bem sai em vermelho.
      const vermelhos = [...raiz.querySelectorAll('text')].filter((t) => t.getAttribute('fill') === VERMELHO).map((t) => t.textContent!);
      const emVermelho = [...f.saidas.map((s) => s.marca), e.marca, ...f.notas.filter((x) => x.alerta).map((x) => x.texto),
        ...(f.situacao.alerta ? [`Situação do quadro: ${f.situacao.texto}`] : []), `Situação do projeto: ${f.carimbo.situacao.texto}`].filter((t) => t !== null);
      for (const t of emVermelho) expect(vermelhos.join(' ')).toContain(t);
    }
    expect([folhas[0].entrada!.marca, folhas[0].dps !== null, folhas[0].situacao.alerta]).toEqual(['NÃO ATENDE', true, true]);
  });

  test('carimbo, inteiro', () => {
    const { carimbo: c, quadro: q, numero, total } = folhas[1];
    expect(textos(ler(desenharFolha(folhas[1])).querySelector('[data-parte="carimbo"]')!)).toEqual([
      `Obra: ${c.obra}`, `Cliente: ${c.cliente}`, `Local: ${c.local}`, 'DIAGRAMA UNIFILAR', q, `Situação do projeto: ${c.situacao.texto}`,
      'Símbolos: IEC 60617', `Responsável: ${c.responsavel}`, `Registro: ${c.registro}`, `ART: ${c.art}`, `Folha ${numero}/${total}`,
      `Data: ${c.data}`, `Revisão: ${c.revisao}`,
    ]);
  });

  test('cada célula e cada total debaixo da sua coluna', () => {
    const tabela = ler(desenharFolha(folhas[0])).querySelector('[data-parte="tabela"]')!;
    const meio = new Map([...tabela.querySelectorAll('text')].slice(0, COLUNAS.length).map((t) => [t.textContent!, n(t, 'x')]));
    expect([...meio.keys()]).toEqual([...COLUNAS]);
    const conferir = (g: Element, celulas: string[], desde: number) => {
      const centrados = [...g.querySelectorAll('text[text-anchor="middle"]')].map((t) => [t.textContent, n(t, 'x')]);
      expect(centrados).toEqual(celulas.flatMap((t, i) => (t && i !== 1 && i >= desde ? [[t, meio.get(COLUNAS[i])]] : [])));
    };
    for (const l of folhas[0].linhas) conferir(tabela.querySelector(`[data-linha="${l.alvoId}"]`)!, l.celulas, 0);
    folhas[0].totais.forEach((t, i) => conferir(tabela.querySelectorAll('[data-total]')[i], t.celulas, 2));
  });

  test('só o diagrama diz a situação do projeto quando ela não é ATENDE', () => {
    const ok = folhasDe(estudoDoRoteiro())[0];
    expect(textos(ler(desenharDiagrama(ok))).join(' ')).not.toContain('Situação do projeto');
  });
});

test('disjuntor do alimentador: dentro do tracejado no primeiro quadro, fora dele nos demais', () => {
  const e = carregado(1, '');
  for (const q of e.projeto.quadros) q.geral = null; // sem o geral, a entrada tem um disjuntor só
  const folhas = folhasDe(e);
  for (const desenhar of [desenharFolha, desenharDiagrama]) {
    const dentro = folhas.map((f) => {
      const raiz = ler(desenhar(f));
      const borda = n(raiz.querySelector('rect[stroke-dasharray]')!, 'x');
      const daEntrada = [...raiz.querySelectorAll('[data-simbolo="disjuntor"]')].filter((g) => !g.closest('[data-alvo]'));
      expect(daEntrada).toHaveLength(1);
      return [...daEntrada[0].querySelectorAll('line')].every((l) => Math.min(n(l, 'x1'), n(l, 'x2')) > borda);
    });
    expect(dentro).toEqual([true, false]);
  }
  expect(textos(ler(desenharFolha(folhas[1])))).toContain('no QDG');
});

test('números de circuito com até 8 letras saem inteiros', () => {
  const numeros = ['TUG-11', 'TUG-12', 'ILUM-101', 'WWWWWWWW', 'TUG-COZINHA-1'];
  const [f] = folhasDe(estudoCom({ circuitos: numeros.map((numero, i) => circuito(`c${i}`, 'QDG', 'A', [carga()], { numero })) }));
  for (const svg of [desenharFolha(f), desenharDiagrama(f)]) {
    const raiz = ler(svg);
    expect(numeros.map((_, i) => textos(daSaida(raiz, `c${i}`))[2])).toEqual([...numeros.slice(0, 4), 'TUG-COZ…']);
    expect(sobreposicoes(svg)).toEqual([]);
  }
});

test('observação e eletroduto cortados no desenho estão inteiros na tabela', () => {
  for (const f of folhasDe(carregado(18, LONGO))) {
    const raiz = ler(desenharFolha(f));
    for (const s of f.saidas.filter((x) => x.tipo === 'circuito')) {
      const daTabela = textos([...raiz.querySelectorAll('[data-linha]')].find((g) => g.getAttribute('data-linha') === s.alvoId)!).join(' ');
      if (s.observacao) expect(daTabela).toContain(`Obs.: ${s.observacao}`);
      if (s.eletroduto) expect(daTabela).toContain(`Eletroduto: ${s.eletroduto}`);
    }
  }
});

test('os rótulos mais longos do resumo e dos totais saem inteiros', () => {
  const [f] = folhasDe(estudoCom({
    quadros: [quadro('QDG', { reservaPct: 100 / 3, ajuste: { fator: 0.1, motivo: 'Uso', daTabela: null } })],
    circuitos: [circuito('c', 'QDG', 'A', [carga({ potencia: 150000 })])],
  }));
  expect(f.resumo.at(-1)).toContain('maior trecho');
  const ditos = textos(ler(desenharFolha(f)));
  for (const t of [...f.resumo, ...f.totais.map((x) => x.rotulo)]) expect(ditos).toContain(t);
});

test.each([['curtos', ''], ['longos', LONGO]])('no Word, marca em cima da própria linha e observação com o dono: nomes %s', (_, nome) => {
  // 18 saídas mais a linha das reservas; todas com marca e observação, inclusive o quadro, que não tem número.
  const e = estudoCom({
    quadros: [quadro('QDG', { unifilar: CHEIO }), quadro('QD1', { nome: nome || 'QD1', paiId: 'QDG', alimentador: { comprimento: null }, unifilar: { ...CHEIO, entrada: 'Leito' } })],
    circuitos: Array.from({ length: 17 }, (_, i) => circuito(`c${i}`, 'QDG', ['A', 'AB', 'ABC'][i % 3], i === 4 ? [] : [carga()], {
      numero: i === 5 ? '' : String(i + 1), nome: nome || `Tomadas ${i}`, observacao: 'Comando', trecho: i % 2 ? { comprimento: null } : { secao: 2.5, comprimento: 900 },
    })),
  });
  // Um quadro sem carga diz isso na linha dele, que fica mais alta: aqui ele tem um circuito.
  e.projeto.circuitos.push(circuito('no-qd1', 'QD1', 'A', [carga()]));
  const [f] = folhasDe(e);
  expect(f.saidas.map((s) => s.tipo)).toEqual([...Array<string>(17).fill('circuito'), 'quadro', 'reserva']);
  const svg = desenharDiagrama(f);
  expect(sobreposicoes(svg)).toEqual([]);
  const raiz = ler(svg);
  const [, , l, a] = raiz.getAttribute('viewBox')!.split(' ').map(Number);
  expect(1.8258 * Math.min(257 / l, 160 / a)).toBeGreaterThanOrEqual(1.5);
  let anterior = -Infinity;
  for (const s of f.saidas.slice(0, 18)) {
    const g = daSaida(raiz, s.alvoId!);
    const daLinha = n(g.querySelector('line')!, 'y1');
    const marca = [...g.querySelectorAll('text')].find((t) => t.textContent === s.marca)!;
    expect(s.marca).toBeTruthy();
    expect(n(marca, 'y')).toBeLessThan(daLinha);
    expect(n(marca, 'y') - 0.9 * n(marca, 'font-size')).toBeGreaterThan(anterior);
    expect(marca.getAttribute('text-anchor')).toBe('end');
    // Embaixo da linha fica a observação e, à direita do tracejado, o nome que foi cortado em cima.
    const embaixo = [...g.querySelectorAll('text')].filter((t) => n(t, 'y') > daLinha && n(t, 'x') < 250).map((t) => t.textContent!);
    expect(embaixo).toHaveLength(1);
    const dono = embaixo[0].split(': ')[0];
    if (s.numero && s.numero !== 's/nº') expect(dono).toBe(s.numero);
    else expect(s.destino.startsWith(dono.replace('…', '')) && dono.length > 2).toBe(true);
    anterior = daLinha;
  }
});

test('só o diagrama: sem tabela nem carimbo, com a situação e os alertas', () => {
  const [f] = folhasDe(carregado(3, '', CHEIO));
  const ditos = textos(ler(desenharDiagrama(f)));
  expect(ditos.join(' ')).toContain(`Situação do quadro: ${f.situacao.texto}`);
  expect(ditos.join(' ')).toContain('menor que o disjuntor geral');
  expect(ditos.filter((t) => t === 'Descrição' || t.startsWith('Folha '))).toEqual([]);
});

test('pendente e reprovado: marcados por escrito, na saída e na tabela', () => {
  const [f] = folhasDe(carregado(3, ''));
  const raiz = ler(desenharFolha(f));
  for (const [id, marca] of [['c1', 'PENDENTE'], ['c2', 'NÃO ATENDE']]) {
    expect(textos(daSaida(raiz, id))).toContain(marca);
    expect(textos(raiz.querySelector(`[data-linha="${id}"]`)!)).toContain(marca);
  }
  expect(textos(daSaida(raiz, 'c1'))).toEqual(expect.arrayContaining(['cabo –', '2P –']));
  expect(textos(raiz).join(' ')).not.toMatch(/NaN|undefined|null|Infinity/);
});

test('sem fases e sem carga: legível, sem traços nem polos inventados', () => {
  const [f] = folhasDe(estudoCom({ circuitos: [circuito('c', 'QDG', '', [], { numero: '', nome: '' })] }));
  const g = daSaida(ler(desenharFolha(f)), 'c');
  expect(g.querySelectorAll('[data-traco]')).toHaveLength(0);
  expect(textos(g)).toEqual(['–', '–', 's/nº', 'cabo –', 'PENDENTE', 'Sem nome']);
});

test('medidor e DPS só quando existem; barra de terra sempre', () => {
  const tem = (f: Folha) => {
    const raiz = ler(desenharFolha(f));
    return ['medidor', 'dps', 'terra'].map((s) => raiz.querySelectorAll(`[data-simbolo="${s}"]`).length);
  };
  const [qdg, qd1] = folhasDe(carregado(1, '', CHEIO));
  expect([tem(qdg), tem(qd1)]).toEqual([[1, 1, 1], [0, 0, 1]]);
  const semMedidor = carregado(1, '');
  semMedidor.projeto.semMedidor = true;
  expect(tem(folhasDe(semMedidor)[0])).toEqual([0, 0, 1]);
});

// ---- Nomes difíceis ----

test('nomes com <, &, aspas e emoji: SVG válido e texto igual ao digitado', () => {
  const nome = `<b>"A" & 'B'</b> 🔌 ]]>`;
  const e = estudoCom({
    quadros: [quadro('QDG', { nome, local: nome, unifilar: { ...CHEIO, entrada: nome } })],
    circuitos: [circuito('a"<&', 'QDG', 'A', [carga()], { nome, numero: '<&>', observacao: nome })],
  }, { nome, cliente: nome });
  const raiz = ler(desenharFolha(folhasDe(e)[0]));
  const g = daSaida(raiz, 'a"<&');
  expect(textos(g)).toEqual(expect.arrayContaining([nome, '<&>']));
  // Na saída, a observação e o destino; na tabela, a descrição; no resumo, o local.
  expect(textos(raiz).filter((t) => t === nome).length).toBeGreaterThanOrEqual(4);
  expect(textos(raiz)).toContain(`Local: ${nome}`);
  expect(() => ler(desenharFolha(folhasDe(estudoCom({}, { nome: 'a\u0000b\u0008\ud800c' }))[0]))).not.toThrow();
});

test('nome longo: cortado com reticências no desenho e inteiro na tabela, em até duas linhas', () => {
  const e = estudoCom({ circuitos: [circuito('c', 'QDG', 'A', [carga()], { nome: LONGO })] });
  const raiz = ler(desenharFolha(folhasDe(e)[0]));
  const cortado = textos(daSaida(raiz, 'c')).find((t) => t.endsWith('…'))!;
  expect(LONGO.startsWith(cortado.slice(0, -1))).toBe(true);
  const celulas = textos(raiz.querySelector('[data-linha="c"]')!);
  expect(celulas.slice(1, 3).join(' ')).toBe(LONGO);
});

test('quebrar: não perde nada quando cabe, e corta com reticências quando não cabe', () => {
  expect(quebrar('um dois três', 1000, 2, 3)).toEqual(['um dois três']);
  const partes = quebrar('🔌'.repeat(50), 60, 2, 3);
  expect(partes).toHaveLength(2);
  expect(partes[1].endsWith('…')).toBe(true);
  expect(partes.join('')).not.toMatch(/\p{Surrogate}/u);
  expect(quebrar('', 10, 2, 3)).toEqual([]);
});

test('sem script, link externo nem foreignObject, e com fonte genérica', () => {
  const e = carregado(3, 'x" onload="alert(1)', CHEIO);
  for (const svg of folhasDe(e).flatMap((f) => [desenharFolha(f), desenharDiagrama(f)])) {
    const raiz = ler(svg);
    expect(raiz.querySelectorAll('script, foreignObject, image, use, a, style')).toHaveLength(0);
    for (const x of [raiz, ...raiz.querySelectorAll('*')]) for (const { name } of x.attributes) expect(name).not.toMatch(/^on|href/i);
    expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', '')).not.toMatch(/https?:|url\(/);
    expect(raiz.getAttribute('font-family')).toMatch(/sans-serif$/);
  }
});

test('5 quadros e 86 circuitos em menos de 200 ms, fora o cálculo', () => {
  const ids = ['QDG', 'QD1', 'QD2', 'QD3', 'QD4'];
  const e = estudoCom({
    quadros: ids.map((id, i) => quadro(id, { paiId: i ? 'QDG' : null, unifilar: CHEIO })),
    circuitos: Array.from({ length: 86 }, (_, i) => circuito(`c${i}`, ids[i % 5], 'ABC'[i % 3], [carga({ potencia: 500 })], { nome: LONGO })),
  });
  const r = calcularComRascunhos(e.projeto, {});
  const tempos = [1, 2, 3].map(() => {
    const antes = performance.now();
    montarFolhas(e, r, new Date()).forEach(desenharFolha);
    return performance.now() - antes;
  });
  expect(Math.min(...tempos)).toBeLessThan(200);
});

test('a área de cada saída cobre a linha dela, sem cobrir a vizinha, e a reserva não tem área', () => {
  for (const f of folhasDe(estudoDeExemplo())) {
    const raiz = ler(desenharFolha(f));
    const areas = areasDasSaidas(f);
    expect(areas.map((a) => a.alvoId)).toEqual(f.saidas.flatMap((s) => s.alvoId ?? []));
    areas.forEach((a, i) => {
      // O primeiro traço de cada saída é a linha que sai do barramento.
      const linhaDela = daSaida(raiz, a.alvoId).querySelector('line')!;
      expect(n(linhaDela, 'x1')).toBe(a.x);
      expect(n(linhaDela, 'y1')).toBeCloseTo(a.y + a.altura / 2, 2);
      if (i) expect(a.y).toBeGreaterThanOrEqual(areas[i - 1].y + areas[i - 1].altura - 1e-9);
    });
  }
});

test.each([[17, 0], [18, 1]])('no Word, nome de circuito cortado sai inteiro embaixo, com ou sem observação: %i circuitos e %i quadro', (quantos, quadros) => {
  const nome = 'Chuveiro do vestiário dos fundos';
  const e = estudoCom({
    quadros: [quadro('QDG', { unifilar: { ...CHEIO, reservas: 9 } }), ...(quadros ? [quadro('QD1', { paiId: 'QDG' })] : [])],
    circuitos: Array.from({ length: quantos }, (_, i) => circuito(`c${i}`, 'QDG', 'AB', [carga()], {
      nome, observacao: i % 2 ? 'Comando por temporizador e sensor de presença' : '', trecho: { secao: 2.5, comprimento: null },
    })),
  });
  const [f] = folhasDe(e);
  const svg = desenharDiagrama(f);
  expect(sobreposicoes(svg)).toEqual([]);
  const raiz = ler(svg);
  const [, , l, a] = raiz.getAttribute('viewBox')!.split(' ').map(Number);
  expect(1.8258 * Math.min(257 / l, 160 / a)).toBeGreaterThanOrEqual(1.5);
  for (const s of f.saidas.filter((x) => x.tipo === 'circuito')) {
    const g = daSaida(raiz, s.alvoId!);
    const daLinha = n(g.querySelector('line')!, 'y1');
    const embaixo = [...g.querySelectorAll('text')].filter((t) => n(t, 'y') > daLinha).map((t) => t.textContent);
    expect(embaixo).toEqual([...(s.observacao ? [`${s.numero}: ${s.observacao}`] : []), nome]);
  }
});

const NOME_DE_QUADRO = 'Quadro da casa de bombas do anexo';
test('no Word, o nome de quadro cortado na linha da saída sai inteiro na linha livre de baixo', () => {
  const e = estudoCom({
    quadros: [quadro('QDG'), quadro('QD1', { nome: NOME_DE_QUADRO, paiId: 'QDG', alimentador: { comprimento: null }, unifilar: { ...CHEIO, entrada: 'Leito' } }),
      quadro('QD2', { nome: 'QD2', paiId: 'QDG' })],
    circuitos: [circuito('c', 'QDG', 'A', [carga()])],
  });
  const svg = desenharDiagrama(folhasDe(e)[0]);
  expect(sobreposicoes(svg)).toEqual([]);
  const g = daSaida(ler(svg), 'QD1');
  const daLinha = n(g.querySelector('line')!, 'y1');
  const embaixo = [...g.querySelectorAll('text')].filter((t) => n(t, 'y') > daLinha).map((t) => t.textContent);
  expect(textos(g).filter((t) => t.startsWith('Quadro da') && !t.includes(':'))).toHaveLength(2);
  expect(embaixo).toContain(NOME_DE_QUADRO);
  // O que não foi cortado não se repete.
  expect(textos(daSaida(ler(svg), 'QD2')).filter((t) => t === 'QD2')).toHaveLength(1);
});

test('no Word, a observação de circuito sem número leva o destino, não “s/nº”', () => {
  const e = estudoCom({ circuitos: ['Sala', 'Copa'].map((nome) => circuito(nome, 'QDG', 'A', [carga()], { nome, numero: '', observacao: 'Comando' })) });
  const ditos = textos(ler(desenharDiagrama(folhasDe(e)[0])));
  expect(ditos).toEqual(expect.arrayContaining(['Sala: Comando', 'Copa: Comando']));
});

// Da Arial, em relação ao tamanho: o que sobe (maiúscula acentuada) e o que desce (perna do “g”, cedilha).
const [SOBE, DESCE] = [0.9, 0.22];
const RENTE = 0.1; // mm, do texto ao meio do traço da borda

test('cada linha de texto fica dentro da própria linha da tabela: circuitos, quadros e totais', () => {
  const comprido = 'Eletrocalha perfurada do corredor de serviço do pavimento superior até a sala técnica';
  const [f] = folhasDe(estudoCom({
    quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG', alimentador: { eletroduto: comprido, circuitosInformados: null } })],
    circuitos: [
      circuito('a', 'QDG', 'A', [carga()], { numero: '1', nome: `Bombas de recalque e pressurização do reservatório superior, com comando ${'g'.repeat(40)}` }),
      circuito('b', 'QDG', 'B', [carga()], { numero: '2', nome: 'Tomadas', observacao: comprido }),
      circuito('c', 'QD1', 'C', [carga()]),
    ],
  }));
  expect(f.linhas.at(-1)!.extra).toContain('Eletroduto:'); // o quadro de baixo é a última linha, com a faixa
  const grupos = [...ler(desenharFolha(f)).querySelectorAll('[data-linha],[data-total]')];
  expect(grupos).toHaveLength(f.linhas.length + f.totais.length);
  grupos.forEach((g) => {
    const de = n(g.querySelector('rect')!, 'y');
    const ate = de + n(g.querySelector('rect')!, 'height');
    const daFaixa = Boolean(f.linhas.find((l) => l.alvoId === g.getAttribute('data-linha'))?.extra);
    for (const t of g.querySelectorAll('text')) {
      const tamanho = n(t, 'font-size');
      expect(n(t, 'y') - SOBE * tamanho, t.textContent!).toBeGreaterThanOrEqual(de);
      // Com a faixa de baixo, folga de verdade até a linha seguinte.
      expect(n(t, 'y') + DESCE * tamanho, t.textContent!).toBeLessThanOrEqual(ate - (daFaixa && n(t, 'y') > de + 4.4 ? 0.8 : RENTE));
    }
  });
});

test('folha cheia, com quadros, marcas "no quadro" e a nota na soma: nada por cima de nada', () => {
  const folhas = folhasDe(estudoCom({
    quadros: [quadro('QDG', { unifilar: CHEIO }), ...['QD1', 'QD2'].map((id) => quadro(id, { paiId: 'QDG', unifilar: CHEIO }))],
    circuitos: [
      ...Array.from({ length: 16 }, (_, i) => circuito(`c${i}`, 'QDG', 'ABC'[i % 3], [carga()], { numero: String(i + 1), nome: LONGO, observacao: 'Comando' })),
      circuito('ruim', 'QD1', 'A', [carga({ potencia: 3000 })], { trecho: { secao: 1.5, comprimento: 300 } }),
      circuito('outro', 'QD2', 'B', [carga()], { trecho: { comprimento: null } }),
    ],
  }));
  expect(folhas[0].linhas.map((l) => l.marca)).toContain('NÃO ATENDE NO QUADRO');
  for (const f of folhas) {
    for (const svg of [desenharFolha(f), desenharDiagrama(f)]) expect(sobreposicoes(svg)).toEqual([]);
  }
});
