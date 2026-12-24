import type { Cabo } from '../../nucleo/tipos';
import { equacao } from '../../relatorio/equacao';
import {
  agrupamentosDoMetodo, calcularAmpacidade, classeDaIsolacao, sugerirTipo, type Instalacao,
} from './calculo';
import { METODOS, type TipoCabo } from './metodos';
import { explicarVao } from './rotulos';
import { TABELA_42 } from './tabelas';

type CaboDaTabela = Parameters<typeof calcularAmpacidade>[1];

const base: Instalacao = {
  metodo: '7', tipoCabo: 'isolado', classe: 70, condutoresCarregados: 2, agrupamento: 'feixe', circuitos: 1,
  temperatura: 30,
};
const enterrado: Instalacao = {
  metodo: '61A', tipoCabo: 'unipolar', classe: 90, condutoresCarregados: 3, agrupamento: 'eletrodutos-enterrados',
  circuitos: 3, distancia: 'nula', temperatura: 20, resistividadeSolo: 2.5,
};
const direto: Instalacao = { ...enterrado, metodo: '63', agrupamento: 'diretamente-enterrados', circuitos: 1 };
const arLivre: Instalacao = { ...base, metodo: '13', tipoCabo: 'unipolar' };

const cobre = (secao: number): CaboDaTabela => ({ material: 'cobre', secao });

function ok(i: Instalacao, cabo: number | CaboDaTabela, n = 1) {
  const saida = calcularAmpacidade(i, typeof cabo === 'number' ? cobre(cabo) : cabo, n);
  if (!saida.ok) throw new Error(JSON.stringify(saida.erros));
  return saida.resultado;
}
const iz = (i: Instalacao, cabo: number | CaboDaTabela, n = 1) => ok(i, cabo, n).iz;
function campos(i: Instalacao, cabo: number | CaboDaTabela = 35, n = 1): string[] {
  const saida = calcularAmpacidade(i, typeof cabo === 'number' ? cobre(cabo) : cabo, n);
  return saida.ok ? [] : saida.erros.map((e) => e.campo);
}
const fatores = (i: Instalacao, secao = 35) => ok(i, secao).fatores.map((f) => f.valor);

describe('casos de conferência', () => {
  test('condutor isolado em eletroduto na alvenaria', () => {
    expect(iz(base, 2.5)).toBe(24);
    expect(iz({ ...base, circuitos: 15 }, 2.5)).toBeCloseTo(10.8, 10);
    expect(iz({ ...base, circuitos: 15 }, 6)).toBeCloseTo(18.45, 10);
    expect(iz({ ...base, circuitos: 15 }, 10)).toBeCloseTo(25.65, 10);
    expect(iz({ ...base, condutoresCarregados: 3, circuitos: 3, temperatura: 35 }, 16)).toBeCloseTo(44.744, 10);
  });
  test('eletrodutos enterrados', () => {
    expect(iz(enterrado, 35)).toBeCloseTo(85.4, 10);
  });
  test('4 condutores carregados', () => {
    const r = ok({ ...base, tipoCabo: 'unipolar', classe: 90, condutoresCarregados: 4 }, 70);
    expect(r.iTabela).toBe(222);
    expect(r.referencia).toBe('B1');
    expect(r.iz).toBeCloseTo(190.92, 10);
  });
  test('condutores em paralelo multiplicam a capacidade', () => {
    expect(iz({ ...base, circuitos: 3 }, 10, 3)).toBeCloseTo(57 * 0.7 * 3, 10);
  });
});

describe('coluna das Tabelas 36 a 39', () => {
  test.each([
    ['1', 'isolado', 'A1', 61, 56], ['2', 'multipolar', 'A2', 57, 52], ['7', 'isolado', 'B1', 76, 68],
    ['8', 'multipolar', 'B2', 69, 62], ['11', 'unipolar', 'C', 85, 76], ['63', 'unipolar', 'D', 81, 67],
    ['13', 'multipolar', 'E', 94, 80],
  ] as const)('método %s, %s: %s', (metodo, tipoCabo, referencia, dois, tres) => {
    const i: Instalacao = {
      ...base, metodo, tipoCabo, temperatura: metodo === '63' ? 20 : 30, resistividadeSolo: 2.5,
      agrupamento: metodo === '63' ? 'diretamente-enterrados' : 'feixe',
    };
    expect(ok(i, 16)).toMatchObject({ referencia, iTabela: dois, iz: dois });
    expect(ok({ ...i, condutoresCarregados: 3 }, 16)).toMatchObject({ referencia, iTabela: tres });
  });

  test('alumínio e isolação de 90 °C', () => {
    expect(ok(base, { material: 'aluminio', secao: 16 }).iTabela).toBe(60);
    expect(ok({ ...base, classe: 90 }, { material: 'aluminio', secao: 1000 }).iTabela).toBe(1061);
    expect(ok({ ...enterrado, circuitos: 1 }, 35).iTabela).toBe(122);
  });

  test('F: 2 carregados, trifólio e plano', () => {
    expect(ok(arLivre, 16)).toMatchObject({ referencia: 'F', iTabela: 99 });
    const tres: Instalacao = { ...arLivre, condutoresCarregados: 3 };
    expect(ok({ ...tres, disposicao: 'trifolio' }, 16).iTabela).toBe(82);
    expect(ok({ ...tres, disposicao: 'plano' }, 16).iTabela).toBe(85);
    expect(ok({ ...tres, disposicao: 'trifolio', condutoresCarregados: 4 }, 16).iz).toBeCloseTo(82 * 0.86, 10);
    expect(campos(tres)).toEqual(['disposicao']);
    expect(campos({ ...tres, disposicao: 'horizontal' })).toEqual(['disposicao']);
  });

  test('G: horizontal e vertical; 2 carregados usam a coluna de 3, com aviso', () => {
    const g: Instalacao = { ...base, metodo: '18', condutoresCarregados: 3, disposicao: 'horizontal' };
    expect(ok(g, 16)).toMatchObject({ referencia: 'G', iTabela: 110, avisos: [] });
    expect(ok({ ...g, disposicao: 'vertical' }, 16).iTabela).toBe(97);
    const dois = ok({ ...g, condutoresCarregados: 2 }, 16);
    expect(dois.iTabela).toBe(110);
    expect(dois.avisos).toHaveLength(1);
    expect(campos({ ...g, disposicao: 'trifolio' })).toEqual(['disposicao']);
    expect(campos({ ...g, disposicao: undefined })).toEqual(['disposicao']);
  });
});

describe('temperatura (Tabela 40)', () => {
  test('entre linhas vale a temperatura maior; abaixo de 10 °C, a de 10 °C', () => {
    expect(fatores({ ...base, temperatura: 32 })[0]).toBe(0.94);
    expect(fatores({ ...base, temperatura: 27 })[0]).toBe(1);
    expect(fatores({ ...base, temperatura: -5 })[0]).toBe(1.22);
    expect(fatores({ ...base, classe: 90, temperatura: 80 })[0]).toBe(0.41);
    expect(fatores({ ...enterrado, temperatura: 30 })[0]).toBe(0.93);
    expect(fatores({ ...enterrado, temperatura: 21 })[0]).toBe(0.96);
  });
  test('acima da última linha da classe é recusado', () => {
    expect(campos({ ...base, temperatura: 65 })).toEqual(['temperatura']);
    expect(campos({ ...base, temperatura: 60.5 })).toEqual(['temperatura']);
    expect(campos({ ...base, classe: 90, temperatura: 81 })).toEqual(['temperatura']);
    expect(campos({ ...base, temperatura: NaN })).toEqual(['temperatura']);
  });
});

describe('solo (Tabela 41)', () => {
  const solo = (resistividadeSolo: number) => ok({ ...enterrado, resistividadeSolo }, 35).fatores[2].valor;
  test('entre colunas vale a resistividade maior; abaixo de 1, a de 1', () => {
    expect([0.5, 1, 1.2, 1.5, 2, 2.2, 2.5, 2.6, 3].map(solo)).toEqual([1.18, 1.18, 1.1, 1.1, 1.05, 1, 1, 0.96, 0.96]);
  });
  test('acima de 3, ausente ou não positiva é recusada', () => {
    for (const resistividadeSolo of [3.1, 0, -1, NaN, undefined]) {
      expect(campos({ ...enterrado, resistividadeSolo })).toEqual(['resistividadeSolo']);
    }
  });
  test('cabo diretamente enterrado acima de 2,5 usa 0,90, do guia, com aviso', () => {
    const r = ok({ ...direto, resistividadeSolo: 3 }, 35);
    expect(r.fatores[2]).toMatchObject({ valor: 0.9 });
    expect(r.fatores[2].tabela).toContain('Guia');
    expect(r.avisos).toHaveLength(1);
    expect(ok({ ...direto, resistividadeSolo: 2.5 }, 35).avisos).toEqual([]);
    expect(campos({ ...direto, resistividadeSolo: 3.5 })).toEqual(['resistividadeSolo']);
  });
  test('fora do método D a resistividade é ignorada', () => {
    expect(iz({ ...base, resistividadeSolo: 9 }, 2.5)).toBe(24);
  });
});

describe('agrupamento', () => {
  const agrupado = (i: Instalacao, circuitos: number) => ok({ ...i, circuitos }, 35).fatores[1].valor;

  test('Tabela 42, pelas faixas', () => {
    expect([1, 2, 9, 11, 12, 15, 16, 19, 20, 40].map((n) => agrupado(base, n)))
      .toEqual([1, 0.8, 0.5, 0.5, 0.45, 0.45, 0.41, 0.41, 0.38, 0.38]);
    const c: Instalacao = { ...base, metodo: '11', tipoCabo: 'unipolar' };
    expect(agrupado({ ...c, agrupamento: 'camada-parede' }, 30)).toBe(0.7);
    expect(agrupado({ ...c, metodo: '11A', agrupamento: 'camada-teto' }, 1)).toBe(0.95);
    expect(agrupado({ ...c, metodo: '11A', agrupamento: 'camada-teto' }, 7)).toBe(0.63);
    expect(agrupado({ ...arLivre, agrupamento: 'bandeja-perfurada' }, 4)).toBe(0.77);
    expect(agrupado({ ...arLivre, metodo: '16', agrupamento: 'leito' }, 12)).toBe(0.78);
  });

  test('Tabela 45: multipolar e unipolar têm partes diferentes', () => {
    const multi: Instalacao = { ...enterrado, metodo: '61', tipoCabo: 'multipolar' };
    expect(agrupado(multi, 3)).toBe(0.75);
    expect(agrupado(enterrado, 3)).toBe(0.7);
    expect(agrupado({ ...enterrado, distancia: '1,0' }, 2)).toBe(0.95);
    expect(agrupado({ ...enterrado, distancia: '0,25' }, 13)).toBe(0.54);
  });

  test('Tabela 44, e a linha seguinte quando falta o número', () => {
    const d: Instalacao = { ...direto, distancia: '0,125' };
    expect([2, 6, 7, 10, 12, 13, 17, 20].map((n) => agrupado(d, n)))
      .toEqual([0.85, 0.6, 0.59, 0.51, 0.51, 0.47, 0.44, 0.44]);
    expect(agrupado({ ...direto, distancia: 'diametro' }, 3)).toBe(0.7);
  });

  test('enterrados: 1 circuito não reduz nem pede distância', () => {
    expect(agrupado({ ...enterrado, distancia: undefined }, 1)).toBe(1);
    expect(agrupado({ ...direto, distancia: undefined }, 1)).toBe(1);
  });

  test('de 7 a 20 enterrados vem do guia, com aviso', () => {
    expect(ok({ ...enterrado, circuitos: 6 }, 35).avisos).toEqual([]);
    const r = ok({ ...enterrado, circuitos: 7 }, 35);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toContain('IEC 60364-5-52');
    expect(r.fatores[1].tabela).toContain('Guia');
    expect(r.passos.at(-1)!.referencia).toContain('Guia');
  });

  test.each([
    ['44, unipolar', { ...direto, tipoCabo: 'unipolar' }, ['nula', 'diametro', '0,125', '0,25', '0,5']],
    ['44, multipolar', { ...direto, tipoCabo: 'multipolar' }, ['nula', 'diametro', '0,125', '0,25', '0,5']],
    ['45, unipolar', enterrado, ['nula', '0,25', '0,5', '1,0']],
    ['45, multipolar', { ...enterrado, metodo: '61', tipoCabo: 'multipolar' }, ['nula', '0,25', '0,5', '1,0']],
  ] as const)('Tabela %s: de 1 a 20 circuitos, o fator nunca aumenta', (_, instalacao, distancias) => {
    for (const distancia of distancias) {
      const serie = Array.from({ length: 20 }, (__, k) => agrupado({ ...instalacao, distancia }, k + 1));
      for (let k = 1; k < serie.length; k++) {
        expect(serie[k], `${distancia}, ${k + 1} circuitos`).toBeLessThanOrEqual(serie[k - 1]);
      }
    }
  });

  test('acima de 6, o valor do guia é limitado ao da norma para 6 circuitos', () => {
    const multi: Instalacao = { ...enterrado, metodo: '61', tipoCabo: 'multipolar', distancia: '1,0' };
    for (const circuitos of [7, 12, 20]) {
      const r = ok({ ...multi, circuitos }, 35);
      expect(r.fatores[1]).toMatchObject({ valor: 0.8, tabela: 'Tabela 45' });
      expect(r.avisos).toHaveLength(1);
      expect(r.avisos[0]).toContain('adotado o valor da norma para 6 circuitos');
      expect(r.passos.at(-1)!.referencia).not.toContain('Guia');
      expect(r.passos.find((p) => p.titulo === 'Fator de agrupamento')!.referencia).toContain('valor para 6 circuitos');
    }
    // Onde o guia não passa da norma, o fator e a fonte continuam sendo os dele.
    const igual = ok({ ...multi, distancia: '0,5', circuitos: 7 }, 35);
    expect(igual.fatores[1].valor).toBe(0.8);
    expect(igual.fatores[1].tabela).toContain('Guia');
    expect(igual.avisos[0]).not.toContain('adotado o valor da norma');
  });

  test('o agrupamento depende do método, não só da referência', () => {
    const teto: Instalacao = { ...base, metodo: '11A', tipoCabo: 'multipolar', condutoresCarregados: 3 };
    expect(iz({ ...teto, agrupamento: 'camada-teto', circuitos: 9 }, 35)).toBeCloseTo(72.59, 10);
    const recusados: Instalacao[] = [
      { ...teto, agrupamento: 'camada-parede', circuitos: 9 },
      { ...teto, metodo: '11B', agrupamento: 'camada-parede' },
      { ...teto, metodo: '11', agrupamento: 'camada-teto' },
      { ...teto, metodo: '12', agrupamento: 'camada-teto' },
      { ...teto, metodo: '52', agrupamento: 'camada-parede' },
      { ...teto, metodo: '53', agrupamento: 'camada-teto' },
      { ...teto, metodo: '13', agrupamento: 'leito' },
      { ...teto, metodo: '14', agrupamento: 'bandeja-perfurada' },
      { ...teto, metodo: '16', agrupamento: 'bandeja-perfurada' },
      { ...teto, metodo: '15', agrupamento: 'leito' },
      { ...teto, metodo: '17', agrupamento: 'bandeja-perfurada' },
    ];
    for (const i of recusados) {
      const saida = calcularAmpacidade(i, cobre(35), 1);
      expect(saida, `${i.metodo} ${i.agrupamento}`).toMatchObject({ ok: false, erros: [{ campo: 'agrupamento' }] });
    }
  });

  test.each(['11A', '11B'])('método %s com 1 circuito: 0,95 também em feixe', (metodo) => {
    const teto: Instalacao = { ...base, metodo, tipoCabo: 'multipolar', condutoresCarregados: 3 };
    for (const agrupamento of ['feixe', 'camada-teto'] as const) {
      const r = ok({ ...teto, agrupamento }, 35);
      expect(r.iz).toBeCloseTo(113.05, 10);
      expect(r.fatores[1]).toMatchObject({ valor: 0.95, tabela: 'Tabela 42, linha 3' });
      expect(r.passos.at(-1)!.referencia).toContain('Tabela 42, linha 3');
    }
    expect(ok({ ...teto, circuitos: 2 }, 35).fatores[1]).toMatchObject({ valor: 0.8, tabela: 'Tabela 42, linha 1' });
  });

  test('G não aceita condutores em paralelo nem cita a Tabela 42', () => {
    const g: Instalacao = { ...base, metodo: '18', condutoresCarregados: 3, disposicao: 'horizontal' };
    const saida = calcularAmpacidade(g, cobre(35), 2);
    expect(saida).toMatchObject({ ok: false, erros: [{ campo: 'condutoresPorFase' }] });
    if (!saida.ok) expect(saida.erros[0].mensagem).toContain('não dá fator de agrupamento');
    const r = ok(g, 35);
    expect(r.avisos).toEqual([]);
    expect(r.fatores[1]).toMatchObject({ valor: 1, tabela: '1 circuito, sem agrupamento' });
    expect(r.passos.at(-1)!.referencia).not.toContain('Tabela 42');
  });

  test.each([['44', direto], ['45', enterrado]] as const)('1 circuito enterrado não cita a Tabela %s', (tabela, i) => {
    const r = ok({ ...i, circuitos: 1 }, 35);
    expect(r.fatores[1]).toMatchObject({ valor: 1, tabela: '1 circuito, sem agrupamento' });
    expect(r.passos.at(-1)!.referencia).not.toContain(`Tabela ${tabela}`);
    expect(r.passos.at(-1)!.referencia).toContain('1 circuito, sem agrupamento');
  });

  test('a Tabela 45 declara o que supõe em cada eletroduto', () => {
    const passo = (i: Instalacao) => ok(i, 35).passos.find((p) => p.titulo === 'Fator de agrupamento')!.referencia;
    const multi: Instalacao = { ...enterrado, metodo: '61', tipoCabo: 'multipolar' };
    expect(passo(multi)).toContain('um cabo multipolar por eletroduto');
    expect(passo(enterrado)).toContain('um condutor por eletroduto');
    expect(passo({ ...enterrado, circuitos: 9 })).toContain('um condutor por eletroduto');
    expect(passo({ ...multi, circuitos: 9, distancia: '1,0' })).toContain('um cabo multipolar por eletroduto');
    expect(passo({ ...direto, circuitos: 3 })).not.toContain('por eletroduto');
  });

  test('em todo método, tipo e agrupamento, o fator nunca aumenta com os circuitos', () => {
    let series = 0;
    for (const m of METODOS) {
      for (const tipoCabo of TIPOS) {
        for (const agrupamento of agrupamentosDoMetodo(m.id, tipoCabo)) {
          const enterradoAqui = agrupamento.endsWith('enterrados');
          const distancias = !enterradoAqui ? [undefined]
            : agrupamento === 'diretamente-enterrados' ? ['nula', 'diametro', '0,125', '0,25', '0,5'] as const
            : ['nula', '0,25', '0,5', '1,0'] as const;
          const maximo = m.referencia[tipoCabo] === 'G' ? 1 : 20;
          for (const distancia of distancias) {
            const serie = Array.from({ length: maximo }, (_, k) => ok({
              ...base, metodo: m.id, tipoCabo, agrupamento, distancia, circuitos: k + 1, temperatura: 20,
              resistividadeSolo: 2.5, disposicao: maximo === 1 ? 'horizontal' : undefined,
            }, 16).fatores[1].valor);
            series += 1;
            serie.forEach((valor, k) => {
              const onde = `${m.id} ${tipoCabo} ${agrupamento} ${distancia ?? ''}, ${k + 1} circuitos`;
              if (k > 0) expect(valor, onde).toBeLessThanOrEqual(serie[k - 1]);
              if (m.id === '11A' || m.id === '11B') {
                expect(valor, onde).toBeLessThanOrEqual(TABELA_42[3][Math.min(k + 1, 9) - 1]);
              }
            });
          }
        }
      }
    }
    expect(series).toBeGreaterThan(100);
  });

  test('menos circuitos que condutores por fase: calcula e avisa', () => {
    const r = ok({ ...base, circuitos: 1 }, 10, 2);
    expect(r.iz).toBe(114);
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toContain('cada conjunto em paralelo conta como um circuito');
    expect(ok({ ...base, circuitos: 2 }, 10, 2).avisos).toEqual([]);
    expect(ok({ ...base, circuitos: 3 }, 10, 2).avisos).toEqual([]);
    expect(ok(base, 10).avisos).toEqual([]);
  });

  test('recusas', () => {
    expect(campos({ ...enterrado, circuitos: 21 })).toEqual(['circuitos']);
    expect(campos({ ...enterrado, distancia: undefined })).toEqual(['distancia']);
    expect(campos({ ...enterrado, distancia: '0,125' })).toEqual(['distancia']);
    expect(campos({ ...direto, circuitos: 2, distancia: '1,0' })).toEqual(['distancia']);
    for (const circuitos of [0, 1.5, -1, NaN]) expect(campos({ ...base, circuitos })).toEqual(['circuitos']);
    expect(campos({ ...base, agrupamento: 'camada-parede' })).toEqual(['agrupamento']);
    expect(campos({ ...arLivre, agrupamento: 'camada-teto' })).toEqual(['agrupamento']);
    expect(campos({ ...enterrado, agrupamento: 'diretamente-enterrados' })).toEqual(['agrupamento']);
    expect(campos({ ...base, metodo: '18', disposicao: 'vertical', circuitos: 2 })).toEqual(['circuitos']);
  });
});

describe('recusas de método, cabo e classe', () => {
  test('tipo de cabo que o método não prevê', () => {
    expect(campos({ ...enterrado, tipoCabo: 'isolado' })).toEqual(['tipoCabo']);
    expect(campos({ ...base, tipoCabo: 'multipolar' })).toEqual(['tipoCabo']);
    expect(campos({ ...base, metodo: '28' })).toEqual(['metodo']);
    expect(campos({ ...base, metodo: '21' })).toEqual(['metodo']);
  });
  test('seção fora da tabela', () => {
    expect(campos(base, 3)).toEqual(['secao']);
    expect(campos(base, { material: 'aluminio', secao: 10 })).toEqual(['secao']);
  });
  test('condutores e classe fora do previsto', () => {
    expect(campos(base, 35, 0)).toEqual(['condutoresPorFase']);
    expect(campos(base, 35, 1.5)).toEqual(['condutoresPorFase']);
    expect(campos({ ...base, classe: 105 as 90 })).toEqual(['classe']);
    expect(campos({ ...base, condutoresCarregados: 1 as 2 })).toEqual(['condutoresCarregados']);
  });
  test('os erros vêm juntos e em português', () => {
    const saida = calcularAmpacidade({ ...base, temperatura: 90, circuitos: 0 }, cobre(3), 1);
    expect(saida.ok).toBe(false);
    if (saida.ok) return;
    expect(saida.erros.map((e) => e.campo).sort()).toEqual(['circuitos', 'secao', 'temperatura']);
    for (const e of saida.erros) expect(e.mensagem).toMatch(/\S+ \S+/);
  });
});

describe('memória de cálculo', () => {
  test('um passo por fator diferente de 1 e o passo final com as tabelas', () => {
    const r = ok({ ...base, condutoresCarregados: 3, circuitos: 3, temperatura: 35 }, 16);
    expect(r.passos.map((p) => p.titulo))
      .toEqual(['Fator de temperatura', 'Fator de agrupamento', 'Capacidade de condução corrigida']);
    const final = r.passos.at(-1)!;
    expect(final).toMatchObject({ formula: 'Iz = Itab · ft · fa', substituicao: 'Iz = 68 · 0,94 · 0,70', unidade: 'A' });
    expect(final.valor).toBe(r.iz);
    for (const trecho of ['ABNT NBR 5410:2004', 'Tabela 33', 'Tabela 36', 'Tabela 40', 'Tabela 42']) {
      expect(final.referencia).toContain(trecho);
    }
  });
  test('fator igual a 1 não tem passo, mas entra na fórmula final', () => {
    const r = ok(base, 2.5);
    expect(r.passos).toHaveLength(1);
    expect(r.passos[0].substituicao).toBe('Iz = 24 · 1,00 · 1,00');
    expect(r.fatores).toHaveLength(2);
  });
  test('solo, 4 condutores e paralelo entram na fórmula', () => {
    const r = ok({ ...enterrado, condutoresCarregados: 4, resistividadeSolo: 1 }, 35, 2);
    expect(r.passos.at(-1)).toMatchObject({
      formula: 'Iz = Itab · ft · fa · fs · fn · n', substituicao: 'Iz = 122 · 1,00 · 0,70 · 1,18 · 0,86 · 2',
    });
    expect(r.iz).toBeCloseTo(122 * 0.7 * 1.18 * 0.86 * 2, 10);
    expect(r.passos.at(-1)!.referencia).toContain('6.2.5.6.1');
  });
  test('as fórmulas viram equação do Word, sem cair em texto corrido', () => {
    const r = ok({ ...enterrado, condutoresCarregados: 4, resistividadeSolo: 1 }, 1000, 2);
    for (const p of r.passos) {
      for (const texto of [p.formula, p.substituicao]) {
        const partes = equacao(texto);
        expect(partes.length, texto).toBeGreaterThan(texto.includes('=') ? 1 : 0);
      }
    }
  });
});

// Referência por tipo de cabo (isolado, unipolar, multipolar), transcrita da Tabela 33.
const REFERENCIAS = `
1 A1 A1 -
2 - - A2
3 B1 B1 -
4 - - B2
5 B1 B1 -
6 - - B2
7 B1 B1 -
8 - - B2
11 - C C
11A - C C
11B - C C
12 - C C
13 - F E
14 - F E
15 - F E
16 - F E
17 - F E
18 G G -
21-1 - B2 B2
21-2 - B1 B1
22-1 B2 - -
22-2 B1 - -
23 - B2 B2
24-1 B2 - -
24-2 B1 - -
25 - B2 B2
26-1 B2 - -
26-2 B1 - -
27 - B2 B2
31 B1 B1 -
32 B1 B1 -
31A - - B2
32A - - B2
33 B1 B1 -
34 - - B2
35 B1 B1 -
36 - - B2
41-1 B2 B2 -
41-2 B1 B1 -
42 B1 - -
43 - B1 B1
51 - - A1
52 - C C
53 - C C
61 - - D
61A - D -
63 - D D
71 A1 A1 -
72 B1 B1 -
72A - - B2
73 A1 A1 A1
74 A1 A1 A1
75 B1 B1 -
75A - - B2
`.trim().split('\n').map((l) => l.split(' '));

const TIPOS: TipoCabo[] = ['isolado', 'unipolar', 'multipolar'];

describe('métodos da Tabela 33', () => {
  test('cada método tem a referência da norma por tipo de cabo', () => {
    expect(METODOS.map((m) => [m.id, ...TIPOS.map((t) => m.referencia[t] ?? '-')])).toEqual(REFERENCIAS);
    for (const m of METODOS) {
      expect(m.numero).toBe(m.id.split('-')[0]);
      expect(m.rotulo).not.toBe('');
      expect(m.condicao !== undefined).toBe(m.id.includes('-'));
    }
  });

  test('os rótulos distinguem os métodos', () => {
    const textos = METODOS.map((m) => `${m.rotulo}|${m.condicao ?? ''}`);
    expect(new Set(textos).size).toBe(textos.length);
    const rotulo = (id: string) => METODOS.find((m) => m.id === id)!.rotulo;
    for (const id of ['11', '11B', '15']) expect(rotulo(id)).toContain('0,3');
    expect(rotulo('11')).toContain('menos');
    for (const id of ['11B', '15']) expect(rotulo(id)).toContain('mais');
    expect(rotulo('13')).toContain('30%');
    for (const id of ['22-1', '22-2', '24-1', '24-2', '26-1', '26-2']) expect(rotulo(id)).toContain('condutor isolado');
    for (const id of ['23', '25', '27']) expect(rotulo(id)).toContain('unipolar ou multipolar');
  });

  test('os agrupamentos acompanham o método e calculam', () => {
    for (const m of METODOS) {
      for (const tipoCabo of TIPOS) {
        const referencia = m.referencia[tipoCabo];
        const lista = agrupamentosDoMetodo(m.id, tipoCabo);
        const porMetodo: Record<string, string[]> = {
          11: ['feixe', 'camada-parede'], 12: ['feixe', 'camada-parede'],
          '11A': ['feixe', 'camada-teto'], '11B': ['feixe', 'camada-teto'],
          13: ['feixe', 'bandeja-perfurada'], 14: ['feixe', 'leito'], 16: ['feixe', 'leito'],
          61: ['feixe', 'eletrodutos-enterrados'], '61A': ['feixe', 'eletrodutos-enterrados'],
          63: ['diretamente-enterrados'],
        };
        const esperado = referencia ? porMetodo[m.id] ?? ['feixe'] : [];
        expect(lista, `${m.id} ${tipoCabo}`).toEqual(esperado);
        for (const agrupamento of lista) {
          const r = ok({
            ...base, metodo: m.id, tipoCabo, agrupamento, temperatura: 20, resistividadeSolo: 2.5,
            disposicao: referencia === 'G' ? 'horizontal' : undefined,
          }, 16);
          expect(r.referencia).toBe(referencia);
        }
      }
    }
    expect(agrupamentosDoMetodo('99', 'isolado')).toEqual([]);
  });
});

test.each([
  ['PVC', 70], [' pvc ', 70], ['LSHF/A', 70], ['EPR', 90], ['HEPR', 90], ['XLPE', 90],
  ['não se aplica', null], ['', null], ['EPDM', null],
] as const)('classe da isolação "%s"', (isolacao, classe) => {
  expect(classeDaIsolacao(isolacao)).toBe(classe);
});

test.each([
  ['Prysmian Sintenax', 'cabo bipolar', 'multipolar'],
  ['Prysmian Voltenax', 'Cabo tripolar', 'multipolar'],
  ['Prysmian Superastic', '3 condutores em trifólio', 'isolado'],
  ['Prysmian Superastic Flex', '2 condutores justapostos', 'isolado'],
  ['Prysmian Superastic Al', '2 condutores justapostos', 'isolado'],
  ['Prysmian Afumex Green', '2 condutores justapostos', 'isolado'],
  ['Corfio BWF Flexível 750 V', '3 condutores em trifólio', 'isolado'],
  ['Corfio Corfitox Flexível 750 V', '3 condutores em trifólio', 'isolado'],
  ['Corfio HEPR Flexível 0,6/1 kV unipolar', '3 condutores em trifólio', 'unipolar'],
  ['Prysmian Afumex Flex', '2 condutores justapostos', 'unipolar'],
  ['Prysmian GSette Easy', '3 condutores em trifólio', 'unipolar'],
  ['Classe 2, corrente contínua', 'corrente contínua (não usar em CA)', null],
  ['Fabricante X', 'trifólio', null],
] as const)('tipo sugerido para %s, %s', (origem, arranjo, tipo) => {
  expect(sugerirTipo({ origem, arranjo } as Cabo)).toBe(tipo);
});

describe('V e De, conforme o método e o tipo de cabo', () => {
  const de = (id: string, tipo?: TipoCabo) => explicarVao(METODOS.find((m) => m.id === id)!, tipo);
  test('só os métodos com faixa de V/De, cada um num dos dois grupos', () => {
    const comFaixa = METODOS.filter((m) => m.condicao);
    expect([...new Set(comFaixa.map((m) => m.numero))]).toEqual(['21', '22', '24', '26', '41']);
    for (const m of METODOS) expect(explicarVao(m) !== undefined).toBe(Boolean(m.condicao));
  });
  test('o cabo no próprio vão: o diâmetro dele, ou o do conjunto', () => {
    expect(de('21-1', 'multipolar')).toMatch(/De, o diâmetro externo do cabo\.$/);
    expect(de('21-2', 'unipolar')).toMatch(/2,2 vezes.*trifólio.*3 vezes.*mesmo plano/);
    expect(de('26-1', 'isolado')).toMatch(/2,2 vezes.*3 vezes/);
    expect(de('26-1', 'isolado')).toMatch(/^V é a altura interna do conduto/);
    expect(de('21-1')).toMatch(/multipolar.*2,2 vezes.*3 vezes/); // tipo por escolher
  });
  test.each(['22-1', '24-2', '41-1'])('conduto no vão: o do conduto (%s)', (id) => {
    expect(de(id, 'isolado')).toMatch(/De, o diâmetro externo do conduto ou, se ele não for circular, a altura/);
    expect(de(id, 'isolado')).not.toMatch(/2,2/);
  });
});
