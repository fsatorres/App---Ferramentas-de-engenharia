import { CATALOGO_ETAPA_0, ESTUDOS_ETAPA_0 } from '../../testes/etapa0';
import copia from '../../testes/etapa0.json?raw';
import { conclusaoSugerida, montarConteudo } from './relatorio';

const guardados = JSON.parse(copia) as Record<string, { conteudo: unknown; rascunho: string }>;

test('há uma cópia para cada estudo', () => {
  expect(Object.keys(guardados)).toEqual(Object.keys(ESTUDOS_ETAPA_0));
});

test.each(Object.entries(ESTUDOS_ETAPA_0))('sem instalação, o relatório é o da etapa 0: %s', (nome, e) => {
  expect(montarConteudo(e, [], CATALOGO_ETAPA_0)).toEqual(guardados[nome].conteudo);
  expect(conclusaoSugerida(e)).toBe(guardados[nome].rascunho);
});
