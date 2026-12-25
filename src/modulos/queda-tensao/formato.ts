import { formatar, formatarAbaixo, formatarContraLimite, paraCampo, parComparado } from '../../nucleo/numeros';
import { semCaixa, semIlegais } from '../../nucleo/nomes';
import { paralelosPorFase } from '../ampacidade/calculo';
import { TOLERANCIA, type Entrada, type Resultado, type SecaoMinima } from './calculo';

// Como os resultados aparecem, na tela e no relatório.
export const volts = (valor: number) => `${formatar(valor, 2)} V`;
export const amperes = (valor: number) => `${formatar(valor, 2)} A`;
export const watts = (valor: number) => `${formatar(valor, paraCampo(valor).split(',')[1]?.length ?? 0)} W`;
export const metros = (valor: number) => `${formatarAbaixo(valor, 1)} m`;
export const limite = (valor: number) => `${paraCampo(valor)}%`;

// Queda ou elevação em módulo, sempre lida contra o limite do cenário.
export const quedaDe = (pct: number, limitePct: number) => `${formatarContraLimite(Math.abs(pct), limitePct)}%`;
export const quedaPct = (r: Resultado, limitePct: number) =>
  `${r.quedaV < 0 ? 'Elevação ' : ''}${quedaDe(r.quedaPct, limitePct)}`;
export const quedaV = (r: Resultado) => `${r.quedaV < 0 ? 'Elevação ' : ''}${volts(Math.abs(r.quedaV))}`;
export const veredito = (atende: boolean) => (atende ? 'ATENDE' : 'NÃO ATENDE');
export const situacao = (r: Resultado) => veredito(r.atende);
// Com as mesmas casas do passo de Iz na memória.
export function parDeAmpacidade(corrente: number, iz: number): { corrente: string; capacidade: string } {
  const par = parComparado(corrente, iz, TOLERANCIA);
  return { corrente: `${par.a} A`, capacidade: `${par.b} A` };
}
export function correnteECapacidade(corrente: number, iz: number): string {
  const par = parDeAmpacidade(corrente, iz);
  return `Corrente ${par.corrente} / Capacidade ${par.capacidade}`;
}
// A situação geral e, com a ampacidade verificada, o critério que não atende.
export function situacaoComMotivo(r: Resultado): string {
  if (r.atende || !r.ampacidade) return situacao(r);
  const motivos = [!r.atendeQueda && (r.quedaV < 0 ? 'elevação de tensão' : 'queda'), !r.ampacidade.atende && 'ampacidade'].filter(Boolean);
  return `${situacao(r)} (${motivos.join(' e ')})`;
}

// Com elevação e ampacidade verificada, o critério da tensão é dito pelos dois nomes.
export const temElevacao = (r: Resultado) => r.quedaV < 0 && r.ampacidade !== undefined;
export function definida({ criterio }: SecaoMinima, elevacao: boolean): string {
  if (criterio === 'ambos') return 'definida pelos dois critérios';
  if (criterio === 'ampacidade') return 'definida pela ampacidade';
  return elevacao ? 'definida pelo limite de queda ou elevação de tensão' : 'definida pela queda de tensão';
}
// A seção indicada para condutores em paralelo só vale com o número deles.
export const secaoIndicada = (secao: number, condutoresPorFase: number) =>
  `${paraCampo(secao)} mm²${condutoresPorFase > 1 ? `, com ${condutoresPorFase} condutores por fase` : ''}`;
// Quando não há seção mínima: o critério a que nenhuma seção atende.
export function nenhumaSecao({ porQueda, porAmpacidade, criterio }: SecaoMinima, elevacao: boolean): string {
  const nenhuma = 'Nenhuma seção desta família atende';
  if (porQueda && porAmpacidade) return `${nenhuma} aos dois critérios.`;
  if (porQueda) return `${nenhuma} ao critério de ampacidade.`;
  // Sem instalação, o único critério é a queda.
  const tambem = !porAmpacidade && criterio === 'ampacidade' ? ' nem ao de ampacidade' : '';
  return `${nenhuma} ao ${elevacao ? 'limite de queda ou elevação' : 'critério de queda'} de tensão${tambem}.`;
}

// Menos circuitos agrupados que condutores por fase, já conferido: acompanha a situação da ampacidade.
export const notaDosParalelos = ({ instalacao, condutoresPorFase }: Entrada) =>
  (instalacao && instalacao.circuitos < condutoresPorFase ? paralelosPorFase(instalacao.circuitos, condutoresPorFase) : '');

// NBR 5410, 6.2.5.5.1 e 6.2.5.5.5.
export const PREMISSA_DO_GRUPO = 'Com mais de um circuito agrupado, supõe-se que os condutores do grupo tenham a mesma temperatura '
  + 'máxima de serviço, a da classe adotada, e seções numa faixa de três tamanhos padronizados consecutivos.';

export const avisoDaTemperatura = (classe: number, tempCondutor: number) => `Isolação de ${classe} °C com a temperatura do condutor `
  + `em ${paraCampo(tempCondutor)} °C: a queda de tensão pode ficar subestimada, se o condutor trabalhar mais quente.`;

// O que o cálculo da ampacidade pede para conferir, sem o aviso do que nunca é verificado.
export function avisosDoCalculo({ instalacao, tempCondutor }: Entrada, { ampacidade }: Resultado): string[] {
  if (!instalacao || !ampacidade) return [];
  const subestimada = instalacao.classe === 90 && tempCondutor <= 70;
  return [...ampacidade.avisos, ...(subestimada ? [avisoDaTemperatura(90, tempCondutor)] : [])];
}

// Um cenário sem nome é chamado pela posição; se outro já se chama assim, pelo número livre seguinte.
export function nomesDosCenarios(cenarios: { nome: string }[]): string[] {
  const escritos = cenarios.map(({ nome }) => semIlegais(nome).trim());
  const usados = new Set(escritos.filter(Boolean).map(semCaixa));
  return escritos.map((nome, i) => {
    if (nome) return nome;
    let numero = i + 1;
    while (usados.has(semCaixa(`Cenário ${numero}`))) numero += 1;
    usados.add(semCaixa(`Cenário ${numero}`));
    return `Cenário ${numero}`;
  });
}
// Dois com o mesmo nome digitado, ou um nome que é só número: o rótulo sozinho não diz de qual se fala.
export function nomesConfundem(cenarios: { nome: string }[]): boolean {
  const escritos = cenarios.map(({ nome }) => semCaixa(semIlegais(nome).trim())).filter(Boolean);
  return new Set(escritos).size < escritos.length || escritos.some((n) => /^[\d.,\s]*\d[\d.,\s]*$/.test(n));
}
export const nomeDoCenario = (cenarios: { nome: string }[], indice: number) => nomesDosCenarios(cenarios)[indice];

// "Cenário 3" já diz o que é: nenhuma frase põe "cenário" antes dele.
export const jaDizCenario = (rotulo: string) => /^cen[aá]rio(?!\p{L})/iu.test(rotulo.normalize('NFC'));
// O número de um rótulo "Cenário N".
export const numeroNoRotulo = (rotulo: string) => {
  const achado = /^cen[aá]rio\s*(\d+)/iu.exec(rotulo.normalize('NFC'));
  return achado ? Number(achado[1]) : undefined;
};
export const citarCenario = (rotulo: string, abre = '“', fecha = '”') =>
  `${jaDizCenario(rotulo) ? '' : 'cenário '}${abre}${rotulo}${fecha}`;

export const AVISO_CRITERIO = 'Atende somente ao critério de queda de tensão. Verifique ampacidade e proteção.';
export const AVISO_INSTALACAO = 'Não verifica proteção, curto-circuito nem seção mínima por tipo de circuito.';
// Na conclusão do relatório o texto não pode afirmar que atende: há cenários que não atendem.
export const AVISO_CONCLUSAO = 'Verificação restrita ao critério de queda de tensão. Verifique ampacidade e proteção.';
export const AVISO_CONCLUSAO_INSTALACAO = 'Não foram verificados proteção, curto-circuito e seção mínima por tipo de circuito.';
