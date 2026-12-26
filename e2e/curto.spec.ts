import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { APARELHO_CELULAR, campo, NOTEBOOK, semRolagemHorizontal } from './apoio';

const PASTA = process.env.CAPTURAS;
const capturar = async (page: Page, nome: string) => {
  await semRolagemHorizontal(page);
  if (PASTA) await page.screenshot({ path: `${PASTA}/${nome}.png` });
};
const exato = { exact: true };
// A linha do resultado, pelo botão que a abre, e o que se abre embaixo dela.
const linha = (page: Page, nome: RegExp) => page.getByRole('row').filter({ has: page.getByRole('button', { name: nome }) });
const aberta = (page: Page, nome: RegExp) => page.getByRole('group', { name: new RegExp(`^Detalhe de ${nome.source.replace('^', '')}`) });
const noAlto = (x: ReturnType<typeof linha>) => x.evaluate((e) => e.scrollIntoView({ block: 'start' }));

// O exemplo do projeto da entrega 5, montado pela tela: transformador de 150 kVA, 15 m de 70 mm² até o QDG e um circuito
// fase-neutro de 25 m em 2,5 mm² com C16. Dados fictícios.
async function montar(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await campo(page, 'Tensões (linha/fase)').selectOption('380/220');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await page.getByRole('button', { name: /^Alimentador/ }).click();
  await campo(page, 'Comprimento').fill('15');
  await campo(page, 'Circuitos agrupados').fill('1');
  await campo(page, 'Seção').selectOption('70');
  await campo(page, 'Disjuntor').selectOption('125');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, 'Nome, circuito 1').fill('Tomadas');
  await campo(page, 'Potência, circuito 1').fill('1000');
  await campo(page, 'Comprimento, circuito 1').fill('25');
  await campo(page, 'Seção, circuito 1').selectOption('2.5');
  await campo(page, 'Disjuntor, circuito 1').selectOption('16');
  await page.getByRole('button', { name: /detalhar circuito/ }).click();
  await campo(page, 'Arranjo').selectOption('3 condutores em trifólio');
  await campo(page, 'Circuitos agrupados').fill('1');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();

  await page.getByRole('button', { name: 'Curto-circuito', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Verificar curto-circuito' }).check();
  await page.getByLabel('Potência', exato).fill('150');
  await campo(page, 'Impedância').fill('3,5');
  await campo(page, 'Perdas em vazio').fill('0');
  await campo(page, 'Perdas totais').fill('1850');
  for (const nome of ['Easy9 6 kA', 'ComPacT NSXm E']) {
    await campo(page, 'Linha pronta').selectOption(nome);
    await page.getByRole('button', { name: 'Acrescentar a linha pronta' }).click();
  }
}

async function conferir(page: Page) {
  const tabela = page.getByRole('table', { name: 'Curto-circuito nos quadros' });
  await expect(tabela.getByRole('row', { name: /^Origem/ })).toContainText('6,99 kA');
  await expect(tabela.getByRole('row', { name: /^QDG/ })).toContainText('6,55 kA');
  const c = linha(page, /^Circuito 1/);
  await expect(c).toContainText('325 A');
  await expect(c).toContainText('NÃO ATENDE'); // o Easy9 de 6 kA não interrompe 6,55 kA
  await expect(page.getByRole('checkbox', { name: 'Só o que não atende ou está pendente' })).toBeChecked();
}

// O I²t digitado numa faixa que cobre vários In: os campos continuam à vista, e a faixa se divide por In.
async function editorDoIt(page: Page, largura: string) {
  const botao = (nome: string) => page.getByRole('button', { name: nome, exact: true });
  await botao('Editar Easy9 6 kA').click();
  await page.getByRole('checkbox', { name: 'Tem I²t, faixa 1' }).check();
  await botao('Acrescentar ponto, faixa 1').click();
  await expect(campo(page, 'Ik (kA), faixa 1, ponto 1')).toBeVisible();
  await expect(campo(page, 'I²t (A²s), faixa 1, ponto 1')).toBeVisible();
  await campo(page, 'Ik (kA), faixa 1, ponto 1').fill('3x');
  await page.getByRole('checkbox', { name: 'Tem I²t, faixa 1' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, `${largura}-10-i2t`);
  await botao('Dividir por In, faixa 1').click();
  await capturar(page, `${largura}-11-confirmacao`);
  await page.getByRole('dialog').getByRole('button', { name: 'Dividir', exact: true }).click();
  await expect(campo(page, 'In até (A), faixa 8')).toHaveValue('63');
  await page.getByRole('checkbox', { name: 'Tem I²t, faixa 1' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, `${largura}-12-dividida`);
  await botao('Fechar Easy9 6 kA').click();
  await page.getByRole('table', { name: 'Linhas de disjuntores' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, `${largura}-13-tabela`);
}

test('curto-circuito no notebook: o exemplo do projeto, a conferência e o detalhe', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await montar(page);
  await conferir(page);
  await page.getByRole('checkbox', { name: 'Verificar curto-circuito' }).scrollIntoViewIfNeeded();
  await capturar(page, '1366-1-fonte');
  await page.getByRole('group', { name: 'Disjuntores do projeto' }).scrollIntoViewIfNeeded();
  await capturar(page, '1366-2-disjuntores');
  await page.getByRole('table', { name: 'Curto-circuito nos quadros' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-3-resultado');

  // Com a curva C do Easy9, o circuito vale até 51,7 m.
  await linha(page, /^Circuito 1/).getByRole('button').click();
  await page.getByRole('button', { name: /^Abrir Circuito 1.* em Quadros$/ }).click();
  const primeiro = page.getByRole('region', { name: 'Curto-circuito', exact: true });
  await primeiro.getByText('Memória do curto-circuito').click();
  await expect(primeiro).toContainText('51,7');
  await primeiro.getByText('Memória do curto-circuito').evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-7-memoria');
  await page.getByRole('button', { name: 'Curto-circuito', exact: true }).click();

  // Com o NSXm na frente, a interrupção passa e o cabo pede o I²t ou a conferência.
  await page.getByRole('button', { name: 'Subir ComPacT NSXm E' }).click();
  const c = linha(page, /^Circuito 1/);
  await c.getByRole('button').click();
  await expect(aberta(page, /^Circuito 1/)).toContainText('I²t do disjuntor de 110.000 A²s (ComPacT NSXm E)');
  await noAlto(c);
  await capturar(page, '1366-4-linha-aberta');

  await page.getByRole('button', { name: 'Editar ComPacT NSXm E' }).click();
  await page.getByRole('group', { name: 'Disjuntores do projeto' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-5-editor');
  await page.getByRole('button', { name: 'Fechar ComPacT NSXm E' }).click();
  await editorDoIt(page, '1366');

  await page.getByRole('button', { name: /^Abrir Circuito 1.* em Quadros$/ }).click();
  const detalhe = page.getByRole('region', { name: 'Curto-circuito', exact: true });
  await detalhe.evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-6-detalhe');
  await page.getByRole('button', { name: 'Verificações', exact: true }).click();
  await capturar(page, '1366-8-verificacoes');
});

// O estudo do exemplo, enviado, com mais dois quadros iguais ao QDG e 30 circuitos de comprimentos variados nos três.
async function comTrintaCircuitos(page: Page): Promise<Buffer> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Enviar' }).click()]);
  const arquivo = JSON.parse(readFileSync(await download.path(), 'utf8'));
  const { projeto } = (arquivo.estudo ?? arquivo.estudos[0]);
  const [qdg] = projeto.quadros;
  const [modelo] = projeto.circuitos;
  projeto.quadros.push(...['QD1', 'QD2'].map((nome) => ({ ...structuredClone(qdg), id: nome, nome, paiId: qdg.id })));
  projeto.circuitos = Array.from({ length: 30 }, (_, i) => ({
    ...structuredClone(modelo), id: `c${i}`, numero: String(i + 1), nome: `Tomadas ${i + 1}`, quadroId: projeto.quadros[i % 3].id,
    cargas: modelo.cargas.map((x: object, k: number) => ({ ...x, id: `k${i}-${k}` })),
    trecho: { ...modelo.trecho, comprimento: 10 + (i % 6) * 9 },
  }));
  return Buffer.from(JSON.stringify(arquivo));
}

test('30 circuitos em 3 quadros: a tabela do resultado', async ({ page, browser }) => {
  test.slow();
  await page.setViewportSize(NOTEBOOK);
  await montar(page);
  const buffer = await comTrintaCircuitos(page);
  for (const [nome, viewport] of [['1366-9-trinta', NOTEBOOK], ['390-8-trinta', { width: 390, height: 844 }]] as const) {
    const contexto = await browser.newContext({ viewport: NOTEBOOK });
    const outra = await contexto.newPage();
    await outra.goto('/');
    await outra.getByLabel('Importar arquivo').setInputFiles({ name: 'trinta.fengs.json', mimeType: 'application/json', buffer });
    await outra.getByRole('button', { name: 'Curto-circuito', exact: true }).click();
    await outra.setViewportSize(viewport);
    await expect(outra.getByRole('table', { name: /^Curto-circuito do quadro/ })).toHaveCount(3);
    const tabela = outra.getByRole('table', { name: 'Curto-circuito do quadro QDG' });
    await tabela.evaluate((x) => x.scrollIntoView({ block: 'start' }));
    await capturar(outra, nome);
    await contexto.close();
  }
});

test('a 390 px, janela estreita que edita e, depois, a consulta do celular', async ({ page, browser }) => {
  await page.setViewportSize(NOTEBOOK);
  await montar(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await conferir(page);
  await page.getByRole('checkbox', { name: 'Verificar curto-circuito' }).scrollIntoViewIfNeeded();
  await capturar(page, '390-1-fonte');
  await page.getByRole('group', { name: 'Disjuntores do projeto' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-2-disjuntores');
  await page.getByRole('table', { name: 'Curto-circuito nos quadros' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-3-resultado');
  const c = linha(page, /^Circuito 1/);
  await c.getByRole('button').click();
  await noAlto(c);
  await capturar(page, '390-4-linha-aberta');
  await page.getByRole('button', { name: 'Editar ComPacT NSXm E' }).click();
  await page.getByRole('button', { name: 'Fechar ComPacT NSXm E' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-5-editor');
  await page.getByRole('button', { name: 'Fechar ComPacT NSXm E' }).click();
  await editorDoIt(page, '390');

  // O mesmo estudo num aparelho: os dados passam pelo armazenamento.
  await page.waitForTimeout(1500);
  const contexto = await browser.newContext({ ...APARELHO_CELULAR, viewport: { width: 390, height: 844 }, storageState: await page.context().storageState({ indexedDB: true }) });
  const celular = await contexto.newPage();
  await celular.goto('/');
  await celular.getByRole('button', { name: 'Estudos', exact: true }).click();
  await celular.getByRole('button', { name: /Edificação de teste/ }).first().click();
  await celular.getByRole('button', { name: 'Curto-circuito', exact: true }).click();
  await expect(celular.getByRole('checkbox')).toHaveCount(1); // só o filtro
  await linha(celular, /^Circuito 1/).getByRole('button').click();
  await expect(aberta(celular, /^Circuito 1/)).toContainText('Ik mínima no fim');
  await noAlto(linha(celular, /^Circuito 1/));
  await capturar(celular, '390-6-consulta');
  await celular.getByRole('button', { name: 'Quadros', exact: true }).click();
  await celular.getByRole('region', { name: 'Curto-circuito no quadro' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(celular, '390-7-consulta-quadro');
  await contexto.close();
});
