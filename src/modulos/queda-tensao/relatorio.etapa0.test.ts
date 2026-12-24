import { createHash } from 'node:crypto';
import { gerarWord } from '../../relatorio/modelo';
import { CATALOGO_ETAPA_0, ESTUDOS_ETAPA_0 } from '../../testes/etapa0';
import copia from '../../testes/etapa0.json?raw';
import { abrirDocx } from '../../testes/word';
import { conclusaoSugerida, montarConteudo } from './relatorio';

const guardados = JSON.parse(copia) as Record<string, { conteudo: unknown; rascunho: string }>;

test('há uma cópia para cada estudo', () => {
  expect(Object.keys(guardados)).toEqual(Object.keys(ESTUDOS_ETAPA_0));
});

test.each(Object.entries(ESTUDOS_ETAPA_0))('sem instalação, o relatório é o da etapa 0: %s', (nome, e) => {
  expect(montarConteudo(e, [], CATALOGO_ETAPA_0)).toEqual(guardados[nome].conteudo);
  expect(conclusaoSugerida(e)).toBe(guardados[nome].rascunho);
});

// SHA-256 de word/document.xml, também gerado pelo código da etapa 0 (docx 9.20.0). Se só a biblioteca mudar, gere de
// novo a partir do branch etapa-0; se for o modelo que mudou, o Word dos estudos antigos mudou.
test.each([
  ['um', '31355980f1e4f9a37f9f42365a23b73c1e9d88058757d415cddf183b04762982'],
  ['quatro', '28d5e87aea816404ccbdfff605b83c5c281dd3e3dd045779aa4a3297dcbd8a89'],
])('sem instalação, o Word é o da etapa 0: %s', async (nome, resumo) => {
  const e = ESTUDOS_ETAPA_0[nome];
  const blob = await gerarWord(montarConteudo(e, [], CATALOGO_ETAPA_0), e, { responsavel: '', registro: '', logotipo: null });
  const documento = (await abrirDocx(blob)).texto('word/document.xml');
  expect(createHash('sha256').update(documento).digest('hex')).toBe(resumo);
});
