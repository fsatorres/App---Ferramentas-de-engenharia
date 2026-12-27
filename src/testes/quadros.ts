// Projetos de quadros para os testes, sobre os cabos de fábrica.
import corfioCsv from '../catalogo/dados/cabos-corfio-bt.csv?raw';
import { lerCsv } from '../catalogo/csv';
import { ORIGEM_PADRAO } from '../catalogo/fabrica';
import type { EstudoQuadros } from '../estudos/tipos';
import {
  novoCircuito, novoProjeto, type Circuito, type Curto, type Fase, type LinhaDeDisjuntor, type Projeto, type Quadro, type TrafoDaCarga, type Transformador, type Trecho,
} from '../modulos/quadros/projeto';
import type { Carga } from '../modulos/quadros/tiposDeCarga';

const lido = lerCsv(corfioCsv);
if (!lido.ok) throw new Error('planilha de cabos');
export const corfio = lido.cabos;
export const HEPR = 'Corfio HEPR Flexível 0,6/1 kV unipolar';

// Os casos de cálculo foram medidos com o BWF (PVC): ficam nele de propósito, qualquer que seja o padrão do app.
const vazio = novoProjeto(corfio.filter((c) => c.origem === 'Corfio BWF Flexível 750 V'));
const base: Projeto = { ...vazio, cabos: corfio };

let contador = 0;
export const carga = (dados: Partial<Carga> = {}): Carga => ({
  id: `carga-${++contador}`, descricao: 'Equipamento', tipo: 'especifico', quantidade: 1, potencia: 1000, unidade: 'W',
  fp: 1, reserva: false, ...dados,
});

const trecho = (dados: Partial<Trecho> = {}): Trecho => ({
  ...structuredClone(vazio.quadros[0].alimentador), comprimento: 1, circuitosInformados: 1, ...dados,
});
export const trechoHepr = (dados: Partial<Trecho> = {}): Trecho => {
  const t = trecho({ origemCabo: HEPR, tempCondutor: 90, ...dados });
  return { ...t, instalacao: { ...t.instalacao, tipoCabo: 'unipolar', classe: 90 } };
};

export const quadro = (id: string, dados: Partial<Omit<Quadro, 'alimentador'>> & { alimentador?: Partial<Trecho> } = {}): Quadro => ({
  id, nome: id, local: '', paiId: null, reservaPct: 0, ...dados, alimentador: trecho(dados.alimentador),
});

export const circuito = (
  id: string, quadroId: string, fases: string, cargas: Carga[],
  { trecho: doTrecho, ...dados }: Partial<Omit<Circuito, 'trecho'>> & { trecho?: Partial<Trecho> } = {},
): Circuito => ({
  ...novoCircuito(base, quadroId), id, nome: id, fases: [...fases] as Fase[], comNeutro: fases.length !== 2, cargas,
  ...dados, trecho: trecho(doTrecho),
});

export const projeto = (dados: Partial<Projeto> = {}): Projeto => ({ ...base, quadros: [quadro('QDG')], ...dados });

// Estudo com todos os campos preenchidos, inclusive os opcionais, para as idas e voltas. Nomes fictícios.
// Uma cópia a cada chamada: os testes alteram o que recebem.
export const estudoQuadros = (dados: Partial<EstudoQuadros> = {}): EstudoQuadros => structuredClone({
  id: 'quadros-1', modulo: 'quadros', nome: 'Galpão de exemplo', cliente: 'Cliente fictício', local: 'Local',
  responsavel: 'Responsável', registro: 'CREA 0', art: '1', revisao: '00',
  criadoEm: '2026-01-10T12:00:00.000Z', alteradoEm: '2026-01-11T12:00:00.000Z', versaoApp: '0.2.0',
  projeto: projeto({
    ajustes: { d1: { fator: 0.9, motivo: 'Medição', daTabela: 0.86 } },
    fatoresSoNoTotal: true,
    semMedidor: true,
    quadros: [
      quadro('QDG', { alimentador: { comprimento: 12.5, secao: 25, disjuntor: 63 } }),
      quadro('QD1', { paiId: 'QDG', local: 'Sala', reservaPct: 20, ajuste: { fator: 1, motivo: 'Uso contínuo', daTabela: null },
        ajustes: { d1: { fator: 0.8, motivo: 'Medição', daTabela: 0.86 } },
        unifilar: { barramento: 125, dps: { quantidade: 4, tensao: 275, classe: 'II', corrente: 20 }, reservas: 3, entrada: 'Eletroduto aparente' } }),
      quadro('QD2', { paiId: 'QD1' }),
    ],
    circuitos: [
      circuito('c1', 'QDG', 'ABC', [
        carga({ id: 'k1', tipo: 'motor-tri', cv: '7.1/2' }),
        carga({ id: 'k2', reserva: true, ajuste: { fator: 0.5, motivo: 'Simultaneidade', daTabela: null } }),
      ], { observacao: 'Comando por temporizador', trecho: { eletroduto: 'E1', circuitosInformados: null, arranjo: '3 condutores em trifólio' } }),
      circuito('c2', 'QD2', 'A', [carga({ id: 'k3', tipo: 'iluminacao', unidade: 'VA', fp: 0.92 })], { uso: 'iluminacao' }),
    ],
    aDistribuir: [carga({ id: 'k4' })],
    cabos: corfio.slice(0, 3),
  }),
  rascunhos: { c2: { comprimento: '12,' }, k3: { potencia: '1.250' }, QD1: { 'unifilar:barramento': '12,' } },
  textos: { objetivo: 'Objetivo', conclusao: 'Conclusão' },
  emissoes: [{
    revisao: '00', data: '2026-01-10', descricao: 'Emissão inicial', versaoApp: '0.2.0', atende: false, demandaKva: 12.5,
    resultados: [{ alvoId: 'QDG', nome: 'QDG', secao: 25, in: 63, ib: 40.5, iz: 89, quedaAcumuladaPct: 0.7, atende: true }],
  }],
  ...dados,
});

// Três quadros e 40 circuitos, tudo preenchido e atendendo, para o relatório. Nomes fictícios.
export function estudoDeExemplo(): EstudoQuadros {
  const DO_QUADRO = [
    { id: 'QDG', circuitos: 14 }, { id: 'QD1', circuitos: 14 }, { id: 'QD2', circuitos: 12 },
  ];
  const MODELOS = [
    { nome: 'Iluminação', uso: 'iluminacao', fases: 1, carga: { tipo: 'iluminacao', quantidade: 12, potencia: 40, fp: 0.92 } },
    { nome: 'Tomadas', uso: 'forca', fases: 1, carga: { tipo: 'tug', quantidade: 8, potencia: 100, fp: 0.92 } },
    { nome: 'Chuveiro', uso: 'forca', fases: 2, carga: { tipo: 'agua', potencia: 4400 } },
    { nome: 'Ar-condicionado', uso: 'forca', fases: 1, carga: { tipo: 'ar-unitario', potencia: 1100, fp: 0.92 } },
    { nome: 'Motor da bomba', uso: 'forca', fases: 3, carga: { tipo: 'motor-tri', cv: '3' } },
  ] as const;
  const circuitos = DO_QUADRO.flatMap(({ id, circuitos: quantos }) => Array.from({ length: quantos }, (_, i) => {
    const { nome, uso, fases, carga: dados } = MODELOS[i % MODELOS.length];
    const ligadas = fases === 3 ? 'ABC' : fases === 2 ? ['AB', 'BC', 'AC'][i % 3] : 'ABC'[i % 3];
    const chave = `${id}-${i + 1}`;
    return circuito(chave, id, ligadas, [carga({ id: `carga-${chave}`, descricao: nome, ...dados })], {
      numero: String(i + 1), nome: `${nome} ${i + 1}`, uso, trecho: { comprimento: 12 },
    });
  }));
  return estudoQuadros({
    id: 'exemplo', nome: 'Edificação de exemplo', rascunhos: {}, emissoes: [], textos: { objetivo: '', conclusao: '' },
    projeto: projeto({
      quadros: [
        quadro('QDG', { local: 'Térreo', alimentador: { comprimento: 15 } }),
        quadro('QD1', { local: '1º pavimento', paiId: 'QDG', reservaPct: 20, alimentador: { comprimento: 10 } }),
        quadro('QD2', { local: 'Cobertura', paiId: 'QD1', alimentador: { comprimento: 8 } }),
      ],
      circuitos,
    }),
  });
}

// O projeto do roteiro de conferência do unifilar: 380/220 V, um quadro e cinco circuitos,
// todos com neutro, como o app cria. Dados fictícios.
export function estudoDoRoteiro(): EstudoQuadros {
  const eletroduto = (nome: string, comprimento: number) => ({ trecho: { eletroduto: nome, circuitosInformados: null, comprimento } });
  return estudoQuadros({
    id: 'roteiro', nome: 'Obra fictícia', rascunhos: {}, emissoes: [], textos: { objetivo: '', conclusao: '' },
    projeto: projeto({
      tensaoLinha: 380, tensaoFase: 220, atividade: 'escritorio',
      quadros: [quadro('QDG', { local: 'Térreo', alimentador: { comprimento: 15 } })],
      circuitos: [
        circuito('iluminacao', 'QDG', 'A', [carga({ tipo: 'iluminacao', quantidade: 10, potencia: 100, fp: 0.92 })],
          { numero: '1', nome: 'Iluminação', uso: 'iluminacao', ...eletroduto('E1', 20) }),
        circuito('tomadas', 'QDG', 'C', [carga({ tipo: 'tug', quantidade: 10, potencia: 200, fp: 0.92 })],
          { numero: '2', nome: 'Tomadas', ...eletroduto('E1', 25) }),
        circuito('chuveiro', 'QDG', 'AB', [carga({ tipo: 'agua', potencia: 5500 })],
          { numero: '3', nome: 'Chuveiro', comNeutro: true, ...eletroduto('E2', 18) }),
        circuito('ar', 'QDG', 'C', [carga({ tipo: 'ar-unitario', potencia: 2000, fp: 0.92 })],
          { numero: '4', nome: 'Ar-condicionado', ...eletroduto('E3', 22) }),
        circuito('bomba', 'QDG', 'ABC', [carga({ tipo: 'motor-tri', potencia: 3680, fp: 0.85, rendimento: 0.85 })],
          { numero: '5', nome: 'Bomba', comNeutro: true, ...eletroduto('E4', 30) }),
      ],
    }),
  });
}

// O transformador do exemplo do projeto: 75 kVA, 380/220 V ou o que se pedir. O trecho 2 usa o mesmo cabo de `quadro`.
export const transformador = (dados: Partial<Omit<Transformador, 'secundario'>> & { secundario?: Partial<Trecho> } = {}): Transformador => ({
  nome: 'TR1', tipo: 'isolador', ligacao: 'triangulo-estrela', tensaoLinha: 220, tensaoFase: 127, potencia: 75, impedancia: 4,
  perdasVazio: 400, perdasTotais: 1800, ...dados, secundario: trecho(dados.secundario),
});

// O transformador dentro de um circuito: o trifásico de 15 kVA, triângulo-estrela, 220/127 V, ou o que se pedir.
export const trafoDaCarga = (dados: Partial<Omit<TrafoDaCarga, 'secundario'>> & { secundario?: Partial<Trecho> } = {}): TrafoDaCarga => ({
  ...transformador({ potencia: 15, perdasVazio: 100, perdasTotais: 450 }), comNeutro: false, ...dados, secundario: trecho(dados.secundario),
});
export const monofasico = (dados: Parameters<typeof trafoDaCarga>[0] = {}): TrafoDaCarga =>
  trafoDaCarga({ ligacao: 'monofasico', tensaoFase: null, potencia: 3, perdasVazio: 30, perdasTotais: 120, ...dados });

// O exemplo do projeto: QDG em 380/220 V, QD2 em 220/127 V com 50 kVA equilibrados, FP 0,92. Dados fictícios.
export function projetoComTrafo(dados: Partial<Projeto> = {}): Projeto {
  const corfitox = (comprimento: number) => ({ origemCabo: ORIGEM_PADRAO, comprimento });
  return projeto({
    tensaoLinha: 380, tensaoFase: 220,
    quadros: [
      quadro('QDG', { alimentador: corfitox(5) }),
      quadro('QD2', { paiId: 'QDG', alimentador: corfitox(30), transformador: transformador({ secundario: corfitox(5) }) }),
    ],
    circuitos: [circuito('c1', 'QD2', 'ABC', [carga({ id: 'k1', potencia: 50000, unidade: 'VA', fp: 0.92 })])],
    ...dados,
  });
}

// Curto-circuito ligado, com o disparo e todos os circuitos marcados, e tudo atende: c1 com uma conferência da 0.7.0, sem uso; c2
// com outra linha, escolhida; o geral de QD1 e o trecho depois do transformador de c3 com valores próprios. Dados fictícios.
export function projetoComCurto(): Projeto {
  const cabo = (dados: Partial<Trecho>): Partial<Trecho> => ({ origemCabo: ORIGEM_PADRAO, arranjo: '3 condutores em trifólio', ...dados });
  const linha = (id: string, nome: string, energia: LinhaDeDisjuntor['correntes'][0]['energia']): LinhaDeDisjuntor => ({
    id, nome, fonte: 'Catálogo fictício, p. 1', curvas: ['B', 'C', 'D'], capacidades: [{ ate: 230, ka: 30 }, { ate: 440, ka: 20 }],
    correntes: [{ de: 6, ate: 630, disparo: null, energia }],
  });
  const curto: Curto = {
    ligado: true, verificarDisparo: true,
    fonte: {
      modo: 'transformador', potencia: 150, impedancia: 3.5, perdasVazio: 300, perdasTotais: 2150, potenciaDeCurto: 100,
      cabo: { origemCabo: ORIGEM_PADRAO, arranjo: null, secao: 95, neutro: 95, condutoresPorFase: 1, comprimento: 5 },
    },
    disjuntores: [linha('l1', 'Linha A', null), linha('l2', 'Linha B', { desde: 0.1, pontos: [{ ik: 5, i2t: 15000 }, { ik: 20, i2t: 40000 }], tensao: 440 })],
    particulares: {
      c1: {
        analisar: true,
        conferido: {
          referencia: 'Catálogo fictício, p. 3', ik: 6500, secao: 4, neutro: 4, suporta: 211600, origemCabo: ORIGEM_PADRAO, in: 16, curva: 'C', tensao: 380, linhaId: 'l1', dadosDaLinha: '[]', proprios: null,
        },
      },
      c2: { analisar: true, linhaId: 'l2' }, 'QD1:geral': { capacidade: { ka: 15, tensao: 380 } },
      'c3:secundario': { disparo: 200, energia: { ik: 5, i2t: 30000, tensao: 220 } }, c3: { analisar: true, linhaId: 'l2' },
    },
  };
  return projeto({
    tensaoLinha: 380, tensaoFase: 220, curto,
    quadros: [
      quadro('QDG', { alimentador: cabo({ comprimento: 15, secao: 70, disjuntor: 125 }) }),
      quadro('QD1', { paiId: 'QDG', alimentador: cabo({ comprimento: 10, secao: 25, disjuntor: 50 }) }),
    ],
    circuitos: [
      circuito('c1', 'QDG', 'A', [carga({ id: 'k1' })], { numero: '1', nome: 'Tomadas', trecho: cabo({ comprimento: 20, secao: 4, disjuntor: 16 }) }),
      circuito('c2', 'QD1', 'ABC', [carga({ id: 'k2', potencia: 3000 })], { numero: '2', nome: 'Forno', trecho: cabo({ comprimento: 5, secao: 4, disjuntor: 16 }) }),
      circuito('c3', 'QDG', 'ABC', [carga({ id: 'k3', potencia: 5000 })], {
        numero: '3', nome: 'Torno', comNeutro: false, trecho: cabo({ comprimento: 5, secao: 6, disjuntor: 20 }),
        transformador: trafoDaCarga({ secundario: cabo({ comprimento: 2, secao: 6, disjuntor: 20 }) }),
      }),
    ],
  });
}
