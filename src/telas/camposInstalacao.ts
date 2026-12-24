import {
  agrupamentosDoMetodo, avisoDosParalelos, classeDaIsolacao, sugerirTipo, type Agrupamento, type Instalacao,
} from '../modulos/ampacidade/calculo';
import { METODOS, type Metodo, type Referencia, type TipoCabo } from '../modulos/ampacidade/metodos';
import {
  AGRUPAMENTOS, CARREGADOS, CLASSES, comCondicao, DISPOSICOES, DISTANCIAS, TIPOS_CABO,
} from '../modulos/ampacidade/rotulos';
import { lerNumero, paraCampo } from '../nucleo/numeros';
import type { Campos } from './campos';

// Campos da instalação no formulário. `instMetodo` vazio: não se verifica a ampacidade. Os demais seguem a
// sugestão até o usuário os trocar; `instEscolhas` diz quais já são dele. O ar e o solo têm cada um a sua
// temperatura, para que uma nunca valha pela outra.
export const CAMPOS_INST = [
  'instTipoCabo', 'instClasse', 'instCarregados', 'instAgrupamento', 'instDisposicao', 'instDistancia',
  'instCircuitos', 'instTemperaturaAr', 'instTemperaturaSolo', 'instResistividade',
] as const;
export type CampoInst = (typeof CAMPOS_INST)[number];

export const NOMES: Record<CampoInst, string> = {
  instTipoCabo: 'Tipo de cabo', instClasse: 'Classe da isolação', instCarregados: 'Condutores carregados',
  instAgrupamento: 'Agrupamento', instDisposicao: 'Disposição dos cabos', instDistancia: 'Distância',
  instCircuitos: 'Circuitos agrupados', instTemperaturaAr: 'Temperatura ambiente',
  instTemperaturaSolo: 'Temperatura do solo', instResistividade: 'Resistividade térmica do solo',
};

const ROTULOS: Partial<Record<CampoInst, Record<string, string>>> = {
  instTipoCabo: TIPOS_CABO, instClasse: CLASSES, instCarregados: CARREGADOS, instAgrupamento: AGRUPAMENTOS,
  instDisposicao: DISPOSICOES, instDistancia: DISTANCIAS,
};
const NUMERICOS: CampoInst[] = ['instCircuitos', 'instTemperaturaAr', 'instTemperaturaSolo', 'instResistividade'];

export const ehNumerico = (campo: string) => (NUMERICOS as string[]).includes(campo);

export const metodoEscolhido = (c: Campos): Metodo | undefined => METODOS.find((m) => m.id === c.instMetodo);

const escolhas = (c: Campos) => new Set((c.instEscolhas ?? '').split(' ').filter(Boolean));

const inteiro = (texto: string | undefined) => {
  const valor = lerNumero(texto ?? '');
  return valor !== null && Number.isInteger(valor) && valor >= 1 ? valor : undefined;
};

// Cada conjunto em paralelo conta como um circuito. O método G não admite nem paralelos nem outros circuitos.
const circuitosDosParalelos = (c: Campos) =>
  (Object.values(metodoEscolhido(c)?.referencia ?? {}).includes('G') ? 1 : inteiro(c.condutores) ?? 1);

function sugestao(campo: CampoInst, c: Campos): string {
  switch (campo) {
    case 'instTipoCabo':
      // Antes de escolher a seção, a origem e o arranjo já estão nos filtros do catálogo.
      return sugerirTipo(c.origem || c.caboModo === 'manual' ? { origem: c.origem, arranjo: c.arranjo }
        : { origem: c.filtroOrigem ?? '', arranjo: c.filtroArranjo ?? '' }) ?? '';
    case 'instClasse': return String(classeDaIsolacao(c.isolacao) ?? '');
    case 'instCarregados': return c.sistema === 'tri' ? '3' : '2';
    case 'instAgrupamento': return agrupamentos(c)[0] ?? '';
    // Reaberto, não se sabe se o número era escolha ou sugestão: sozinho, ele não diminui.
    case 'instCircuitos': return String(Math.max(circuitosDosParalelos(c), inteiro(c.instCircuitosDoArquivo) ?? 1));
    case 'instTemperaturaAr': return '30';
    case 'instTemperaturaSolo': return '20';
    case 'instResistividade': return '2,5';
    default: return ''; // a disposição e a distância são perguntadas
  }
}

// O que vale no campo: a escolha do usuário ou, sem ela, a sugestão.
export const valorInst = (campo: CampoInst, c: Campos): string =>
  (escolhas(c).has(campo) ? c[campo] ?? '' : sugestao(campo, c));

const tipoDe = (c: Campos) => valorInst('instTipoCabo', c) as TipoCabo | '';

// A referência do método para o tipo de cabo; sem o tipo, todas as possíveis.
export function referencias(c: Campos): Referencia[] {
  const metodo = metodoEscolhido(c);
  const tipo = tipoDe(c);
  if (!metodo) return [];
  if (!tipo) return [...new Set(Object.values(metodo.referencia))];
  return metodo.referencia[tipo] ? [metodo.referencia[tipo]] : [];
}

const noSolo = (c: Campos) => Object.values(metodoEscolhido(c)?.referencia ?? {}).includes('D');

function agrupamentos(c: Campos): Agrupamento[] {
  const metodo = metodoEscolhido(c);
  if (!metodo) return [];
  const tipo = tipoDe(c);
  // Com o tipo por escolher, ou que o método não prevê, valem os do método: são os mesmos para todo tipo.
  return agrupamentosDoMetodo(metodo.id, tipo && metodo.referencia[tipo] ? tipo : Object.keys(metodo.referencia)[0] as TipoCabo);
}

function disposicoes(c: Campos): string[] {
  const refs = referencias(c);
  if (refs.includes('G')) return ['horizontal', 'vertical'];
  return refs.includes('F') && valorInst('instCarregados', c) !== '2' ? ['trifolio', 'plano'] : [];
}

function distancias(c: Campos): string[] {
  const agrupamento = valorInst('instAgrupamento', c);
  if (agrupamento === 'eletrodutos-enterrados') return ['nula', '0,25', '0,5', '1,0'];
  return agrupamento === 'diretamente-enterrados' ? ['nula', 'diametro', '0,125', '0,25', '0,5'] : [];
}

function admitidos(campo: CampoInst, c: Campos): string[] {
  switch (campo) {
    case 'instTipoCabo': return ['isolado', 'unipolar', 'multipolar'];
    case 'instClasse': return classeDaIsolacao(c.isolacao) === 70 ? ['70'] : ['70', '90'];
    case 'instCarregados': return c.sistema === 'tri' ? ['3', '4'] : ['2', '3', '4'];
    case 'instAgrupamento': return agrupamentos(c);
    case 'instDisposicao': return disposicoes(c);
    case 'instDistancia': return distancias(c);
    default: return [];
  }
}

export const rotuloDe = (campo: CampoInst, valor: string) => ROTULOS[campo]?.[valor] ?? valor;

// As opções de uma lista. O valor atual aparece sempre, mesmo que não valha: a tela não mostra outro no lugar dele.
export function opcoesInst(campo: CampoInst, c: Campos): [string, string][] {
  const atual = valorInst(campo, c);
  const valores = admitidos(campo, c);
  return [
    ...(atual === '' ? [['', 'Escolha…'] as [string, string]] : []),
    ...(atual === '' || valores.includes(atual) ? valores : [...valores, atual]).map((v): [string, string] => [v, rotuloDe(campo, v)]),
  ];
}

const daMetodo = (m: Metodo) => comCondicao(`${m.numero} – ${m.rotulo}`, m);

// Só os métodos que preveem o tipo de cabo; um já escolhido que deixou de servir continua à vista, dito como tal.
export function opcoesDeMetodo(c: Campos): [string, string][] {
  const tipo = tipoDe(c);
  return [
    ['', 'Não verificar a ampacidade'],
    ...METODOS.flatMap((m): [string, string][] => {
      if (!tipo || m.referencia[tipo]) return [[m.id, daMetodo(m)]];
      return m.id === c.instMetodo ? [[m.id, `${daMetodo(m)}: não prevê este tipo de cabo`]] : [];
    }),
  ];
}

// Só aparece, e só entra no cálculo, o campo que vale para a escolha.
export function visivel(campo: CampoInst, c: Campos): boolean {
  if (!metodoEscolhido(c)) return false;
  switch (campo) {
    // A de um cabo de 70 °C não se escolhe; a de um de 90 pode ter de baixar à do grupo.
    case 'instClasse': return sugestao(campo, c) !== '70' || valorInst(campo, c) !== '70';
    case 'instDisposicao': return disposicoes(c).length > 0;
    case 'instDistancia': return distancias(c).length > 0;
    case 'instTemperaturaAr': return !noSolo(c);
    case 'instTemperaturaSolo':
    case 'instResistividade': return noSolo(c);
    default: return true;
  }
}

// O número de circuitos, quando é menor que o de condutores por fase: pode ser, com os conjuntos separados, mas é o
// usuário quem diz. `instParalelosConferidos` vale para os números, o método e o agrupamento com que se conferiu.
function circuitosAMenos(c: Campos): number | undefined {
  const circuitos = inteiro(valorInst('instCircuitos', c));
  return metodoEscolhido(c) && circuitos !== undefined && circuitos < circuitosDosParalelos(c) ? circuitos : undefined;
}
const faltaConferirParalelos = (c: Campos) => circuitosAMenos(c) !== undefined && !c.instParalelosConferidos;
const contextoDosParalelos = (c: Campos) =>
  JSON.stringify([c.instMetodo, inteiro(c.condutores), valorInst('instCircuitos', c), valorInst('instAgrupamento', c)]);

const temperaturaDe = (c: Campos): CampoInst => (noSolo(c) ? 'instTemperaturaSolo' : 'instTemperaturaAr');

// O que falta vira texto vazio ou NaN, que o cálculo recusa apontando o campo.
export function instalacaoDosCampos(c: Campos): Instalacao | undefined {
  if (!c.instMetodo) return undefined;
  const valor = (campo: CampoInst) => valorInst(campo, c);
  const numero = (campo: CampoInst) => lerNumero(valor(campo)) ?? NaN;
  const opcional = (campo: CampoInst) => (visivel(campo, c) ? valor(campo) : '');
  const disposicao = opcional('instDisposicao') as NonNullable<Instalacao['disposicao']> | '';
  const distancia = opcional('instDistancia') as NonNullable<Instalacao['distancia']> | '';
  return {
    metodo: c.instMetodo,
    tipoCabo: valor('instTipoCabo') as TipoCabo,
    classe: numero('instClasse') as Instalacao['classe'],
    condutoresCarregados: numero('instCarregados') as Instalacao['condutoresCarregados'],
    ...(disposicao && { disposicao }),
    agrupamento: valor('instAgrupamento') as Agrupamento,
    circuitos: numero('instCircuitos'),
    ...(circuitosAMenos(c) !== undefined && c.instParalelosConferidos && { paralelosConferidos: true }),
    ...(distancia && { distancia }),
    temperatura: numero(temperaturaDe(c)),
    ...(noSolo(c) && { resistividadeSolo: numero('instResistividade') }),
  };
}

// A instalação gravada não diz o que foi escolha: é do usuário o que não coincide com a sugestão. Também não traz os
// números que estavam ocultos ao salvar: se reaparecerem, não há resultado até conferir (`…Ausente`). Sem instalação
// gravada, falta tudo, e um aviso só vale por todos (`instNaoGravada`).
export function comInstalacaoGravada(c: Campos, i: Instalacao | undefined): Campos {
  if (!i) return { ...c, instNaoGravada: 'sim', ...Object.fromEntries(NUMERICOS.map((campo) => [ausente(campo), 'sim'])) };
  const gravados: Partial<Record<CampoInst, string>> = {
    instTipoCabo: i.tipoCabo, instClasse: String(i.classe), instCarregados: String(i.condutoresCarregados),
    instAgrupamento: i.agrupamento, instDisposicao: i.disposicao, instDistancia: i.distancia,
    instCircuitos: paraCampo(i.circuitos),
  };
  let novo: Campos = {
    ...c, instMetodo: i.metodo, instReaberta: 'sim', ...(i.paralelosConferidos && { instParalelosConferidos: 'sim' }),
  };
  gravados[temperaturaDe(novo)] = paraCampo(i.temperatura);
  // No solo, sem a resistividade gravada o campo fica vazio, com o erro: a sugestão não vale pelo que falta.
  if (noSolo(novo)) gravados.instResistividade = i.resistividadeSolo ? paraCampo(i.resistividadeSolo) : '';
  for (const campo of CAMPOS_INST) {
    const valor = gravados[campo];
    if (valor !== undefined && valor !== sugestao(campo, novo)) novo = escolher(novo, campo, valor);
    if (valor === undefined && ehNumerico(campo)) novo = { ...novo, [ausente(campo)]: 'sim' };
  }
  if (!escolhas(novo).has('instCircuitos') && i.circuitos > 1) novo.instCircuitosDoArquivo = paraCampo(i.circuitos);
  return novo;
}

const escolher = (c: Campos, campo: CampoInst, valor: string): Campos =>
  ({ ...c, [campo]: valor, instEscolhas: [...escolhas(c).add(campo)].join(' ') });

// O aviso guarda só o valor de antes e o motivo; o de agora é lido na hora, para nunca dizer um que o cálculo não usa.
const trocou = (campo: CampoInst) => `${campo}Trocou`;
const anterior = (campo: CampoInst) => `${campo}Anterior`;
const motivoDaTroca = (campo: CampoInst) => `${campo}Motivo`;
const ausente = (campo: CampoInst) => `${campo}Ausente`;

const semAviso = (campo: CampoInst): Campos =>
  ({ [trocou(campo)]: '', [anterior(campo)]: '', [motivoDaTroca(campo)]: '', [ausente(campo)]: '' });

// O “Conferi” de um campo. O aviso da instalação que não estava no arquivo fica no dos circuitos.
export const dispensarAviso = (campo: CampoInst): Campos =>
  ({ ...semAviso(campo), ...(campo === 'instCircuitos' && { instNaoGravada: '', instParalelosConferidos: 'sim' }) });

// De volta ao valor de antes, não há troca a avisar.
const temTroca = (campo: CampoInst, c: Campos) =>
  Boolean(c[trocou(campo)]) && c[anterior(campo)] !== valorInst(campo, c);

const faltaNoArquivo = (campo: CampoInst, c: Campos) =>
  Boolean(c.instNaoGravada ? campo === 'instCircuitos' : c[ausente(campo)]);

// Os avisos que saem com “Conferi”; os outros só saem quando o campo muda.
export const podeConferir = (campo: CampoInst, c: Campos) => temTroca(campo, c) || faltaNoArquivo(campo, c)
  || (campo === 'instCircuitos' && faltaConferirParalelos(c));

function avisoDoArquivo(campo: CampoInst, c: Campos): string {
  const valor = c[ausente(campo)] ? `${NOMES[campo]}: está em ${rotuloDe(campo, valorInst(campo, c))}. ` : '';
  if (!c.instNaoGravada) return `${valor}O valor anterior, se havia, não está no arquivo. Confira antes de usar o resultado.`;
  const outros = noSolo(c) ? 'o agrupamento, a temperatura e a resistividade do solo' : 'o agrupamento e a temperatura';
  return `${valor}A instalação não está no arquivo deste estudo. Confira ${valor && 'também '}os condutores carregados, ${outros}.`;
}

// O que o app trocou no campo, o que não estava no arquivo ou a escolha que não é a sugerida.
export function avisoDe(campo: CampoInst, c: Campos): string {
  if (!metodoEscolhido(c) || (!visivel(campo, c) && campo !== 'instClasse')) return '';
  const nome = NOMES[campo];
  const valor = rotuloDe(campo, valorInst(campo, c));
  const partes: string[] = [];
  if (temTroca(campo, c)) {
    const antes = rotuloDe(campo, c[anterior(campo)]) || 'o campo vazio';
    const troca = valor ? `o app trocou ${antes} por ${valor}` : `o app desfez a escolha ${antes}`;
    partes.push(`${nome}: ${troca}.`, c[motivoDaTroca(campo)], 'Confira antes de usar o resultado.');
  }
  if (faltaNoArquivo(campo, c)) partes.push(avisoDoArquivo(campo, c));
  const aMenos = campo === 'instCircuitos' ? circuitosAMenos(c) : undefined;
  if (aMenos !== undefined) {
    // Depois de conferido, o aviso continua à vista, sem o botão.
    partes.push(avisoDosParalelos(aMenos, inteiro(c.condutores)!),
      faltaConferirParalelos(c) ? 'Se for assim, escolha “Conferi”; se não, corrija o número.' : '');
  }
  if (partes.length) return partes.filter(Boolean).join(' ');
  const sugerido = sugestao(campo, c);
  if (campo === 'instCarregados' && c.instReaberta && Number(valorInst(campo, c)) > Number(sugerido)) {
    return `${nome}: está em ${valor}. A sugestão para o sistema escolhido é ${sugerido}, menor. Confira.`;
  }
  const dosParalelos = circuitosDosParalelos(c);
  if (campo === 'instCircuitos' && !escolhas(c).has(campo) && inteiro(c.condutores) && Number(sugerido) > dosParalelos) {
    return `${nome}: está em ${valor}. É o número do arquivo; a sugestão para os condutores por fase é ${dosParalelos}, menor. Confira.`;
  }
  return campo === 'instTipoCabo' && sugerido && sugerido !== valorInst(campo, c)
    ? `${nome}: está em ${valor}. A sugestão para o cabo escolhido é “${rotuloDe(campo, sugerido)}”. Confira.` : '';
}

// Um número que o app trocou ou que não estava no arquivo: a sugestão pode ser menos segura que o dado real, e não há
// resultado até o usuário conferir ou digitar outro. Assim o aviso também não se perde ao reabrir o estudo.
export const porConferir = (c: Campos): Record<string, string> => Object.fromEntries(
  NUMERICOS.filter((campo) => visivel(campo, c) && podeConferir(campo, c)).map((campo) => {
    if (campo === 'instCircuitos' && faltaConferirParalelos(c) && !temTroca(campo, c) && !faltaNoArquivo(campo, c)) {
      return [campo, `${NOMES[campo]}: são menos que os condutores por fase. Confira e escolha “Conferi”, ou digite outro.`];
    }
    if (temTroca(campo, c)) return [campo, `${NOMES[campo]}: confira o valor trocado pelo app e escolha “Conferi”, ou digite outro.`];
    return [campo, c.instNaoGravada
      ? 'A instalação não está no arquivo deste estudo: confira os campos dela e escolha “Conferi”.'
      : `${NOMES[campo]}: o valor não está no arquivo. Confira e escolha “Conferi”, ou digite outro.`];
  }),
);

export const avisosDaInstalacao = (c: Campos): CampoInst[] => CAMPOS_INST.filter((campo) => avisoDe(campo, c));

// Volta à sugestão, com o aviso do que mudou e por quê.
function voltar(c: Campos, campo: CampoInst, motivo: string): Campos {
  return {
    ...c,
    instEscolhas: [...escolhas(c)].filter((e) => e !== campo).join(' '),
    [trocou(campo)]: 'sim',
    [anterior(campo)]: valorInst(campo, c),
    [motivoDaTroca(campo)]: motivo,
  };
}

const NAO_VALE = 'A opção anterior não vale para o método e o tipo de cabo escolhidos.';

// Aplica uma mudança do formulário. Uma escolha do usuário só é trocada quando a mudança de outro campo a torna
// impossível ou recusada pelo cálculo; o que já estava recusado antes continua como está, com o erro.
// `errosDe` devolve os erros do cálculo pelo nome do campo do formulário.
export function comMudancaNaInstalacao(
  antes: Campos, mudanca: Campos, errosDe: (c: Campos) => Record<string, string>,
): Campos {
  const c = aplicarMudanca(antes, mudanca, errosDe);
  return c.instParalelosConferidos && contextoDosParalelos(antes) !== contextoDosParalelos(c)
    ? { ...c, instParalelosConferidos: '' } : c;
}

function aplicarMudanca(
  antes: Campos, mudanca: Campos, errosDe: (c: Campos) => Record<string, string>,
): Campos {
  let c: Campos = { ...antes, ...mudanca };
  const mexidos = CAMPOS_INST.filter((campo) => campo in mudanca);
  for (const campo of mexidos) c = { ...escolher(c, campo, mudanca[campo]), ...semAviso(campo) };
  if (mexidos.includes('instCircuitos')) c = { ...c, instCircuitosDoArquivo: '' };
  // Conferida a instalação toda, estão conferidos os números à vista; os ocultos, só quando aparecerem.
  if (antes.instNaoGravada && !c.instNaoGravada) {
    for (const campo of NUMERICOS) if (visivel(campo, c)) c = { ...c, [ausente(campo)]: '' };
  }
  // Reaberto, não se sabe se os carregados eram escolha ou sugestão. Diminuir aumentaria a capacidade: só o usuário o faz.
  const eram = valorInst('instCarregados', antes);
  if (c.instReaberta && !mexidos.includes('instCarregados') && Number(valorInst('instCarregados', c)) < Number(eram)) {
    c = { ...escolher(c, 'instCarregados', eram), ...semAviso('instCarregados') };
  }
  if (!metodoEscolhido(c)) return c;

  const recusado = (estado: Campos) => {
    const erros = errosDe(estado);
    return (campo: CampoInst): string => {
      if (!visivel(campo, estado) && campo !== 'instClasse') return '';
      const valor = valorInst(campo, estado);
      const impossivel = campo in ROTULOS && valor !== '' && !admitidos(campo, estado).includes(valor);
      return erros[campo] ?? (impossivel ? NAO_VALE : '');
    };
  };
  const jaRecusado = metodoEscolhido(antes) ? recusado(antes) : () => '';
  const diminuiria = (campo: CampoInst, estado: Campos) => campo === 'instCarregados' && Boolean(estado.instReaberta)
    && Number(sugestao(campo, estado)) < Number(valorInst(campo, estado));
  const podeVoltar = CAMPOS_INST.filter((campo) => !mexidos.includes(campo) && !jaRecusado(campo));
  // Um de cada vez: desfazer uma escolha pode resolver ou criar a recusa de outra.
  for (;;) {
    const motivo = recusado(c);
    const campo = podeVoltar.find((k) => escolhas(c).has(k) && valorInst(k, c) !== sugestao(k, c)
      && !diminuiria(k, c) && motivo(k));
    if (!campo) break;
    c = voltar(c, campo, motivo(campo));
  }
  // O motivo só é dito enquanto o valor de antes continuar recusado.
  for (const campo of CAMPOS_INST) {
    if (temTroca(campo, c)) c = { ...c, [motivoDaTroca(campo)]: recusado(escolher(c, campo, c[anterior(campo)]))(campo) };
  }
  return c;
}

// Nome do campo do formulário para cada campo da instalação apontado pelo cálculo; a seção é a do cabo.
export function campoDaInstalacao(campo: string, c: Campos): string {
  if (campo === 'temperatura') return temperaturaDe(c);
  const nomes: Record<string, string> = {
    metodo: 'instMetodo', tipoCabo: 'instTipoCabo', classe: 'instClasse', condutoresCarregados: 'instCarregados',
    disposicao: 'instDisposicao', agrupamento: 'instAgrupamento', circuitos: 'instCircuitos',
    distancia: 'instDistancia', resistividadeSolo: 'instResistividade',
  };
  return nomes[campo] ?? campo;
}

// O que se vê com a parte "Instalação" recolhida.
export function resumoDaInstalacao(c: Campos): string {
  const metodo = metodoEscolhido(c);
  if (!metodo) return 'Ampacidade não verificada';
  const circuitos = valorInst('instCircuitos', c).trim();
  const temperatura = valorInst(temperaturaDe(c), c).trim();
  return [
    daMetodo(metodo),
    `${circuitos || '?'} ${circuitos === '1' ? 'circuito' : 'circuitos'}`,
    `${noSolo(c) ? 'solo a ' : ''}${temperatura || '?'} °C`,
  ].join(' · ');
}
