import type { EstudoQuadros } from '../../estudos/tipos';
import type { Fase, LigacaoDaCarga, TrafoDaCarga } from '../../modulos/quadros/projeto';
import { errosDoTrafoDaCarga } from '../../modulos/quadros/trafoDoCircuito';
import { paraCampo } from '../../nucleo/numeros';
import { carga, circuito, estudoQuadros, projeto, trafoDaCarga } from '../../testes/quadros';
import { escreverNoTrafo, mudarCircuito, mudarTrafo, type Mudanca } from './edicao';
import { ajustar, dispensar, textoDoAviso, vivos, type Acao, type Registros } from './registros';

const estudo = (fases = 'ABC', dados: Parameters<typeof circuito>[4] = { transformador: trafoDaCarga() }): EstudoQuadros => estudoQuadros({
  rascunhos: {}, emissoes: [], projeto: projeto({ circuitos: [circuito('c1', 'QDG', fases, [carga({ id: 'k1' })], { numero: '1', comNeutro: false, ...dados })] }),
});
const semTrafo = (fases = 'ABC', comNeutro = true) => estudo(fases, { comNeutro });

// A tela sem a tela: o estudo aberto e os registros dele, com os mortos retirados a cada passo.
class Mesa {
  registros: Registros = {};
  constructor(public e: EstudoQuadros) {}
  agir(acao: Acao) {
    const [mudanca, registros] = ajustar(this.e, 'c1', this.registros, acao);
    this.e = mudanca(this.e);
    this.registros = vivos(this.e, 'c1', registros);
    return this;
  }
  fases(f: string) { return this.agir({ fases: [...f] as Fase[] }); }
  aMao(mudanca: Mudanca) {
    this.e = mudanca(this.e);
    this.registros = vivos(this.e, 'c1', this.registros);
    return this;
  }
  tensao(linha: string, fase?: string) {
    this.aMao(escreverNoTrafo('c1', 'tensaoLinha', linha));
    return fase === undefined ? this : this.aMao(escreverNoTrafo('c1', 'tensaoFase', fase));
  }
  entendi() {
    this.registros = dispensar(this.registros);
    return this;
  }
  get c() { return this.e.projeto.circuitos[0]; }
  get t() { return this.c.transformador!; }
  get texto() { return textoDoAviso(this.e, 'c1', this.registros); }
}
const APP = 'O app ajustou o circuito 1: ';

describe('os casos relatados', () => {
  test('N1: outra troca com o mesmo número de fases mantém o aviso', () => {
    const m = new Mesa(estudo()).fases('AC');
    const texto = m.texto;
    expect(texto).toContain('(era 220/127 V)');
    expect(m.fases('BC').texto).toBe(texto);
  });

  test('N2: com a tensão sendo digitada, ela não é dita, e não volta a ser', () => {
    const m = new Mesa(estudo()).fases('AC').tensao('220x');
    expect(m.texto).toBe(`${APP}a ligação do transformador passou a monofásico; confira a placa.`);
    expect(m.tensao('220').texto).not.toContain('tensão');
  });

  test('N4: a tensão meio digitada é descartada e isso é dito; a gravada não volta calada', () => {
    const m = new Mesa(estudo()).fases('AC').entendi().tensao('11x').fases('ABC');
    expect(m.t).toMatchObject({ ligacao: 'triangulo-estrela', tensaoLinha: null, tensaoFase: null });
    expect(m.e.rascunhos).toEqual({});
    expect(m.texto).toBe(`${APP}a ligação do transformador passou a triângulo-estrela; `
      + 'o que estava digitado na tensão (“11x”) foi descartado; informe a tensão de novo; confira a placa.');
  });

  test('o texto descartado é dito mesmo quando a tensão volta à gravada', () => {
    const m = new Mesa(estudo()).aMao(escreverNoTrafo('c1', 'tensaoFase', '11x')).fases('AC').fases('ABC');
    expect(m.t).toMatchObject({ tensaoLinha: 220, tensaoFase: 127 });
    expect(m.texto).toBe(`${APP}o que estava digitado na tensão (“11x”) foi descartado; ficou em 220/127 V; confira a placa.`);
  });

  test('N5: terminar de digitar no monofásico não deixa tensão de fase', () => {
    const m = new Mesa(estudo()).fases('AC').entendi().tensao('11x').fases('ABC').tensao('21x', '127').fases('AC');
    expect(m.texto).toContain('(“21x”) foi descartado; informe a tensão de novo');
    m.tensao('380');
    expect(m.t).toMatchObject({ ligacao: 'monofasico', tensaoLinha: 380, tensaoFase: null });
    expect(m.texto ?? '').not.toContain('tensão');
  });

  test('N6: o neutro que saiu continua dito com outra ligação e depois de desmarcar', () => {
    const m = new Mesa(semTrafo()).agir({ marcado: true });
    expect(m.texto).toBe('O app tirou o neutro do circuito 1: no triângulo-estrela, o trecho antes do transformador não leva neutro.');
    // O motivo só com essa ligação.
    expect(m.agir({ ligacao: 'estrela-estrela' }).texto).toBe('O app tirou o neutro do circuito 1.');
    const reaberto = new Mesa(m.e).agir({ marcado: false });
    const conferir = 'O circuito está sem neutro: confira a marca “Com neutro”.';
    expect(reaberto.texto).toBe(conferir);
    expect(reaberto.fases('AC').texto).toBe(conferir);
    expect(reaberto.aMao(mudarCircuito('c1', { comNeutro: true })).texto).toBeNull();
  });

  test('N7: a tensão que some com o texto por terminar é dita', () => {
    const m = new Mesa(estudo()).tensao('22x').fases('C');
    expect(m.t).toMatchObject({ tensaoLinha: null, tensaoFase: null });
    expect(m.texto).toContain('o que estava digitado na tensão (“22x”) foi descartado; informe a tensão de novo; confira a placa');
  });

  test('N8: com o autotransformador, a ligação que mudou é dita e o motivo do neutro sai', () => {
    expect(new Mesa(semTrafo()).agir({ marcado: true }).agir({ tipo: 'auto' }).texto)
      .toBe(`${APP}a ligação do transformador passou a estrela-estrela; confira a placa. O circuito ficou sem neutro.`);
  });

  test('N9: o aviso não culpa as fases pela troca da ligação', () => {
    expect(new Mesa(estudo()).fases('AC').fases('ABC').tensao('21x').agir({ ligacao: 'monofasico' }).texto)
      .toBe(`${APP}o que estava digitado na tensão (“21x”) foi descartado; informe a tensão de novo; confira a placa.`);
  });
});

test('o que volta depois de “Entendi” é dito como mudança nova', () => {
  const m = new Mesa(estudo('ABC', { transformador: trafoDaCarga({ tensaoLinha: 400, tensaoFase: 230 }) })).fases('AC').entendi();
  expect(m.texto).toBeNull();
  expect(m.fases('ABC').texto).toBe(`${APP}a ligação do transformador passou a triângulo-estrela; `
    + 'a tensão depois dele ficou em 400/230 V (era 400 V); confira a placa.');
});

test('desmarcar não desfaz o neutro posto à mão depois de marcar', () => {
  const m = new Mesa(semTrafo('ABC', false)).agir({ marcado: true }).aMao(mudarCircuito('c1', { comNeutro: true })).agir({ marcado: false });
  expect(m.c.comNeutro).toBe(true);
  expect(m.texto).toBeNull();
});

test('a tensão sem a de linha também volta', () => {
  const m = new Mesa(estudo()).tensao('').fases('AC');
  expect(m.t).toMatchObject({ tensaoLinha: null, tensaoFase: null });
  expect(m.fases('ABC').t).toMatchObject({ tensaoLinha: null, tensaoFase: 127 });
});

test('sem transformador, trocar as fases só troca as fases', () => {
  for (const f of ['A', 'AC', 'ABC']) {
    const m = new Mesa(semTrafo());
    const antes = m.c;
    m.fases(f);
    expect(JSON.stringify(m.c)).toBe(JSON.stringify({ ...antes, fases: [...f] }));
    expect(Object.keys(m.c)).not.toContain('transformador');
    expect(m.registros).toEqual({});
  }
});

const LIGACOES: LigacaoDaCarga[] = ['triangulo-estrela', 'estrela-estrela', 'monofasico'];
const FASES = ['A', 'B', 'C', 'AB', 'AC', 'BC', 'ABC'];
const TENSOES = [[220, 127], [380, 220], [400, 230], [220, null], [null, null]] as const;

test('ir a outras fases e voltar devolve o circuito, de qualquer estado em que a ligação serve', () => {
  for (const de of FASES) for (const por of FASES) for (const tipo of ['isolador', 'auto'] as const) for (const ligacao of LIGACOES) {
    if ((ligacao === 'monofasico') === (de.length === 3) || (tipo === 'auto' && ligacao === 'triangulo-estrela')) continue;
    for (const [tensaoLinha, tensaoFase] of TENSOES) for (const comNeutro of [true, false]) for (const daCarga of [true, false]) {
      if ((ligacao === 'monofasico') !== (tensaoFase === null) && tensaoLinha !== null) continue;
      const e = estudo(de, { comNeutro, transformador: trafoDaCarga({ tipo, ligacao, tensaoLinha, tensaoFase, comNeutro: daCarga }) });
      if (errosDoTrafoDaCarga(e.projeto.circuitos[0]).some((x) => x.campo === 'comNeutro')) continue;
      const m = new Mesa(e).fases(por).fases(de);
      expect(m.c).toEqual(e.projeto.circuitos[0]);
      expect(m.texto).toBeNull();
    }
  }
});

// Um gerador com semente fixa (mulberry32).
function sorteio(semente: number) {
  let s = semente;
  const proximo = () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
  return <T,>(lista: readonly T[]): T => lista[Math.floor(proximo() * lista.length)];
}

const NOMES = { 'triangulo-estrela': 'triângulo-estrela', 'estrela-estrela': 'estrela-estrela', monofasico: 'monofásico' };
type Foto = Record<'ligacao' | 'tensao' | 'neutro' | 'neutroDaCarga' | 'digitado', string | undefined>;
const CAMPOS = ['ligacao', 'tensao', 'neutro', 'neutroDaCarga'] as const;
function foto(m: Mesa): Foto {
  const t = m.c.transformador;
  const r = m.e.rascunhos['c1:trafo'] ?? {};
  return {
    ligacao: t?.ligacao, tensao: t && JSON.stringify([t.tensaoLinha, t.tensaoFase]), neutro: String(m.c.comNeutro), neutroDaCarga: t && String(t.comNeutro),
    digitado: [r.tensaoLinha, r.tensaoFase].filter((x) => x !== undefined).join('/') || undefined,
  };
}
// O que o aviso tem de dizer de cada campo, a partir do que está na tela agora.
function trechos(m: Mesa, descartado: string | undefined): Record<(typeof CAMPOS)[number], string> {
  const t = m.c.transformador;
  const v = (x: number | null) => (x === null ? '–' : paraCampo(x));
  const nada = !t || (t.tensaoLinha === null && t.tensaoFase === null);
  const ficou = t && `ficou em ${v(t.tensaoLinha)}${t.tensaoFase === null ? '' : `/${v(t.tensaoFase)}`} V`;
  return {
    ligacao: `passou a ${t && NOMES[t.ligacao]};`,
    tensao: descartado !== undefined ? `(“${descartado}”) foi descartado; ${nada ? 'informe' : ficou}` : nada ? 'foi apagada: informe de novo' : ficou!,
    neutro: m.c.comNeutro ? 'circuito ganhou neutro' : 'circuito ficou sem neutro',
    neutroDaCarga: `carga ficou ${t?.comNeutro ? 'com' : 'sem'} neutro`,
  };
}
const ASSUNTOS = { ligacao: 'ligação do transformador passou', tensao: 'tensão', neutro: /circuito (ganhou|ficou sem) neutro|tirou o neutro/, neutroDaCarga: 'carga ficou' };

test('sequências sorteadas: tudo o que o app mudou e ainda vale é dito, com o valor da tela, e nada mais', () => {
  let ditos = 0;
  for (let semente = 1; semente <= 1500; semente++) {
    const de = sorteio(semente);
    const m = new Mesa(de([true, false]) ? semTrafo(de(FASES), de([true, false])) : estudo(de(['ABC', 'ABC'])));
    // Por campo, como estava antes da primeira mudança do app ainda não dispensada.
    const devidos: Partial<Record<(typeof CAMPOS)[number], { base: string; descartado?: string }>> = {};
    const historia: string[] = [];
    for (let passo = 0; passo < 14; passo++) {
      const antes = foto(m);
      const comTrafo = Boolean(m.c.transformador);
      const qual = de(['fases', 'fases', 'fases', 'marca', 'neutro', 'entendi', ...(comTrafo ? ['ligacao', 'tipo', 'tensao', 'tensao', 'daCarga'] : ['marca'])]);
      let acao: Acao | undefined;
      if (qual === 'fases') acao = { fases: [...de(FASES)] as Fase[] };
      else if (qual === 'marca') acao = { marcado: !comTrafo };
      else if (qual === 'ligacao') acao = { ligacao: de(LIGACOES.filter((l) => l !== m.t.ligacao)) };
      else if (qual === 'tipo') acao = { tipo: (m.t.tipo === 'auto' ? 'isolador' : 'auto') as TrafoDaCarga['tipo'] };
      if (acao) m.agir(acao);
      else if (qual === 'entendi') m.entendi();
      else if (qual === 'neutro') m.aMao(mudarCircuito('c1', { comNeutro: !m.c.comNeutro }));
      else if (qual === 'daCarga') m.aMao(mudarTrafo('c1', { comNeutro: !m.t.comNeutro }));
      else {
        const campo = m.t.ligacao === 'monofasico' ? 'tensaoLinha' : de(['tensaoLinha', 'tensaoFase'] as const);
        m.aMao(escreverNoTrafo('c1', campo, de(['220', '127', '380', '24', '11x', '2x', ''])));
      }
      const depois = foto(m);
      historia.push(`${qual} ${JSON.stringify(acao ?? '')} → ${JSON.stringify(depois)}`);
      if (qual === 'entendi') for (const k of CAMPOS) delete devidos[k];
      for (const k of CAMPOS) {
        const descartado = k === 'tensao' && antes.digitado !== undefined && depois.digitado === undefined ? antes.digitado : undefined;
        const mudou = antes[k] !== depois[k] || (k === 'tensao' && antes.digitado !== depois.digitado);
        if (depois[k] === undefined || antes[k] === undefined) delete devidos[k];
        else if (!mudou) continue;
        else if (!acao || k === qual) delete devidos[k]; // escrito à mão
        else if (descartado !== undefined) devidos[k] = { base: antes[k], descartado };
        else devidos[k] ??= { base: antes[k] };
      }
      const texto = m.texto ?? '';
      const onde = `semente ${semente}\n${historia.join('\n')}\n${texto}`;
      for (const k of CAMPOS) {
        const d = devidos[k];
        if (d && (d.descartado !== undefined || d.base !== depois[k])) {
          ditos++;
          // Só com o neutro tirado, a frase é direta.
          if (k === 'neutro' && !m.c.comNeutro) expect(texto, onde).toMatch(/circuito ficou sem neutro|^O app tirou o neutro do circuito 1[:.]/);
          else expect(texto, onde).toContain(trechos(m, d.descartado)[k]);
        } else expect(texto, onde).not.toMatch(ASSUNTOS[k]);
      }
      const t = m.c.transformador;
      if (!t) continue;
      if ((t.ligacao === 'monofasico') === (m.c.fases.length === 3)) expect(errosDoTrafoDaCarga(m.c).length, onde).toBeGreaterThan(0);
      if (t.ligacao === 'monofasico') expect(t.tensaoFase, onde).toBeNull();
    }
  }
  expect(ditos).toBeGreaterThan(5000);
});
