// Texto por terminar nos campos numéricos. O projeto guarda o último valor válido; aqui o resultado nunca se apoia
// nele: o campo entra no cálculo como o que falta, e o alvo ganha uma pendência que diz o texto.
import { calcularProjeto, type ResultadoProjeto } from './calculo';
import { chaveDoEletroduto } from './eletrodutos';
import { ordemDosQuadros, type Projeto, type Trecho } from './projeto';
import { nomeDoAlvo, nomeDoQuadro } from './resumo';
import type { Ajuste, Carga } from './tiposDeCarga';

export type Rascunhos = Record<string, Record<string, string>>; // alvoId → campo → texto
export const DO_PROJETO = 'projeto'; // alvo dos dados gerais e dos fatores das parcelas
export const ESPECIFICO = 'especifico-'; // o id da parcela de uma carga específica é este mais o da carga

const NOMES: Record<string, string> = {
  tensaoLinha: 'Tensão de linha', tensaoFase: 'Tensão de fase', quedaInicialPct: 'Queda inicial', disjuntores: 'Disjuntores',
  reservaPct: 'Reserva para crescimento', comprimento: 'Comprimento', condutoresPorFase: 'Condutores por fase',
  tempCondutor: 'Temperatura do condutor', circuitosInformados: 'Circuitos agrupados', temperatura: 'Temperatura da instalação',
  resistividadeSolo: 'Resistividade do solo', quantidade: 'Quantidade', potencia: 'Potência', fp: 'Fator de potência',
  rendimento: 'Rendimento',
};

// Um fator alterado usa dois campos, `fator` e `motivo`; o da parcela leva o id dela depois de dois-pontos.
const doAjuste = (campo: string) => /^(?:fator|motivo)(?::(.+))?$/.exec(campo);
const AJUSTE_INVALIDO: Ajuste = { fator: NaN, motivo: 'por terminar', daTabela: null };

const trecho = (t: Trecho, campos: string[]): Trecho => campos.reduce<Trecho>((novo, campo) => {
  if (campo === 'comprimento' || campo === 'circuitosInformados') return { ...novo, [campo]: null };
  if (campo === 'condutoresPorFase' || campo === 'tempCondutor') return { ...novo, [campo]: NaN };
  if (campo === 'temperatura' || campo === 'resistividadeSolo') return { ...novo, instalacao: { ...novo.instalacao, [campo]: NaN } };
  return novo;
}, t);

// O projeto como o cálculo o deve ver.
function substituir(p: Projeto, r: Rascunhos): Projeto {
  const campos = (id: string) => (Object.hasOwn(r, id) ? Object.keys(r[id]) : []);
  const doProjeto = campos(DO_PROJETO);
  const parcelas = doProjeto.flatMap((campo) => doAjuste(campo)?.[1] ?? []);
  const carga = (c: Carga): Carga => {
    const novo = campos(c.id).reduce((x, campo) => ({ ...x, [campo]: NaN }), c);
    return parcelas.includes(ESPECIFICO + c.id) ? { ...novo, ajuste: AJUSTE_INVALIDO } : novo;
  };
  return {
    ...p,
    ...Object.fromEntries(doProjeto.filter((c) => ['tensaoLinha', 'tensaoFase', 'quedaInicialPct'].includes(c)).map((c) => [c, NaN])),
    ...(doProjeto.includes('disjuntores') && { disjuntores: [] }),
    ajustes: { ...p.ajustes, ...Object.fromEntries(parcelas.filter((id) => !id.startsWith(ESPECIFICO)).map((id) => [id, AJUSTE_INVALIDO])) },
    quadros: p.quadros.map((q) => ({
      ...q, alimentador: trecho(q.alimentador, campos(q.id)),
      ...(campos(q.id).includes('reservaPct') && { reservaPct: NaN }),
      ...(campos(q.id).some(doAjuste) && { ajuste: AJUSTE_INVALIDO }),
    })),
    circuitos: p.circuitos.map((c) => ({ ...c, trecho: trecho(c.trecho, campos(c.id)), cargas: c.cargas.map(carga) })),
    aDistribuir: p.aDistribuir.map(carga),
  };
}

function mensagemDe(campo: string, texto: string): string {
  if (doAjuste(campo)) return 'Há um fator de demanda por terminar: informe o fator, de 0 a 1, e o motivo.';
  const dito = texto.trim() ? `“${texto}” não é um número claro` : 'em branco';
  return `${NOMES[campo] ?? campo}: ${dito}. O resultado espera a correção.`;
}

// `guardado`: o resultado do projeto como está gravado, para a tela ter onde o usuário terminar o que começou.
export type ResultadoNaTela = ResultadoProjeto & { guardado: ResultadoProjeto };

export function calcularComRascunhos(p: Projeto, rascunhos: Rascunhos): ResultadoNaTela {
  const guardado = calcularProjeto(p);
  let r = rascunhos;
  // O fator por terminar de uma parcela que deixou de existir não prende o projeto.
  if (Object.keys(r[DO_PROJETO] ?? {}).some(doAjuste)) {
    const { demanda } = guardado;
    if (demanda) {
      const existe = (campo: string) => {
        const id = doAjuste(campo)?.[1];
        return !id || demanda.parcelas.some((x) => x.id === id);
      };
      r = { ...r, [DO_PROJETO]: Object.fromEntries(Object.entries(r[DO_PROJETO]).filter(([campo]) => existe(campo))) };
    }
  }
  if (!Object.values(r).some((campos) => Object.keys(campos).length)) return { ...guardado, guardado };

  const origens = origensDe(p, r, guardado);
  const porTerminar = {
    campos: new Set(origens.map((o) => o.chave)), esperam: new Set(origens.flatMap((o) => o.esperam)),
  };
  const saida = calcularProjeto(substituir(p, r), porTerminar);
  const trecho = (id: string | null) => (id === null ? null : saida.quadros[id] ?? saida.circuitos[id]);
  const anotar = (alvoId: string | null, mensagem: string) => {
    const doTrecho = trecho(alvoId);
    // Lista nova: trechos não calculados partilham a mesma.
    if (doTrecho && !doTrecho.pendencias.includes(mensagem)) doTrecho.pendencias = [...doTrecho.pendencias, mensagem];
  };
  const ditas = new Set<string>();
  const dizer = (alvoId: string | null, mensagem: string) => {
    if (ditas.has(`${alvoId} ${mensagem}`)) return;
    ditas.add(`${alvoId} ${mensagem}`);
    saida.pendencias.push({ alvoId, mensagem });
  };
  for (const { alvoId, mensagem } of origens) {
    dizer(alvoId, mensagem);
    anotar(alvoId, mensagem);
  }
  // O que espera por um campo: uma linha em cada trecho e, na lista, uma só por origem.
  for (const origem of new Set(origens.filter((o) => o.esperam.length).map((o) => o.origem))) {
    const esperam = [...new Set(origens.filter((o) => o.origem === origem).flatMap((o) => o.esperam))];
    for (const id of esperam) anotar(id, `Espera o campo por terminar em ${origem}.`);
    const quadros = p.quadros.filter((q) => esperam.includes(q.id));
    const circuitos = esperam.length - quadros.length;
    const quem = [
      ...quadros.map((q) => `Alimentador de ${nomeDoQuadro(q)}`),
      ...(circuitos ? [`${circuitos} ${circuitos === 1 ? 'circuito' : 'circuitos'}`] : []),
    ];
    dizer(quadros[0]?.id ?? esperam[0], `Esperam o campo por terminar em ${origem}: ${quem.join(', ')}.`);
  }
  return { ...saida, atende: saida.atende && saida.pendencias.length === 0, guardado };
}

// Um campo por terminar: a chave com que o cálculo o conhece, onde se corrige e o que fica à espera dele.
type Origem = { chave: string; alvoId: string | null; origem: string; mensagem: string; esperam: string[] };

const DA_CARGA = ['quantidade', 'potencia', 'fp', 'rendimento'];
const GERAIS: Record<string, string> = { tensaoFase: 'tensaoLinha' }; // o cálculo confere as duas juntas

// O que depende de quê. Um campo por terminar muda primeiro:
// - do projeto (tensões, queda inicial, disjuntores): tudo, e o próprio cálculo para; ninguém precisa esperar;
// - da carga (quantidade, potência, FP, rendimento), a reserva e o fator de um quadro, o fator de uma parcela: a corrente do
//   circuito ou do quadro e a de todos os alimentadores acima dele, até a origem;
// - o comprimento de um alimentador: também os de cima, porque a meta de queda se reparte pelo maior caminho;
// - os outros campos de um trecho, e o comprimento de um circuito: só ele.
// Cargas de reserva e cargas a distribuir não entram em trecho nenhum.
// A partir daí a espera se espalha, até não haver mais quem esperar:
// - de um alimentador para tudo o que está abaixo, pela queda acumulada;
// - de um trecho para os do mesmo eletroduto, em qualquer quadro: a contagem, as três seções consecutivas e os pouco
//   carregados dependem da seção e dos condutores de cada um. Vale também para quem tem a seção fixada, que pode
//   ainda ser recusado.
// Da seção não se volta à corrente: os alimentadores acima de quem só mudou de seção não esperam.
// Um trecho sem carga ligada não é dimensionado: não espera, e só passa a espera pelos seus condutores por fase.
function dependencias(p: Projeto) {
  const ordem = ordemDosQuadros(p) ?? [];
  const paiDe = new Map(ordem.map((q) => [q.id, q.paiId]));
  const abaixoDe = new Map<string, string[]>(ordem.map((q) => [q.id, []]));
  const comCarga = new Set<string>();
  const grupoDe = new Map<string, string>();
  const doGrupo = new Map<string, string[]>();
  const incluir = (id: string, acima: string | null, { eletroduto }: Trecho) => {
    if (acima !== null) abaixoDe.get(acima)!.push(id);
    const grupo = chaveDoEletroduto(eletroduto);
    if (!grupo) return;
    grupoDe.set(id, grupo);
    doGrupo.set(grupo, [...(doGrupo.get(grupo) ?? []), id]);
  };
  for (const q of ordem) incluir(q.id, q.paiId, q.alimentador);
  for (const c of p.circuitos) {
    if (!paiDe.has(c.quadroId)) continue;
    incluir(c.id, c.quadroId, c.trecho);
    if (c.cargas.every((x) => x.reserva)) continue;
    comCarga.add(c.id);
    for (let id: string | null = c.quadroId; id; id = paiDe.get(id)!) comCarga.add(id);
  }
  const vizinhos = (id: string) => doGrupo.get(grupoDe.get(id) ?? '') ?? [];

  return {
    comCarga: (id: string) => comCarga.has(id),
    vizinhos,
    // O mais alto dos alimentadores que levam a este quadro: a espera dele alcança os do caminho.
    topo(quadroId: string): string {
      let id = quadroId;
      while (paiDe.get(id)) id = paiDe.get(id)!;
      return id;
    },
    espalhar(primeiros: string[]): string[] {
      const alcancados = new Set<string>();
      const fila = [...primeiros];
      for (let id = fila.pop(); id !== undefined; id = fila.pop()) {
        if (alcancados.has(id)) continue;
        alcancados.add(id);
        fila.push(...(abaixoDe.get(id) ?? []), ...(comCarga.has(id) ? vizinhos(id) : []));
      }
      return [...alcancados].filter((id) => comCarga.has(id));
    },
  };
}

function origensDe(p: Projeto, r: Rascunhos, guardado: ResultadoProjeto): Origem[] {
  const { comCarga, vizinhos, topo, espalhar } = dependencias(p);
  const cargas = [...p.circuitos.flatMap((c) => c.cargas), ...p.aDistribuir];
  const circuitoDe = new Map(p.circuitos.flatMap((c) => c.cargas.map((x) => [x.id, c] as const)));

  return Object.entries(r).flatMap(([alvo, campos]) => Object.entries(campos).map(([campo, texto]): Origem => {
    const mensagem = mensagemDe(campo, texto);
    const [, , parcela] = /^(fator|motivo):(.+)$/.exec(campo) ?? [];
    if (alvo === DO_PROJETO) {
      // Dados gerais param tudo: os trechos só ficam sem resultado, sem repetir a pendência.
      if (!parcela) {
        return { chave: `projeto.${GERAIS[campo] ?? campo}`, alvoId: null, origem: 'Cargas e demanda', mensagem, esperam: [] };
      }
      const usam = p.quadros.filter((q) => {
        const { demanda } = guardado.quadros[q.id];
        return !q.ajuste && (!demanda || demanda.parcelas.some((x) => x.id === parcela));
      });
      const id = parcela.startsWith(ESPECIFICO) ? parcela.slice(ESPECIFICO.length) : parcela;
      return {
        chave: `${id}.ajuste`, alvoId: null, origem: 'Cargas e demanda', mensagem,
        esperam: espalhar(usam.map((q) => topo(q.id))),
      };
    }
    const carga = cargas.find((c) => c.id === alvo);
    const dono = circuitoDe.get(alvo);
    const alvoId = carga ? dono?.id ?? null : alvo;
    let primeiros: string[] = [];
    if (carga) {
      if (dono && !carga.reserva && DA_CARGA.includes(campo)) primeiros = [topo(dono.quadroId)];
    } else if (p.quadros.some((q) => q.id === alvo)) {
      const daCorrente = campo === 'reservaPct' || Boolean(doAjuste(campo));
      primeiros = [campo === 'comprimento' || (daCorrente && comCarga(alvo)) ? topo(alvo) : alvo];
    } else primeiros = [alvo];
    if (campo === 'condutoresPorFase') primeiros.push(...vizinhos(alvo));
    return {
      chave: `${alvo}.${doAjuste(campo) ? 'ajuste' : campo}`, alvoId, origem: nomeDoAlvo(p, alvoId), mensagem,
      esperam: espalhar(primeiros).filter((id) => id !== alvoId),
    };
  }));
}
