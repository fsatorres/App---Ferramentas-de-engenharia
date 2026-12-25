import { carga, circuito, corfio, projeto, quadro, trechoHepr } from '../../testes/quadros';
import { calcularComRascunhos } from './rascunhos';

const base = () => projeto({
  quadros: [quadro('QDG'), quadro('QD1', { paiId: 'QDG' })],
  circuitos: [circuito('c1', 'QD1', 'A', [carga({ id: 'k1' })])],
  cabos: corfio,
});

test('sem rascunhos, é o próprio calcularProjeto', () => {
  expect(calcularComRascunhos(base(), {}).atende).toBe(true);
});

test.each([
  ['comprimento', { c1: { comprimento: '12,' } }, 'Comprimento: “12,”'],
  ['condutores por fase', { c1: { condutoresPorFase: '' } }, 'Condutores por fase: em branco'],
  ['potência da carga', { k1: { potencia: '1.250' } }, 'Potência: “1.250”'],
])('%s por terminar: o circuito não atende com o valor antigo', (_, rascunhos, texto) => {
  const r = calcularComRascunhos(base(), rascunhos);
  expect(r.atende).toBe(false);
  expect(r.circuitos.c1.pendencias.join(' ')).toContain(texto);
  expect(r.circuitos.c1.dimensionado).toBeNull();
});

test('a carga por terminar também derruba os alimentadores acima', () => {
  const r = calcularComRascunhos(base(), { k1: { potencia: '' } });
  expect(r.quadros.QDG.dimensionado).toBeNull();
  expect(r.quadros.QDG.pendencias.length).toBeGreaterThan(0);
});

test('fator de parcela sem motivo: os alimentadores que o usam ficam pendentes', () => {
  const r = calcularComRascunhos(base(), { projeto: { 'fator:especifico-k1': '0,5', 'motivo:especifico-k1': '' } });
  expect(r.atende).toBe(false);
  expect(r.pendencias.some((x) => x.alvoId === null && x.mensagem.includes('por terminar'))).toBe(true);
  expect(r.quadros.QDG.pendencias.length).toBeGreaterThan(0);
  expect(r.demanda).toBeNull();
  // A tabela das parcelas continua à vista, com o que está gravado, para o fator ser terminado.
  expect(r.guardado.demanda!.parcelas.map((x) => x.id)).toEqual(['especifico-k1']);
});

test('rascunho de parcela que não existe mais não prende o projeto', () => {
  expect(calcularComRascunhos(base(), { projeto: { 'fator:d1': '0,5' } }).atende).toBe(true);
});

test('dados gerais por terminar são pendência do projeto', () => {
  const r = calcularComRascunhos(base(), { projeto: { quedaInicialPct: 'x' } });
  expect(r.atende).toBe(false);
  expect(r.pendencias.some((x) => x.alvoId === null && x.mensagem.includes('Queda inicial: “x”'))).toBe(true);
});

test('temperatura da instalação por terminar', () => {
  const p = base();
  p.circuitos[0].trecho = trechoHepr();
  const r = calcularComRascunhos(p, { c1: { temperatura: '' } });
  expect(r.circuitos.c1.dimensionado).toBeNull();
});

// Uma pendência por campo: a do texto, sem a que o cálculo daria pelo valor que falta.
test.each([
  ['c1', 'comprimento', 'Comprimento'],
  ['c1', 'circuitosInformados', 'Circuitos agrupados'],
  ['c1', 'condutoresPorFase', 'Condutores por fase'],
  ['k1', 'potencia', 'Potência'],
  ['k1', 'quantidade', 'Quantidade'],
  ['k1', 'fp', 'Fator de potência'],
])('%s.%s por terminar: uma pendência só', (alvo, campo, nome) => {
  const so = [`${nome}: “1,” não é um número claro. O resultado espera a correção.`];
  const r = calcularComRascunhos(base(), { [alvo]: { [campo]: '1,' } });
  expect(r.circuitos.c1.pendencias).toEqual(so);
  expect(r.pendencias.filter((x) => x.alvoId === 'c1').map((x) => x.mensagem)).toEqual(so);
});

test('o mesmo nos dados gerais e na carga a distribuir', () => {
  const p = base();
  p.aDistribuir = [carga({ id: 'k2' })];
  const doProjeto = (r: ReturnType<typeof calcularComRascunhos>) =>
    r.pendencias.filter((x) => x.alvoId === null && !x.mensagem.includes('a distribuir')).map((x) => x.mensagem);
  expect(doProjeto(calcularComRascunhos(p, { k2: { potencia: '' } })))
    .toEqual(['Potência: em branco. O resultado espera a correção.']);
  expect(doProjeto(calcularComRascunhos(p, { projeto: { tensaoLinha: '' } })))
    .toEqual(['Tensão de linha: em branco. O resultado espera a correção.']);
});
