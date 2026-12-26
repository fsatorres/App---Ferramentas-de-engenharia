import { expect, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';

export const CELULAR = { width: 375, height: 812 };
// Um celular de verdade, para o navegador: tela estreita e ponteiro de toque.
export const APARELHO_CELULAR = { viewport: CELULAR, isMobile: true, hasTouch: true };
export const NOTEBOOK = { width: 1366, height: 768 };

export const campo = (page: Page, rotulo: string) => page.getByLabel(rotulo, { exact: true });

export async function preencher(page: Page) {
  const escrever = (rotulo: string, texto: string) => campo(page, rotulo).fill(texto);
  // O estudo novo abre no catálogo de fábrica; aqui o cabo é informado à mão.
  await page.getByRole('button', { name: 'Informar R e X à mão' }).click();
  await escrever('Nome do estudo', 'Alimentador de teste');
  await escrever('Corrente', '80');
  await escrever('Fator de potência', '0,9');
  await escrever('Comprimento', '60');
  await escrever('Seção', '25');
  await escrever('Resistência (R)', '0,9');
  await escrever('Reatância (X)', '0,08');
  await escrever('Temperatura de referência', '70');
  await escrever('Fonte dos dados do cabo', 'EXEMPLO FICTÍCIO');
  await escrever('Limite de queda', '4');
}

export async function conferirValores(page: Page) {
  const bloco = page.getByRole('region', { name: 'Resultado' });
  await expect(bloco.getByText('1,85%')).toBeInViewport();
  await expect(bloco.getByText('7,02 V')).toBeInViewport();
  await expect(bloco.getByText('ATENDE', { exact: true })).toBeInViewport();
}

export const semRolagemHorizontal = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

// O caso do projeto: 4.000 W, FP 0,92, 220 V, Corfitox 2,5 mm² em eletroduto na alvenaria com 15 circuitos.
export async function preencherQuinzeCircuitos(page: Page) {
  await expect(campo(page, 'Origem')).toHaveValue('Corfio Corfitox Flexível 750 V');
  await campo(page, 'Nome do estudo').fill('Alimentador de teste');
  await campo(page, 'Sistema').selectOption('bi');
  await campo(page, 'Tensão').fill('220');
  await campo(page, 'Informar a carga por').selectOption('potencia');
  await campo(page, 'Potência').fill('4000');
  await campo(page, 'Rendimento').fill('1');
  await campo(page, 'Comprimento').fill('20');
  const opcao = campo(page, 'Seção').locator('option', { hasText: /^2,5 mm²/ });
  await campo(page, 'Seção').selectOption((await opcao.getAttribute('value'))!);
  await campo(page, 'Limite de queda').fill('4');
  const recolhida = page.locator('.recolhivel summary');
  if (await recolhida.isVisible()) await recolhida.click();
  await campo(page, 'Método (Tabela 33)').selectOption('7');
  await campo(page, 'Circuitos agrupados').fill('15');
}

// Gera o Word (só no notebook) e confere que é um .docx de verdade.
export async function baixarWord(page: Page) {
  await page.getByRole('button', { name: 'Gerar Word' }).click();
  const reemitir = page.getByRole('button', { name: 'Reemitir' });
  if (await reemitir.isVisible()) await reemitir.click();
  await page.getByLabel('Descrição da revisão').fill('Emissão de teste');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Gerar', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Alimentador de teste_R00.docx');
  const arquivos = unzipSync(readFileSync(await download.path()));
  expect(Object.keys(arquivos)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'word/document.xml']));
  return arquivos;
}

// O exemplo do projeto da entrega 4, montado pela tela: QDG em 380/220 V, QD2 em 220/127 V com 50 kVA (FP 0,92) depois
// de um transformador de 75 kVA. O alimentador do QDG fica quase sem comprimento, para a queda até o QD2 ser a do
// projeto. Dados fictícios. Termina em Quadros, no QD2, com o detalhe do alimentador aberto.
export async function montarExemploComTrafo(page: Page, aoMarcar?: () => Promise<void>) {
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await campo(page, 'Tensões (linha/fase)').selectOption('380/220');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  const alimentador = page.getByRole('button', { name: /^Alimentador: cabo/ });
  await alimentador.click();
  await campo(page, 'Comprimento').fill('0,01');
  await campo(page, 'Circuitos agrupados').fill('1');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();

  await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).click();
  await campo(page, 'Nome do quadro').fill('QD2');
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, 'Nome, circuito 1').fill('Carga');
  await campo(page, 'Potência, circuito 1').fill('46000');
  await campo(page, 'Fases, circuito 1').selectOption('ABC');
  await campo(page, 'Comprimento, circuito 1').fill('1');
  await campo(page, 'Eletroduto, circuito 1').fill('E1');

  await alimentador.click();
  await page.getByLabel('Transformador antes deste quadro').check();
  await aoMarcar?.();
  await campo(page, 'Potência').fill('75');
  await campo(page, 'Impedância').fill('4');
  await campo(page, 'Perdas em vazio').fill('400');
  await campo(page, 'Perdas totais').fill('1800');
  for (const [lado, comprimento] of [['Antes', '30'], ['Depois', '5']]) {
    const bloco = page.getByRole('region', { name: new RegExp(`^${lado} do transformador`) });
    await bloco.getByLabel('Comprimento', { exact: true }).fill(comprimento);
    await bloco.getByLabel('Circuitos agrupados', { exact: true }).fill('1');
  }
}
