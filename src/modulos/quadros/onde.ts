// Diz em português onde fica, no estudo de quadros, um valor que o leitor recusou.

export const CAMPOS: Record<string, string> = {
  id: 'identificação', nome: 'nome', cliente: 'cliente', local: 'local', responsavel: 'responsável', registro: 'registro',
  art: 'ART', revisao: 'revisão', criadoEm: 'data de criação', alteradoEm: 'data de alteração', versaoApp: 'versão do app',
  textos: 'textos do relatório', objetivo: 'objetivo', conclusao: 'conclusão', rascunhos: 'textos por terminar',
  projeto: 'projeto', tensaoLinha: 'tensão de linha', tensaoFase: 'tensão de fase', origem: 'origem',
  quedaInicialPct: 'queda inicial', atividade: 'atividade', ajustes: 'fatores de demanda alterados',
  fatoresSoNoTotal: 'aviso sobre os fatores da instalação',
  desprezarLeves: 'desprezar os circuitos pouco carregados', quadros: 'quadros', circuitos: 'circuitos',
  aDistribuir: 'cargas a distribuir', disjuntores: 'disjuntores', cabos: 'cabos',
  paiId: 'quadro de origem', alimentador: 'alimentador', reservaPct: 'reserva para crescimento',
  ajuste: 'fator de demanda alterado', fator: 'fator', motivo: 'motivo', daTabela: 'fator da tabela',
  quadroId: 'quadro', numero: 'número', uso: 'uso', fases: 'fases', comNeutro: 'neutro', cargas: 'cargas', trecho: 'cabo e proteção',
  descricao: 'descrição', tipo: 'tipo da carga', quantidade: 'quantidade', potencia: 'potência', unidade: 'unidade da potência',
  fp: 'fator de potência', cv: 'potência em cv', rendimento: 'rendimento', reserva: 'aparelho de reserva',
  origemCabo: 'cabo', arranjo: 'arranjo dos cabos', comprimento: 'comprimento', condutoresPorFase: 'condutores por fase',
  tempCondutor: 'temperatura do condutor', secao: 'seção', disjuntor: 'disjuntor', curva: 'curva do disjuntor',
  tipoDisjuntor: 'tipo do disjuntor', eletroduto: 'eletroduto', circuitosInformados: 'circuitos agrupados',
  paralelosConferidos: 'conferência dos condutores em paralelo', neutroCarregado: 'neutro carregado', neutroReduzido: 'neutro reduzido',
  instalacao: 'instalação', metodo: 'método de instalação', tipoCabo: 'tipo de cabo', classe: 'classe da isolação',
  agrupamento: 'agrupamento', temperatura: 'temperatura da instalação', resistividadeSolo: 'resistividade do solo',
  disposicao: 'disposição', distancia: 'distância entre cabos',
  material: 'material', isolacao: 'isolação', r: 'resistência', x: 'reatância', tempRef: 'temperatura de referência', fonte: 'fonte',
  emissoes: 'revisões emitidas', data: 'data', resultados: 'resultados', atende: 'situação', demandaKva: 'demanda',
  geral: 'disjuntor geral na entrada', unifilar: 'dados do unifilar', barramento: 'corrente do barramento', dps: 'DPS', reservas: 'espaços de reserva',
  entrada: 'observação na entrada', observacao: 'observação no unifilar', semMedidor: 'medidor no unifilar',
  alvoId: 'identificação', in: 'corrente do disjuntor', ib: 'corrente de projeto', iz: 'capacidade do cabo',
  quedaAcumuladaPct: 'queda acumulada',
  transformador: 'transformador', secundario: 'depois do transformador', ligacao: 'ligação do transformador', impedancia: 'impedância',
  perdasVazio: 'perdas em vazio', perdasTotais: 'perdas totais', recomecarNoTransformador: 'recomeço da queda no transformador',
  trafos: 'transformadores', trafosDosCircuitos: 'transformadores dos circuitos', circuitoId: 'circuito', cargaKva: 'potência das cargas',
  tensaoNoPrimario: 'tensão no primário', carregamentoPct: 'carregamento', quedaPct: 'queda interna', perdas: 'perdas do transformador',
  secaoFixada: 'seção', disjuntorFixado: 'disjuntor', quedaInterna: 'queda interna no desenho',
  curto: 'curto-circuito', ligado: 'verificar curto-circuito', verificarDisparo: 'verificar o disparo no fim da linha', analisar: 'analisar o circuito no curto-circuito', modo: 'tipo de fonte', potenciaDeCurto: 'potência de curto-circuito da média tensão',
  alimenta: 'quem alimenta a instalação', automatica: 'potência estimada pela demanda', deTabela: 'impedância e perdas de tabela',
  cabo: 'cabo até a origem', neutro: 'seção do neutro', maxima: 'Ik máxima', minima: 'Ik mínima', particulares: 'dados próprios de um disjuntor',
  curvas: 'curvas', capacidades: 'capacidades de interrupção', ate: 'valor até', ka: 'capacidade de interrupção', correntes: 'faixas de corrente',
  de: 'valor a partir de', disparo: 'corrente de disparo', energia: 'I²t', desde: 'Ik a partir da qual o I²t vale', pontos: 'pontos do I²t', ik: 'Ik',
  i2t: 'I²t', tensao: 'tensão', linhaId: 'linha de disjuntores', capacidade: 'capacidade de interrupção', conferido: 'conferência no catálogo',
  referencia: 'referência',
  interrompe: 'situação da interrupção', dispara: 'situação do disparo instantâneo', aquece: 'situação do aquecimento do cabo',
  dadosDaLinha: 'dados da linha de disjuntores', proprios: 'valores próprios do disjuntor', linhas: 'verificações dos disjuntores', porTerminar: 'campos por terminar',
  neutroDepois: 'neutro depois do transformador', isolacaoDepois: 'isolação depois do transformador',
};
// Listas de campos com nome próprio dentro do quadro: o nome vai antes do campo.
const BLOCOS = ['alimentador', 'transformador', 'secundario', 'curto', 'fonte', 'cabo', 'conferido'];
const DO_DPS: Record<string, string> = {
  quantidade: 'quantidade de DPS', tensao: 'tensão do DPS', classe: 'classe do DPS', corrente: 'corrente nominal do DPS',
};
const DO_CURTO: Record<string, string> = { tipo: 'tipo de falta', origem: 'Ik na origem' }; // do que a revisão emitida guarda
export const DA_FONTE: Record<string, string> = { tipo: 'tipo do transformador' };
const DO_TRAFO: Record<string, string> = { tipo: 'tipo', comNeutro: 'neutro depois do transformador' };
// Um item de cada lista.
const ITENS: Record<string, string> = {
  quadros: 'quadro', circuitos: 'circuito', cargas: 'carga', aDistribuir: 'carga a distribuir', cabos: 'cabo', disjuntores: 'disjuntor',
  fases: 'fase', emissoes: 'revisão emitida', resultados: 'resultado', trafos: 'transformador',
  trafosDosCircuitos: 'transformador de circuito', capacidades: 'capacidade', correntes: 'faixa de corrente', pontos: 'ponto do I²t', curvas: 'curva', linhas: 'disjuntor',
};

// O transformador emitido de um circuito é chamado pelo circuito, que está nos resultados da mesma revisão.
function circuitoEmitido(revisao: unknown, item: unknown): string {
  const { resultados } = (revisao ?? {}) as { resultados?: unknown };
  const { circuitoId } = (item ?? {}) as { circuitoId?: unknown };
  return escrito(Array.isArray(resultados) ? resultados.find((r) => r?.alvoId === circuitoId)?.nome : '');
}

const escrito = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

// 'projeto.circuitos[2].cargas[0].potencia' → 'circuito 3 “Chuveiro”, carga 1: potência'. O estudo pode estar danificado.
export function ondeNoEstudo(estudo: unknown, caminho: string): string {
  const partes: string[] = [];
  let atual = estudo;
  let daLista: unknown; // quem tem a lista em que se entrou
  let anterior = '';
  let campo = '';
  let noCurto = false; // ali os disjuntores são linhas de catálogo, e não correntes
  for (const [, nome, indice] of caminho.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
    if (nome) daLista = atual;
    noCurto ||= nome === 'curto';
    atual = (atual as Record<string, unknown> | null | undefined)?.[nome ?? indice];
    const doCircuito = indice !== undefined && anterior === 'trafosDosCircuitos' && circuitoEmitido(daLista, atual);
    if (doCircuito) {
      partes.push(`transformador do circuito “${doCircuito}”`);
      campo = '';
    } else if (indice !== undefined) {
      const item = atual as { nome?: unknown; numero?: unknown } | null | undefined;
      // O circuito é chamado pelo número que o usuário deu; sem ele, e nos demais, vale a posição.
      const numero = (anterior === 'circuitos' && escrito(item?.numero)) || Number(indice) + 1;
      const chamado = escrito(item?.nome);
      partes.push(`${noCurto && anterior === 'disjuntores' ? 'linha de disjuntores' : ITENS[anterior] ?? 'item'} ${numero}${chamado && ` “${chamado}”`}`);
      campo = '';
    } else if (anterior === 'dps' && Object.hasOwn(DO_DPS, nome)) {
      campo = DO_DPS[nome];
    } else if (anterior === 'particulares') { // a chave é a do trecho: não diz nada a quem lê
      partes.push(CAMPOS.particulares);
      campo = '';
    } else if (Object.hasOwn(CAMPOS, nome)) {
      if (BLOCOS.includes(anterior) && nome !== 'secundario') partes.push(CAMPOS[anterior]);
      const doTrafo = anterior === 'transformador' || partes.at(-1)?.startsWith('transformador ');
      campo = (doTrafo && DO_TRAFO[nome]) || (anterior === 'fonte' && DA_FONTE[nome]) || (noCurto && DO_CURTO[nome]) || CAMPOS[nome];
      if (anterior === 'energia' && nome === 'fonte') campo = 'fonte do I²t';
    } // Chaves dos ajustes e dos rascunhos não dizem nada a quem lê: fica o nome da lista.
    anterior = nome ?? '';
  }
  return partes.join(', ') + (partes.length && campo ? ': ' : '') + campo;
}
