import { cabo } from '../testes/dados';
import { camposDoCabo, PADROES, trocaDeSistema, type Campos } from './campos';

const TRIFOLIO = '3 condutores em trifólio';
const JUSTAPOSTOS = '2 condutores justapostos';
const catalogo = [cabo({ id: 't', arranjo: TRIFOLIO }), cabo({ id: 'j', arranjo: JUSTAPOSTOS })];
const [trifolio, justapostos] = catalogo;

// Troca o sistema, um depois do outro, e devolve como ficou o cabo.
function trocar(inicial: Campos, ...sistemas: string[]) {
  const final = sistemas.reduce((c, sistema) => ({ ...c, ...trocaDeSistema(c, sistema, catalogo) }), inicial);
  return [final.caboId, final.filtroArranjo];
}
const com = (sistema: string, c = trifolio): Campos => ({
  ...PADROES, sistema, ...camposDoCabo(c), filtroOrigem: c.origem, filtroArranjo: c.arranjo,
});
const semCabo = (sistema: string, filtroArranjo: string): Campos => ({
  ...PADROES, sistema, filtroOrigem: trifolio.origem, filtroArranjo,
});

test('entre trifásico e mono ou bifásico, o arranjo de partida vai para o equivalente', () => {
  for (const outro of ['mono', 'bi']) {
    expect(trocar(com('tri'), outro)).toEqual(['j', JUSTAPOSTOS]);
    expect(trocar(com(outro, justapostos), 'tri')).toEqual(['t', TRIFOLIO]);
    expect(trocar(semCabo('tri', TRIFOLIO), outro)).toEqual(['', JUSTAPOSTOS]);
  }
});

test.each<[string, string, string[]]>([
  ['mono para bifásico', 'mono', ['bi']],
  ['bifásico para mono', 'bi', ['mono']],
  ['CC para trifásico', 'cc', ['tri']],
  ['CC para mono', 'cc', ['mono']],
  ['trifásico, CC, mono', 'tri', ['cc', 'mono']],
  ['mono com trifólio para trifásico', 'mono', ['tri']],
])('o cabo não muda: %s', (_, inicial, sistemas) => {
  expect(trocar(com(inicial), ...sistemas)).toEqual(['t', TRIFOLIO]);
  expect(trocar(semCabo(inicial, TRIFOLIO), ...sistemas)).toEqual(['', TRIFOLIO]);
});

test('só o arranjo de partida do sistema anterior é trocado', () => {
  expect(trocar(com('tri', justapostos), 'mono')).toEqual(['j', JUSTAPOSTOS]);
  expect(trocar(com('tri', justapostos), 'bi')).toEqual(['j', JUSTAPOSTOS]);
});
