import { graficoSvg } from './graficoRelatorio';

const serie = (nome: string, quedaPct: number) => ({
  nome, pontos: [{ comprimento: 0, quedaPct: 0 }, { comprimento: 100, quedaPct }],
});

const textos = (svg: string) => [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('text')]
  .map((t) => t.textContent);

test('o gráfico do relatório traz cores próprias, legenda com todos os cenários e viewBox que os comporta', () => {
  const longo = 'Alimentador principal do quadro de distribuição da casa de bombas número dois';
  const svg = graficoSvg({ series: [serie(longo, 2), serie('B <&>', 5)], limitePct: 4 });
  expect(svg).toContain('<style');
  expect(svg).not.toContain('var(');
  expect(textos(svg).join(' ')).toContain('número dois');
  expect(textos(svg)).toEqual(expect.arrayContaining(['B <&>', 'Limite 4%', 'Distância (m)']));
  expect(Number(/viewBox="0 0 400 (\d+)"/.exec(svg)![1])).toBeGreaterThan(250 + 3 * 15);
});

test('limites diferentes ganham um rótulo por lado, com todos os valores', () => {
  const svg = graficoSvg({ series: [serie('A', 2), serie('B', -1)], limitePct: 5, outrosLimites: [4, 5] });
  expect(textos(svg).filter((t) => t!.startsWith('Limite'))).toEqual(['Limites 4% e 5%', 'Limites -4% e -5%']);
  expect(svg.match(/<g class="limite"/g)).toHaveLength(4);
});

test('caractere de controle no nome do cenário não impede o desenho', () => {
  const svg = graficoSvg({ series: [serie('A\u0001B\u0000 \ud800C', 2)], limitePct: 4 });
  expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
  expect(textos(svg)).toContain('AB C');
});

const legenda = (svg: string) => [...new DOMParser().parseFromString(svg, 'image/svg+xml')
  .querySelectorAll('svg > g > text')].filter((t) => t.getAttribute('x') === '112').map((t) => t.textContent!);

test('legenda com maiúsculas largas, até sem espaços, quebra sem passar da borda', () => {
  const sem = 'W'.repeat(70);
  const com = 'ALIMENTADOR GERAL DO QUADRO DE DISTRIBUIÇÃO DA CASA DE MÁQUINAS NÚMERO DOIS';
  const linhas = legenda(graficoSvg({ series: [serie(sem, 2), serie(com, 3)], limitePct: 4 }));
  // 284 unidades livres a 11 px: cabem no máximo 27 letras "W" e cerca de 40 maiúsculas comuns.
  expect(Math.max(...linhas.filter((l) => l.startsWith('W')).map((l) => l.length))).toBeLessThanOrEqual(27);
  expect(Math.max(...linhas.map((l) => l.length))).toBeLessThanOrEqual(40);
  expect(linhas.join('').replace(/ /g, '')).toBe((sem + com).replace(/ /g, ''));
});

test('o rótulo do limite mostra os mesmos algarismos das tabelas', () => {
  const svg = graficoSvg({ series: [serie('A', 2)], limitePct: 4.125 });
  expect(textos(svg)).toContain('Limite 4,125%');
});

test('o rótulo do limite tem contorno branco, para a grade não o riscar', () => {
  expect(graficoSvg({ series: [serie('A', 2)], limitePct: 4 })).toContain('paint-order: stroke');
});
