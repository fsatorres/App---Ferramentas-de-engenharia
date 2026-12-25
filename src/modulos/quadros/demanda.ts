// Demanda pela NDU 001, seção 9: parcelas d1 a d7 e cargas específicas.
import { formatar } from '../../nucleo/numeros';
import type { Erro } from '../../nucleo/tipos';
import {
  TABELA_5, TABELA_6, TABELA_7, TABELA_8, TABELA_10, TABELA_11, TABELA_12, TABELA_13, TABELA_14, fatorPorNumero,
  type Faixas, type LinhaMotor,
} from './ndu';
import { eMotor, pedeRendimento, type Ajuste, type Atividade, type Carga, type Grupo, type TipoCarga } from './tiposDeCarga';

export type ParcelaDemanda = {
  id: string;
  grupo: Grupo;
  descricao: string;
  quantidade: number;
  instaladaKw: number;
  fatorTabela: number;
  fator: number;
  motivo?: string;
  demandaKw: number;
  fonte: string;
  faixaTabela?: [number, number]; // só na parcela alterada cujo fator da tabela varia de carga para carga
  tabelaMudou: boolean; // o fator da tabela não é mais o que havia quando o usuário alterou
};

export type Demanda = {
  parcelas: ParcelaDemanda[];
  instaladaKw: number;
  demandaKw: number;
  demandaKva: number;
  avisos: string[];
};

const FP_DA_DEMANDA = 0.92;
const NORMA = 'NDU 001';

type Motor = 'motor-mono' | 'motor-tri';
const TABELAS_DE_MOTOR: Record<Motor, Record<string, LinhaMotor>> = {
  'motor-mono': TABELA_12,
  'motor-tri': TABELA_13,
};

const linhaDoMotor = ({ tipo, cv }: Carga): LinhaMotor | undefined =>
  eMotor(tipo) && cv && Object.hasOwn(TABELAS_DE_MOTOR[tipo], cv) ? TABELAS_DE_MOTOR[tipo][cv] : undefined;

// Potência elétrica instalada, com a quantidade; a do motor sem cv é a do eixo dividida pelo rendimento. Supõe a carga já aceita por calcularDemanda (que não confere reservas).
export function potenciaDaCarga(c: Carga): { kw: number; kva: number } {
  const linha = linhaDoMotor(c);
  if (linha) {
    const kva = linha.kva * c.quantidade;
    return { kw: kva * linha.cos, kva };
  }
  const total = (c.potencia * c.quantidade) / 1000 / (pedeRendimento(c) ? c.rendimento ?? NaN : 1);
  return c.unidade === 'W' ? { kw: total, kva: total / c.fp } : { kw: total * c.fp, kva: total };
}

const ajusteValido = ({ fator, motivo }: Ajuste) => fator >= 0 && fator <= 1 && motivo.trim() !== '';
const ERRO_DE_AJUSTE = 'O fator alterado deve ficar entre 0 e 1 e ter o motivo.';

function errosDaCarga(c: Carga): Erro[] {
  const erros: Erro[] = [];
  const erro = (campo: string, mensagem: string) =>
    erros.push({ campo: `${c.id}.${campo}`, mensagem: `${c.descricao || 'Carga'}: ${mensagem}` });

  if (!Number.isInteger(c.quantidade) || c.quantidade < 1) erro('quantidade', 'informe uma quantidade inteira, de 1 ou mais.');
  if (eMotor(c.tipo) && c.cv) {
    if (!linhaDoMotor(c)) erro('cv', `não há motor de ${c.cv} cv na tabela da NDU 001.`);
  } else {
    if (!(c.potencia > 0 && Number.isFinite(c.potencia))) erro('potencia', 'informe uma potência maior que zero.');
    if (!(c.fp > 0 && c.fp <= 1)) erro('fp', 'o fator de potência deve ser maior que 0 e no máximo 1.');
    if (pedeRendimento(c) && !(c.rendimento != null && c.rendimento > 0 && c.rendimento <= 1)) {
      erro('rendimento', `${c.rendimento == null || Number.isNaN(c.rendimento) ? '' : 'o rendimento vai de 0 a 1, como 0,92: '}`
        + 'informe o rendimento, ou 1 se a potência já for a elétrica absorvida.');
    }
  }
  // Números finitos, mas absurdos, estouram ou zeram o total e virariam NaN adiante.
  if (!erros.length) {
    const { kw, kva } = potenciaDaCarga(c);
    if (![kw, kva].every((v) => v > 0 && Number.isFinite(v))) erro('potencia', 'a potência total está fora do que dá para calcular.');
  }
  if (c.ajuste) {
    if (c.tipo !== 'especifico') erro('ajuste', 'o fator por carga só vale para carga específica.');
    else if (!ajusteValido(c.ajuste)) erro('ajuste', ERRO_DE_AJUSTE);
  }
  return erros;
}

// Parcela antes do ajuste. `linhas` é o fator de cada carga dentro dela.
type Base = {
  id: string;
  grupo: Grupo;
  descricao: string;
  fonte: string;
  cargas: Carga[];
  demandaKw: number; // pela tabela
  linhas: number[];
  ajuste?: Ajuste;
};

const soma = (valores: number[]) => valores.reduce((total, v) => total + v, 0);
const instalada = (cargas: Carga[]) => soma(cargas.map((c) => potenciaDaCarga(c).kw));
const unidades = (cargas: Carga[]) => soma(cargas.map((c) => c.quantidade));

// Um fator só para todas as cargas da parcela.
function uniforme(
  id: string, grupo: Grupo, descricao: string, fonte: string, cargas: Carga[], fator: number, ajuste?: Ajuste,
): Base {
  return { id, grupo, descricao, fonte, cargas, demandaKw: instalada(cargas) * fator, linhas: cargas.map(() => fator), ajuste };
}

// Faixas cumulativas da Tabela 5: cada fator só sobre a parte da potência dentro da faixa.
function demandaPorFaixas(kw: number, faixas: Faixas): number {
  let anterior = 0;
  let demanda = 0;
  faixas.forEach(([ate, fator], i) => {
    // Acima do fim da tabela, o último fator continua.
    const limite = i === faixas.length - 1 ? Infinity : ate;
    demanda += (Math.max(0, Math.min(kw, limite) - anterior) * fator) / 100;
    anterior = ate;
  });
  return demanda;
}

function iluminacaoETomadas(cargas: Carga[], atividade: Atividade, ajuste?: Ajuste): Base {
  const kw = instalada(cargas);
  const demanda = demandaPorFaixas(kw, TABELA_5[atividade]);
  return {
    id: 'd1', grupo: 'd1', descricao: 'Iluminação e tomadas', fonte: `${NORMA}, Tabela 5`, cargas,
    demandaKw: demanda, linhas: cargas.map(() => demanda / kw), ajuste,
  };
}

// Tabelas 12 e 13: a coluna vem do número de motores daquela tabela; cada motor usa a própria linha.
// Motor sem cv está acima da tabela: entra a 100% e não conta para a coluna.
function motores(tipo: Motor, cargas: Carga[], ajuste?: Ajuste): Base {
  const numero = unidades(cargas.filter(linhaDoMotor));
  const coluna = numero <= 1 ? 0 : numero === 2 ? 1 : numero <= 5 ? 2 : 3;
  const linhas = cargas.map((c) => {
    const linha = linhaDoMotor(c);
    return linha ? linha.demanda[coluna] / linha.kva : 1;
  });
  const [id, descricao, tabela] = tipo === 'motor-mono'
    ? (['d6-mono', 'Motores monofásicos', 12] as const)
    : (['d6-tri', 'Motores trifásicos', 13] as const);
  return {
    id, grupo: 'd6', descricao, fonte: `${NORMA}, Tabela ${tabela}`, cargas,
    demandaKw: soma(cargas.map((c, i) => potenciaDaCarga(c).kw * linhas[i])), linhas, ajuste,
  };
}

type Solda = keyof typeof TABELA_14;
const SOLDAS: Record<Solda, [string, string]> = {
  'solda-arco': ['d7-arco', 'Máquinas de solda a arco e aparelhos de galvanização'],
  'solda-resistencia': ['d7-resistencia', 'Máquinas de solda a resistência'],
  'raios-x': ['d7-raios-x', 'Aparelhos de raios X'],
};

// Tabela 14: os aparelhos ocupam as posições do maior para o menor (em kW, o que dá a maior demanda).
function soldas(tipo: Solda, cargas: Carga[], ajuste?: Ajuste): Base {
  const fatores = TABELA_14[tipo].map((f) => f / 100);
  const demais = fatores.at(-1)!;
  const proprios = fatores.slice(0, -1); // posições com fator próprio
  const porUnidade = (c: Carga) => potenciaDaCarga(c).kw / c.quantidade;

  const linhas = new Map<Carga, number>();
  let posicao = 0;
  for (const c of [...cargas].sort((a, b) => porUnidade(b) - porUnidade(a))) {
    const nasProprias = proprios.slice(posicao, posicao + c.quantidade);
    linhas.set(c, (soma(nasProprias) + demais * (c.quantidade - nasProprias.length)) / c.quantidade);
    posicao += c.quantidade;
  }

  const [id, descricao] = SOLDAS[tipo];
  return {
    id, grupo: 'd7', descricao, fonte: `${NORMA}, Tabela 14`, cargas,
    demandaKw: soma(cargas.map((c) => potenciaDaCarga(c).kw * linhas.get(c)!)),
    linhas: cargas.map((c) => linhas.get(c)!), ajuste,
  };
}

function montarBases(cargas: Carga[], atividade: Atividade, ajustes: Partial<Record<string, Ajuste>>): Base[] {
  const bases: Base[] = [];
  const dos = (...tipos: TipoCarga[]) => cargas.filter((c) => tipos.includes(c.tipo));
  const se = (lista: Carga[], montar: (lista: Carga[]) => Base) => {
    if (lista.length) bases.push(montar(lista));
  };
  const porAparelhos = (id: string, grupo: Grupo, descricao: string, tipo: TipoCarga, numero: number, tabela: Faixas) =>
    se(dos(tipo), (lista) =>
      uniforme(id, grupo, descricao, `${NORMA}, Tabela ${numero}`, lista,
        fatorPorNumero(tabela, unidades(lista)) / 100, ajustes[id]));

  se(dos('iluminacao', 'tug'), (lista) => iluminacaoETomadas(lista, atividade, ajustes.d1));
  porAparelhos('d2', 'd2', 'Aquecimento de água', 'agua', 6, TABELA_6);
  porAparelhos('d3', 'd3', 'Secadora, micro-ondas, lava-louça e hidromassagem', 'lavanderia', 7, TABELA_7);
  porAparelhos('d4', 'd4', 'Fogões e fornos elétricos', 'fogao', 8, TABELA_8);
  const [numeroDoAr, tabelaDoAr] = atividade === 'residencia' ? [10, TABELA_10] : [11, TABELA_11];
  porAparelhos('d5-unitario', 'd5', 'Ar-condicionado de janela ou split', 'ar-unitario', numeroDoAr, tabelaDoAr);
  se(dos('ar-central'), (lista) =>
    uniforme('d5-central', 'd5', 'Ar-condicionado central', `${NORMA}, seção 9, nota I`, lista, 1, ajustes['d5-central']));
  se(dos('motor-mono'), (lista) => motores('motor-mono', lista, ajustes['d6-mono']));
  se(dos('motor-tri'), (lista) => motores('motor-tri', lista, ajustes['d6-tri']));
  for (const tipo of Object.keys(SOLDAS) as Solda[]) {
    se(dos(tipo), (lista) => soldas(tipo, lista, ajustes[SOLDAS[tipo][0]]));
  }
  for (const c of dos('especifico')) {
    bases.push(uniforme(`especifico-${c.id}`, 'outros', c.descricao, 'Carga específica, a 100%', [c], 1, c.ajuste));
  }
  return bases;
}

function avisosDe(cargas: Carga[], atividade: Atividade): string[] {
  const avisos: string[] = [];
  const iluminacao = instalada(cargas.filter((c) => c.tipo === 'iluminacao' || c.tipo === 'tug'));
  const [fim, ultimo] = TABELA_5.residencia.at(-1)!;
  if (atividade === 'residencia' && iluminacao > fim) {
    avisos.push(
      `Iluminação e tomadas com ${formatar(iluminacao, 2)} kW: a Tabela 5 da residência termina em ${fim} kW; `
      + `aplicado ${ultimo}% no excedente.`,
    );
  }
  for (const c of cargas) {
    if (pedeRendimento(c)) {
      avisos.push(
        `Motor "${c.descricao}" sem potência em cv das Tabelas 12 e 13: fator de 100%; consultar a concessionária.`,
      );
    }
  }
  if (cargas.some((c) => c.tipo === 'solda-arco' || c.tipo === 'solda-resistencia')) {
    avisos.push('Máquina de solda a transformador em ligação V-V invertida: informar o dobro da potência (NDU 001, seção 9, nota VII).');
  }
  return avisos;
}

export function calcularDemanda(
  cargas: Carga[], atividade: Atividade, ajustes: Partial<Record<string, Ajuste>>,
): { ok: true; demanda: Demanda; fatorPorCarga: Record<string, number> } | { ok: false; erros: Erro[] } {
  // Aparelho reserva não entra na demanda (seção 9, nota VI), então o que falta nele não a impede.
  const ativas = cargas.filter((c) => !c.reserva);
  const erros = ativas.flatMap(errosDaCarga);
  if (erros.length) return { ok: false, erros };

  const bases = montarBases(ativas, atividade, ajustes);

  // Só se confere o ajuste das parcelas que existem; o da carga específica já foi conferido.
  const invalidos = bases.filter((b) => b.ajuste && !ajusteValido(b.ajuste));
  if (invalidos.length) {
    return {
      ok: false,
      erros: invalidos.map((b) => ({ campo: `${b.id}.ajuste`, mensagem: `${b.descricao}: ${ERRO_DE_AJUSTE}` })),
    };
  }

  const fatorPorCarga: Record<string, number> = Object.fromEntries(cargas.map((c) => [c.id, 0]));
  const parcelas = bases.map(({ id, grupo, descricao, fonte, cargas: daParcela, demandaKw, linhas, ajuste }) => {
    const instaladaKw = instalada(daParcela);
    const fatorTabela = demandaKw / instaladaKw;
    const fator = ajuste ? ajuste.fator : fatorTabela;
    // Fator alterado vale igual para cada carga: quem alimenta só as menores não fica com menos que o digitado.
    daParcela.forEach((c, i) => {
      fatorPorCarga[c.id] = ajuste ? ajuste.fator : linhas[i];
    });
    const parcela: ParcelaDemanda = {
      id, grupo, descricao, quantidade: unidades(daParcela), instaladaKw, fatorTabela, fator,
      demandaKw: ajuste ? instaladaKw * fator : demandaKw, fonte,
      tabelaMudou: ajuste?.daTabela != null && Math.abs(ajuste.daTabela - fatorTabela) > 1e-9,
    };
    if (ajuste) {
      parcela.motivo = ajuste.motivo;
      const faixa: [number, number] = [Math.min(...linhas), Math.max(...linhas)];
      if (faixa[1] - faixa[0] > 1e-9) parcela.faixaTabela = faixa;
    }
    return parcela;
  });

  const demandaKw = soma(parcelas.map((p) => p.demandaKw));
  return {
    ok: true,
    demanda: {
      parcelas, instaladaKw: instalada(ativas), demandaKw, demandaKva: demandaKw / FP_DA_DEMANDA,
      avisos: avisosDe(ativas, atividade),
    },
    fatorPorCarga,
  };
}
