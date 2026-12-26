import { canonico } from './estudos';
import type { Estudo } from './tipos';

const CITADOS = 5;
const DADOS: [string, (e: Estudo) => unknown][] = [
  ['nome', (e) => e.nome], ['cliente', (e) => e.cliente], ['local', (e) => e.local], ['responsável', (e) => e.responsavel],
  ['registro profissional', (e) => e.registro], ['ART', (e) => e.art], ['revisão', (e) => e.revisao],
  ['objetivo', (e) => e.textos.objetivo], ['conclusões', (e) => e.textos.conclusao],
];

type ComId = { id: string };

// O que a lista `minha` tem que a outra não tem, ou tem diferente, com nomes; e quantos só há na outra.
function daLista<T extends ComId>(oQue: string, minha: T[], outra: T[], nomear: (x: T) => string): string[] {
  const la = new Map(outra.map((x) => [x.id, canonico(x)]));
  const meus = minha.filter((x) => la.get(x.id) !== canonico(x)).map((x) => `“${nomear(x)}”`);
  const aqui = new Set(minha.map((x) => x.id));
  const excluidos = outra.filter((x) => !aqui.has(x.id)).length;
  const citados = meus.length > CITADOS ? `${meus.slice(0, CITADOS).join(', ')} e mais ${meus.length - CITADOS}` : meus.join(', ');
  return [
    ...(meus.length ? [`${oQue} ${citados}`] : []),
    ...(excluidos ? [`${oQue}: ${excluidos === 1 ? '1 que só existe' : `${excluidos} que só existem`} na versão salva`] : []),
  ];
}

// Em que a edição desta janela difere da versão salva: é o que se perde ao ficar com a salva.
export function diferencas(minha: Estudo, salva: Estudo): string[] {
  const dados = DADOS.filter(([, ler]) => ler(minha) !== ler(salva)).map(([nome]) => nome);
  const emissoes = canonico(minha.emissoes) === canonico(salva.emissoes) ? [] : ['revisões emitidas'];
  if (minha.modulo === 'quadros' && salva.modulo === 'quadros') {
    const { quadros, circuitos, curto, ...resto } = minha.projeto;
    const { quadros: outrosQuadros, circuitos: outrosCircuitos, curto: outroCurto, ...outroResto } = salva.projeto;
    return [
      ...dados,
      ...daLista('quadros', quadros, outrosQuadros, (q) => q.nome.trim() || 'sem nome'),
      ...daLista('circuitos', circuitos, outrosCircuitos, (c) => `${c.numero} ${c.nome}`.trim()),
      ...(canonico(resto) === canonico(outroResto) ? [] : ['dados do projeto ou da demanda']),
      ...(canonico(curto) === canonico(outroCurto) ? [] : ['dados do curto-circuito']),
      ...(canonico(minha.rascunhos) === canonico(salva.rascunhos) ? [] : ['campos por terminar']),
      ...emissoes,
    ];
  }
  if (minha.modulo === 'quadros' || salva.modulo === 'quadros') return [...dados, 'todo o conteúdo'];
  return [...dados, ...daLista('cenários', minha.cenarios, salva.cenarios, (c) => c.nome), ...emissoes];
}
