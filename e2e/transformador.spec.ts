import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { APARELHO_CELULAR, campo, montarExemploComTrafo, NOTEBOOK, semRolagemHorizontal } from './apoio';
import { hospedar } from './servidor';

test('transformador: o exemplo do projeto pela tela, o recomeço com motivo e a consulta no celular', async ({ page, browser }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await montarExemploComTrafo(page);

  const antes = page.getByRole('region', { name: 'Antes do transformador (380 V)' });
  const depois = page.getByRole('region', { name: 'Depois do transformador (220 V)' });
  await expect(antes.getByText('78,11 A', { exact: true })).toBeVisible();
  await expect(depois.getByText('131,22 A', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: /^Transformador antes do quadro/ }).getByText('2,07%', { exact: true })).toBeVisible();
  await expect(depois.getByText('3,20%', { exact: true })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Situação do projeto' })).toHaveText('ATENDE');
  await semRolagemHorizontal(page);

  await page.getByRole('button', { name: 'Cargas e demanda' }).click();
  await campo(page, 'Queda de tensão depois do transformador').selectOption({ label: 'Recomeçar no secundário' });
  await campo(page, 'Motivo').fill('Tap do transformador ajustado');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await expect(page.getByRole('button', { name: /^└ QD2 · 220\/127 V/ })).toContainText('queda 0,17%');
  await page.getByRole('button', { name: 'Salvar' }).click();

  const contexto = await browser.newContext({ ...APARELHO_CELULAR, storageState: await page.context().storageState({ indexedDB: true }) });
  const celular = await contexto.newPage();
  await celular.goto('/');
  await celular.getByRole('button', { name: 'Quadros', exact: true }).click();
  await celular.getByRole('button', { name: /^└ QD2/ }).click();
  const dados = celular.getByRole('group', { name: 'Transformador antes do quadro: TR1' });
  await expect(dados.getByText('2,07%', { exact: true })).toBeVisible();
  await expect(dados.getByRole('textbox')).toHaveCount(0);
  await semRolagemHorizontal(celular);
  await celular.getByRole('button', { name: 'Cargas e demanda' }).click();
  await expect(celular.getByText('Recomeçar no secundário. Motivo: Tap do transformador ajustado')).toBeVisible();
  await semRolagemHorizontal(celular);
  await contexto.close();
});

test('transformador: os dados dele abrem sem internet', async ({ page }) => {
  const site = await hospedar('dist');
  await page.goto(site.url);
  await expect(page.getByRole('status').filter({ hasText: 'Pronto para usar sem internet.' })).toBeVisible();
  await site.fechar();
  await page.reload();
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await page.getByRole('button', { name: /^Alimentador: cabo/ }).click();
  await page.getByLabel('Transformador antes deste quadro').check();
  await expect(campo(page, 'Perdas em vazio')).toBeVisible();
});

test('transformador antes da carga: o exemplo trifásico pela tela e a consulta no celular', async ({ page, browser }) => {
  // As capturas só saem quando se pede a pasta.
  const captura = async (alvo: Page, nome: string) => {
    if (process.env.E2E_CAPTURAS) await alvo.screenshot({ path: `${process.env.E2E_CAPTURAS}/${nome}.png`, fullPage: true });
  };
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await campo(page, 'Tensões (linha/fase)').selectOption('380/220');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await page.getByRole('button', { name: /^Alimentador: cabo/ }).click();
  await campo(page, 'Comprimento').fill('0,01');
  await campo(page, 'Circuitos agrupados').fill('1');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();

  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, 'Nome, circuito 1').fill('Torno');
  await campo(page, 'Potência, circuito 1').fill('10000');
  await campo(page, 'Fases, circuito 1').selectOption('ABC');
  await campo(page, 'Comprimento, circuito 1').fill('20');
  await campo(page, 'Eletroduto, circuito 1').fill('E1');
  await page.getByRole('button', { name: 'Detalhar circuito 1', exact: true }).click();
  await page.getByLabel('Transformador antes da carga').check();
  await expect(page.getByText(/^O app tirou o neutro do circuito 1: no triângulo-estrela/)).toBeVisible();
  await captura(page, '1-recem-marcado-1366');
  await campo(page, 'Tensão do secundário').selectOption('220/127');
  await campo(page, 'Potência').fill('15');
  await campo(page, 'Impedância').fill('4');
  await campo(page, 'Perdas em vazio').fill('100');
  await campo(page, 'Perdas totais').fill('450');
  const antes = page.getByRole('region', { name: 'Do quadro ao transformador (380 V)' });
  const depois = page.getByRole('region', { name: 'Do transformador à carga (220 V)' });
  await depois.getByLabel('Comprimento', { exact: true }).fill('3');
  await depois.getByLabel('Circuitos agrupados', { exact: true }).fill('1');

  await expect(antes.getByText('17,06 A', { exact: true })).toBeVisible();
  await expect(depois.getByText('28,53 A', { exact: true })).toBeVisible();
  const queda = page.getByRole('region', { name: 'Queda de tensão do circuito' });
  await expect(queda.getByText('2,48%', { exact: true })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Situação do projeto' })).toHaveText('ATENDE');
  const linha = page.locator('tr[data-id]').first();
  await expect(linha).toContainText('via TR1, 15 kVA, 380 V para 220 V');
  await expect(linha).toContainText('17,06 A');
  await expect(linha.getByRole('button', { name: /^ATENDE/ })).toBeVisible();
  const daCarga = await queda.locator('dd').last().innerText();
  await expect(linha.getByRole('cell', { name: daCarga, exact: true }).first()).toBeVisible();
  await semRolagemHorizontal(page);
  if (process.env.E2E_CAPTURAS) {
    await linha.evaluate((x) => x.scrollIntoView({ block: 'center' }));
    await captura(page, '3-tabela-1366');
    await page.setViewportSize({ width: 1366, height: 3200 });
    await page.getByRole('region', { name: /^Detalhe: Circuito 1/ }).screenshot({ path: `${process.env.E2E_CAPTURAS}/2-detalhe-1366.png` });
    await page.setViewportSize(NOTEBOOK);
  }
  // Os avisos das mudanças automáticas saem à vista, mesmo com o controle no pé da janela.
  const total = await queda.locator('dd').nth(3).innerText();
  await expect(linha.getByRole('cell', { name: total, exact: true }).first()).toBeVisible();
  const aviso = page.locator('.aviso-do-circuito');
  const janela = async (nome: string) => {
    if (process.env.E2E_CAPTURAS) await page.screenshot({ path: `${process.env.E2E_CAPTURAS}/${nome}.png` });
  };
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();
  await linha.evaluate((x) => x.scrollIntoView({ block: 'end' }));
  await campo(page, 'Fases, circuito 1').selectOption('AC');
  await expect(aviso).toContainText('a tensão depois dele ficou em 220 V');
  await expect(aviso).toBeInViewport({ ratio: 0.99 });
  await semRolagemHorizontal(page);
  await janela('5-aviso-tabela-1366');
  await aviso.getByRole('button', { name: 'Entendi' }).click();
  await expect(campo(page, 'Fases, circuito 1')).toBeFocused();
  await campo(page, 'Fases, circuito 1').selectOption('ABC');
  // A volta também é uma mudança depois do “Entendi”: dispensada, a contagem recomeça dela.
  await aviso.getByRole('button', { name: 'Entendi' }).click();
  await page.getByRole('button', { name: 'Detalhar circuito 1', exact: true }).click();
  const detalhe = page.getByRole('region', { name: /^Detalhe: Circuito 1/ });
  await detalhe.getByLabel('Fases', { exact: true }).focus();
  await detalhe.getByLabel('Fases', { exact: true }).selectOption('AC');
  await expect(detalhe.locator('.aviso-do-circuito')).toBeInViewport({ ratio: 0.99 });
  await janela('6-aviso-fases-1366');
  await detalhe.getByLabel('Ligação', { exact: true }).focus();
  await detalhe.getByLabel('Ligação', { exact: true }).selectOption('estrela-estrela');
  // A tensão voltou à de antes da primeira troca: resta o que ainda difere dela.
  await expect(detalhe.locator('.aviso-do-circuito')).toContainText('a carga ficou sem neutro');
  await expect(detalhe.locator('.aviso-do-circuito')).toBeInViewport({ ratio: 0.99 });
  await janela('7-aviso-ligacao-1366');
  await detalhe.locator('.aviso-do-circuito').getByRole('button', { name: 'Entendi' }).click();
  await expect(detalhe.getByLabel('Ligação', { exact: true })).toBeFocused();
  await detalhe.getByLabel('Ligação', { exact: true }).selectOption('triangulo-estrela');
  // Pelo teclado, no detalhe e na tabela: cada seta é uma troca de fases, e o aviso continua a comparar com o começo.
  await detalhe.getByLabel('Fases', { exact: true }).selectOption('ABC');
  while (await aviso.count()) await aviso.first().getByRole('button', { name: 'Entendi' }).click();
  for (const fasesDe of [detalhe.getByLabel('Fases', { exact: true }), campo(page, 'Fases, circuito 1')]) {
    await fasesDe.focus();
    for (const esperada of ['AC', 'BC']) {
      await page.keyboard.press('ArrowUp');
      await expect(fasesDe).toHaveValue(esperada);
      await expect(aviso.first()).toContainText('passou a monofásico; a tensão depois dele ficou em 220 V');
    }
    for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown');
    await expect(fasesDe).toHaveValue('ABC');
    await expect(aviso).toHaveCount(0);
  }
  // Ir a Cabos e voltar não perde o aviso.
  await campo(page, 'Fases, circuito 1').selectOption('AC');
  await page.getByRole('button', { name: 'Cabos', exact: true }).click();
  await page.getByRole('button', { name: 'Projeto', exact: true }).click();
  await expect(aviso).toContainText('passou a monofásico');
  await campo(page, 'Fases, circuito 1').selectOption('ABC');
  await expect(aviso).toHaveCount(0);
  await page.getByRole('button', { name: 'Salvar' }).click();

  // Um segundo circuito, monofásico em 24 V, e os dois no unifilar e no Word.
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, 'Nome, circuito 2').fill('Comando');
  await campo(page, 'Potência, circuito 2').fill('500');
  await campo(page, 'Fases, circuito 2').selectOption('A');
  await campo(page, 'Comprimento, circuito 2').fill('10');
  await campo(page, 'Eletroduto, circuito 2').fill('E2');
  await page.getByRole('button', { name: 'Detalhar circuito 2', exact: true }).click();
  const segundo = page.getByRole('region', { name: /^Detalhe: Circuito 2/ });
  await segundo.getByLabel('Transformador antes da carga').check();
  await segundo.getByLabel('Ligação', { exact: true }).selectOption('monofasico');
  await segundo.getByLabel('Tensão depois do transformador', { exact: true }).fill('24');
  await segundo.getByLabel('Potência', { exact: true }).fill('1');
  await segundo.getByLabel('Impedância', { exact: true }).fill('4');
  await segundo.getByLabel('Perdas em vazio', { exact: true }).fill('10');
  await segundo.getByLabel('Perdas totais', { exact: true }).fill('35');
  await segundo.getByRole('region', { name: 'Do transformador à carga (24 V)' }).getByLabel('Comprimento', { exact: true }).fill('2');
  await segundo.getByRole('region', { name: 'Do transformador à carga (24 V)' }).getByLabel('Circuitos agrupados', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();

  await page.getByRole('button', { name: 'Unifilar' }).click();
  const folha = page.getByRole('img', { name: /^Unifilar do quadro QDG/ }).first();
  await expect(folha).toContainText('TR1 · Isolador · 15 kVA · Z 4%');
  await expect(folha).toContainText('380 V para 220/127 V · Triângulo-estrela');
  await expect(folha).toContainText('220 V para 24 V · Monofásico');
  await semRolagemHorizontal(page);
  if (process.env.E2E_CAPTURAS) {
    await folha.screenshot({ path: `${process.env.E2E_CAPTURAS}/8-unifilar-tela.png` });
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: `${process.env.E2E_CAPTURAS}/9-unifilar-impresso.pdf`, preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
  }

  await page.getByRole('button', { name: 'Relatório', exact: true }).click();
  await page.getByRole('button', { name: 'Gerar Word' }).click();
  await page.getByLabel('Descrição da revisão').fill('Emissão de exemplo');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Gerar', exact: true }).click()]);
  if (process.env.E2E_CAPTURAS) await download.saveAs(`${process.env.E2E_CAPTURAS}/exemplo.docx`);
  const arquivos = unzipSync(readFileSync(await download.path()));
  const texto = strFromU8(arquivos['word/document.xml']).replace(/<[^>]+>/g, '');
  expect(texto).toContain('antes do transformador TR1 (380 V)');
  expect(texto).toContain('depois do transformador TR2 (24 V)');
  expect(texto).toContain('Total do circuito');
  expect(Object.keys(arquivos).filter((n) => n.startsWith('word/media/'))).toHaveLength(1);

  const contexto = await browser.newContext({ ...APARELHO_CELULAR, viewport: { width: 390, height: 844 }, storageState: await page.context().storageState({ indexedDB: true }) });
  const celular = await contexto.newPage();
  await celular.goto('/');
  await celular.getByRole('button', { name: 'Quadros', exact: true }).click();
  const cartao = celular.locator('li[data-alvo]').first();
  await expect(cartao.getByText('Do quadro ao transformador (380 V)')).toBeVisible();
  await expect(cartao.getByText('Do transformador à carga (220 V)')).toBeVisible();
  await expect(cartao.getByText(/corrente 28,53 A/)).toBeVisible();
  await expect(cartao.getByRole('textbox')).toHaveCount(0);
  await semRolagemHorizontal(celular);
  await captura(celular, '4-cartao-390');
  await contexto.close();
});
