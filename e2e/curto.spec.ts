import { expect, test, type Page } from '@playwright/test';
import { APARELHO_CELULAR, campo, NOTEBOOK, semRolagemHorizontal } from './apoio';

const PASTA = process.env.CAPTURAS;
const capturar = async (page: Page, nome: string) => {
  await semRolagemHorizontal(page);
  if (PASTA) await page.screenshot({ path: `${PASTA}/${nome}.png` });
};
const exato = { exact: true };
const cartao = (page: Page, nome: RegExp) => page.getByRole('article', { name: nome });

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
  await expect(tabela.getByRole('row', { name: /^Origem/ })).toContainText('6,84 kA');
  await expect(tabela.getByRole('row', { name: /^QDG/ })).toContainText('6,42 kA');
  const c = cartao(page, /^Circuito 1/);
  await expect(c).toContainText('325 A');
  await expect(c).toContainText('NÃO ATENDE'); // o Easy9 de 6 kA não interrompe 6,42 kA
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
  await cartao(page, /^Circuito 1/).getByRole('button', { name: /^Circuito 1/ }).click();
  const primeiro = page.getByRole('region', { name: 'Curto-circuito', exact: true });
  await primeiro.getByText('Memória do curto-circuito').click();
  await expect(primeiro).toContainText('51,7');
  await primeiro.getByText('Memória do curto-circuito').evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-7-memoria');
  await page.getByRole('button', { name: 'Curto-circuito', exact: true }).click();

  // Com o NSXm na frente, a interrupção passa e o cabo pede o I²t ou a conferência.
  await page.getByRole('button', { name: 'Subir ComPacT NSXm E' }).click();
  const c = cartao(page, /^Circuito 1/);
  await expect(c).toContainText('I²t do disjuntor');
  await c.getByRole('button', { name: /^Ajustar o disjuntor|^Resolver/ }).click();
  await c.evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-4-linha-aberta');

  await page.getByRole('button', { name: 'Editar ComPacT NSXm E' }).click();
  await page.getByRole('button', { name: 'Editar ComPacT NSXm E' }).or(page.getByRole('button', { name: 'Fechar ComPacT NSXm E' }))
    .evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-5-editor');
  await page.getByRole('button', { name: 'Fechar ComPacT NSXm E' }).click();

  await c.getByRole('button', { name: /^Circuito 1/ }).click();
  const detalhe = page.getByRole('region', { name: 'Curto-circuito', exact: true });
  await detalhe.evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-6-detalhe');
  await page.getByRole('button', { name: 'Verificações', exact: true }).click();
  await capturar(page, '1366-8-verificacoes');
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
  const c = cartao(page, /^Circuito 1/);
  await c.getByRole('button', { name: /^Ajustar o disjuntor|^Resolver/ }).click();
  await c.evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-4-linha-aberta');
  await page.getByRole('button', { name: 'Editar ComPacT NSXm E' }).click();
  await page.getByRole('button', { name: 'Fechar ComPacT NSXm E' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-5-editor');

  // O mesmo estudo num aparelho: os dados passam pelo armazenamento.
  await page.waitForTimeout(1500);
  const contexto = await browser.newContext({ ...APARELHO_CELULAR, viewport: { width: 390, height: 844 }, storageState: await page.context().storageState({ indexedDB: true }) });
  const celular = await contexto.newPage();
  await celular.goto('/');
  await celular.getByRole('button', { name: 'Estudos', exact: true }).click();
  await celular.getByRole('button', { name: /Edificação de teste/ }).first().click();
  await celular.getByRole('button', { name: 'Curto-circuito', exact: true }).click();
  await expect(celular.getByRole('checkbox')).toHaveCount(0);
  await expect(cartao(celular, /^Circuito 1/)).toContainText('Ik mínima no fim');
  await capturar(celular, '390-6-consulta');
  await celular.getByRole('button', { name: 'Quadros', exact: true }).click();
  await celular.getByRole('region', { name: 'Curto-circuito no quadro' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(celular, '390-7-consulta-quadro');
  await contexto.close();
});
