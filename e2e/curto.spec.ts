import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { APARELHO_CELULAR, campo, NOTEBOOK, semRolagemHorizontal } from './apoio';

const PASTA = process.env.CAPTURAS;
const capturar = async (page: Page, nome: string) => {
  await semRolagemHorizontal(page);
  if (PASTA) await page.screenshot({ path: `${PASTA}/${nome}.png` });
};
const TOMADAS = 'Circuito 1 “Tomadas”';
const PRINCIPAL = 'Disjuntor principal (alimentador de QDG)';
const item = (page: Page, nome: string) => page.getByRole('group', { name: nome, exact: true });
const quadro = (page: Page, nome: string) => page.getByRole('region', { name: `Quadro ${nome}`, exact: true });
const kaDe = (page: Page, nome: string) => item(page, nome).getByRole('combobox', { name: `kA do disjuntor, ${nome}` });
const noAlto = (seletor: ReturnType<typeof item>) => seletor.evaluate((e) => e.scrollIntoView({ block: 'start' }));
const aba = (page: Page, nome: string) => page.getByRole('button', { name: nome, exact: true }).click();

// Transformador de 150 kVA, 15 m de 70 mm² até o QDG, um circuito fase-neutro de 25 m em 2,5 mm² e um QD1 abaixo. Dados fictícios.
async function montar(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await campo(page, 'Tensões (linha/fase)').selectOption('380/220');
  await aba(page, 'Quadros');
  await page.getByRole('button', { name: /^Alimentador/ }).click();
  await campo(page, 'Comprimento').fill('15');
  await campo(page, 'Circuitos agrupados').fill('1');
  await campo(page, 'Seção').selectOption('70');
  await campo(page, 'Disjuntor').selectOption({ label: 'C125' });
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, 'Nome, circuito 1').fill('Tomadas');
  await campo(page, 'Potência, circuito 1').fill('1000');
  await campo(page, 'Comprimento, circuito 1').fill('25');
  await campo(page, 'Seção, circuito 1').selectOption('2.5');
  await campo(page, 'Disjuntor, circuito 1').selectOption({ label: 'C16' });
  await page.getByRole('button', { name: /detalhar circuito/ }).click();
  await campo(page, 'Arranjo').selectOption('3 condutores em trifólio');
  await campo(page, 'Circuitos agrupados').fill('1');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();

  await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).click();
  await campo(page, 'Nome do quadro').fill('QD1');
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, 'Nome, circuito 1').fill('Iluminação');
  await campo(page, 'Potência, circuito 1').fill('800');
  await campo(page, 'Comprimento, circuito 1').fill('20');
  await page.getByRole('button', { name: /^Alimentador: cabo/ }).click();
  await campo(page, 'Comprimento').fill('30');
  await campo(page, 'Circuitos agrupados').fill('1');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();
}

async function ligar(page: Page) {
  await aba(page, 'Curto-circuito');
  await page.getByRole('checkbox', { name: 'Verificar curto-circuito' }).check();
  await campo(page, 'Potência').selectOption('150');
  await page.getByText('Ajustar dados do transformador').click();
  await campo(page, 'Impedância').fill('3,5');
  await campo(page, 'Perdas em vazio').fill('0');
  await campo(page, 'Perdas totais').fill('1850');
  await page.getByText('Ajustar dados do transformador').click();
}

test('curto-circuito no notebook: a corrente, o kA até atender, outro circuito e o disjuntor na tabela', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await montar(page);
  await ligar(page);
  await expect(quadro(page, 'QDG').getByRole('heading')).toContainText('6,55 kA');
  await expect(quadro(page, 'QDG').getByRole('heading')).toContainText('Disjuntores neste quadro: 10 kA ou mais');
  await expect(item(page, TOMADAS)).toHaveCount(0);
  await capturar(page, '1366-1-fonte');

  // Cada disjuntor analisado, até atender.
  await kaDe(page, PRINCIPAL).selectOption('6');
  await expect(item(page, PRINCIPAL)).toContainText('NÃO ATENDE');
  await noAlto(quadro(page, 'QDG'));
  await capturar(page, '1366-2-nao-atende');
  for (const nome of [PRINCIPAL, 'Alimentador de QD1', 'QD1, disjuntor geral']) {
    await kaDe(page, nome).selectOption('10');
    await expect(item(page, nome).getByText('ATENDE', { exact: true })).toBeVisible();
  }
  await expect(item(page, PRINCIPAL)).toContainText('I²t máximo de');

  await page.getByRole('combobox', { name: 'Analisar outro circuito' }).selectOption({ label: `QDG, ${TOMADAS}` });
  await page.getByRole('button', { name: 'Analisar', exact: true }).scrollIntoViewIfNeeded();
  await capturar(page, '1366-10-analisar');
  await page.getByRole('button', { name: 'Analisar', exact: true }).click();
  await kaDe(page, TOMADAS).selectOption('10');
  await expect(item(page, TOMADAS)).toContainText('Disjuntor 1P 16 A, curva C, mínimo 10 kA em 220/380 V');
  await noAlto(quadro(page, 'QDG'));
  await capturar(page, '1366-3-atende');

  await page.getByText('Verificar o disparo no fim da linha').click();
  await page.getByRole('checkbox', { name: 'Verificar o disparo' }).check();
  await expect(item(page, `Disparo de ${TOMADAS}`)).toContainText('Ik mínima no fim');
  await page.getByText('Verificar o disparo no fim da linha').evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-4-disparo');

  await page.getByText('Catálogos de disjuntores').click();
  await campo(page, 'Linha pronta').selectOption('ComPacT NSXm E');
  await page.getByRole('button', { name: 'Acrescentar a linha pronta' }).click();
  await page.getByRole('button', { name: 'Editar ComPacT NSXm E' }).click();
  await page.getByText('Catálogos de disjuntores').evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-5-catalogos');

  await aba(page, 'Quadros');
  await page.getByRole('combobox', { name: 'Quadro', exact: true }).selectOption({ label: 'QDG' }).catch(() => {});
  const lista = campo(page, 'Disjuntor, circuito 1');
  await lista.selectOption({ label: 'B10' });
  await expect(lista).toHaveValue('B:10');
  await page.getByRole('region', { name: 'Circuitos do quadro' }).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await lista.focus();
  await capturar(page, '1366-6-tabela');
  // A lista aberta não sai na captura: mostra-se como caixa de várias linhas.
  await lista.evaluate((e: HTMLSelectElement) => { e.size = 18; });
  await capturar(page, '1366-7-lista');
  await lista.evaluate((e: HTMLSelectElement) => { e.size = 0; });
  await lista.selectOption({ label: 'Automático, curva C' });
  await expect(lista.locator('option:checked')).toHaveText(/^Automático \(C\d+\)$/);
  await capturar(page, '1366-8-automatico');
});

// O estudo do exemplo, enviado, com mais um quadro igual ao QDG e 30 circuitos marcados de comprimentos variados.
async function comTrintaCircuitos(page: Page): Promise<Buffer> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Enviar' }).click()]);
  const arquivo = JSON.parse(readFileSync(await download.path(), 'utf8'));
  const { projeto } = (arquivo.estudo ?? arquivo.estudos[0]);
  const [qdg] = projeto.quadros;
  const [modelo] = projeto.circuitos;
  projeto.quadros.push({ ...structuredClone(qdg), id: 'QD2', nome: 'QD2', paiId: qdg.id });
  projeto.circuitos = Array.from({ length: 30 }, (_, i) => ({
    ...structuredClone(modelo), id: `c${i}`, numero: String(i + 1), nome: `Tomadas ${i + 1}`, quadroId: projeto.quadros[i % 3].id,
    cargas: modelo.cargas.map((x: object, k: number) => ({ ...x, id: `k${i}-${k}` })),
    trecho: { ...modelo.trecho, comprimento: 10 + (i % 6) * 9 },
  }));
  projeto.curto.particulares = Object.fromEntries(projeto.circuitos.map((c: { id: string }) => [c.id, { analisar: true }]));
  return Buffer.from(JSON.stringify(arquivo));
}

test('30 circuitos marcados em 3 quadros, no notebook e a 390 px', async ({ page, browser }) => {
  test.slow();
  await page.setViewportSize(NOTEBOOK);
  await montar(page);
  await ligar(page);
  const buffer = await comTrintaCircuitos(page);
  for (const [nome, viewport] of [['1366-9-trinta', NOTEBOOK], ['390-4-trinta', { width: 390, height: 844 }]] as const) {
    const contexto = await browser.newContext({ viewport: NOTEBOOK });
    const outra = await contexto.newPage();
    await outra.goto('/');
    await outra.getByLabel('Importar arquivo').setInputFiles({ name: 'trinta.fengs.json', mimeType: 'application/json', buffer });
    await aba(outra, 'Curto-circuito');
    await outra.setViewportSize(viewport);
    await expect(outra.getByRole('region', { name: /^Quadro / })).toHaveCount(3);
    await noAlto(quadro(outra, 'QDG'));
    await capturar(outra, nome);
    await contexto.close();
  }
});

test('a 390 px, janela estreita que edita e, depois, a consulta do celular', async ({ page, browser }) => {
  await page.setViewportSize(NOTEBOOK);
  await montar(page);
  await ligar(page);
  await page.getByRole('combobox', { name: 'Analisar outro circuito' }).selectOption({ label: `QDG, ${TOMADAS}` });
  await page.getByRole('button', { name: 'Analisar', exact: true }).click();
  await kaDe(page, PRINCIPAL).selectOption('10');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('heading', { name: 'Corrente em cada ponto' }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-1-edicao');

  // O mesmo estudo num aparelho: os dados passam pelo armazenamento.
  await page.waitForTimeout(1500);
  const contexto = await browser.newContext({ ...APARELHO_CELULAR, viewport: { width: 390, height: 844 }, storageState: await page.context().storageState({ indexedDB: true }) });
  const celular = await contexto.newPage();
  await celular.goto('/');
  await celular.getByRole('button', { name: 'Estudos', exact: true }).click();
  await celular.getByRole('button', { name: /Edificação de teste/ }).first().click();
  await aba(celular, 'Curto-circuito');
  await expect(celular.getByRole('checkbox')).toHaveCount(0);
  await expect(celular.getByRole('combobox', { name: /^kA do disjuntor/ })).toHaveCount(0);
  await expect(item(celular, TOMADAS)).toContainText('Disjuntor 1P 16 A, curva C');
  await noAlto(quadro(celular, 'QDG'));
  await capturar(celular, '390-2-consulta');
  await aba(celular, 'Quadros');
  await celular.getByRole('region', { name: 'Curto-circuito no quadro' }).evaluate((x) => x.scrollIntoView({ block: 'start' }));
  await capturar(celular, '390-3-consulta-quadro');
  await contexto.close();
});

// Ligar basta: a corrente sem digitar nada, outro kVA, a impedância digitada e de volta à tabela, e a rede da rua.
test('a fonte preenchida sozinha, no notebook e a 390 px', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await montar(page);
  await aba(page, 'Curto-circuito');
  await page.getByRole('checkbox', { name: 'Verificar curto-circuito' }).check();
  const titulo = quadro(page, 'QDG').getByRole('heading').locator('strong');
  const resumo = page.locator('.resumo-da-fonte');
  // O projeto novo é atendido no ponto de entrega: já vem a rede da rua.
  await expect(campo(page, 'Quem alimenta a instalação')).toHaveValue('rua');
  await expect(titulo).toHaveText(/^\d+,\d+ kA$/);
  await capturar(page, '1366-f0-origem-na-rua');
  await aba(page, 'Cargas e demanda');
  await campo(page, 'Origem da instalação').selectOption('trafo-ou-gerador');
  await aba(page, 'Curto-circuito');
  await expect(campo(page, 'Quem alimenta a instalação')).toHaveValue('proprio');
  await expect(resumo).toContainText('pelo disjuntor principal de 125 A');
  await expect(page.getByText('Se o transformador real for maior, o curto é maior.')).toBeVisible();
  const automatica = await titulo.textContent();
  await expect(resumo).toContainText('estimado pelo disjuntor');
  await capturar(page, '1366-f1-automatica');

  await campo(page, 'Potência').selectOption('300');
  await expect(titulo).not.toHaveText(automatica!);
  await expect(resumo).toContainText('a confirmar com a placa');
  await capturar(page, '1366-f2-outro-kva');
  await campo(page, 'Potência').selectOption('automatica');

  await page.getByText('Ajustar dados do transformador').click();
  await campo(page, 'Impedância').fill('6');
  await expect(resumo).toContainText('6% (digitado)');
  await expect(titulo).not.toHaveText(automatica!);
  await capturar(page, '1366-f3-digitado');
  await page.getByRole('button', { name: 'Voltar aos valores de tabela' }).click();
  await expect(titulo).toHaveText(automatica!);
  await capturar(page, '1366-f4-tabela');
  await page.getByText('Ajustar dados do transformador').click();

  await page.getByText('Verificar o disparo no fim da linha').click();
  await page.getByRole('checkbox', { name: 'Verificar o disparo' }).check();
  await page.getByRole('group', { name: 'Fonte, na origem da instalação' }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-f5-disparo-estimada');
  await page.getByRole('checkbox', { name: 'Verificar o disparo' }).uncheck();

  await campo(page, 'Quem alimenta a instalação').selectOption('rua');
  await expect(resumo).toContainText('suposição para o transformador da rua');
  await expect(page.getByText('A origem do projeto é transformador ou gerador próprio, e aqui há rede da rua. Confira.')).toBeVisible();
  await page.getByText('Ajustar dados do transformador').click();
  await page.getByRole('checkbox', { name: 'Ramal, do transformador até a entrada' }).check();
  await page.getByRole('group', { name: 'Fonte, na origem da instalação' }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await capturar(page, '1366-f6-rua');
  await page.getByRole('checkbox', { name: 'Ramal, do transformador até a entrada' }).uncheck();
  await page.getByText('Ajustar dados do transformador').click();
  await campo(page, 'Quem alimenta a instalação').selectOption('proprio');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('group', { name: 'Fonte, na origem da instalação' }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-f1-fonte');
  await campo(page, 'Quem alimenta a instalação').selectOption('rua');
  await page.getByRole('group', { name: 'Fonte, na origem da instalação' }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-f3-aviso');
  await campo(page, 'Quem alimenta a instalação').selectOption('proprio');
  await page.getByText('Ajustar dados do transformador').click();
  await page.getByText('Ajustar dados do transformador').evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await capturar(page, '390-f2-ajustar');
});
