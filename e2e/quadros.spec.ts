import { expect, test, type Page } from '@playwright/test';
import { campo, NOTEBOOK } from './apoio';

const linha = (page: Page, numero: number) => page.getByRole('row').filter({ has: campo(page, `Nome, circuito ${numero}`) });
const situacao = (page: Page, numero: number) => linha(page, numero).getByRole('button', { name: /detalhar circuito/ });

// Comprimento e circuitos agrupados de um alimentador, no detalhe dele.
async function preencherAlimentador(page: Page) {
  await page.getByRole('button', { name: /^Alimentador/ }).click();
  await campo(page, 'Comprimento').fill('10');
  await campo(page, 'Circuitos agrupados').fill('1');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();
}

async function lancar(page: Page, numero: number, nome: string, potencia: string) {
  await page.getByRole('button', { name: 'Adicionar circuito' }).click();
  await campo(page, `Nome, circuito ${numero}`).fill(nome);
  await campo(page, `Potência, circuito ${numero}`).fill(potencia);
  await campo(page, `Comprimento, circuito ${numero}`).fill('20');
}

test('quadros: cria, dimensiona, fixa a seção, aceita a sugestão e reabre igual', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await preencherAlimentador(page);

  // O caso dos 15 circuitos: 4.000 W, FP 0,92, 220 V entre duas fases, PVC em eletroduto na alvenaria.
  await lancar(page, 1, 'Forno', '4000');
  await campo(page, 'Fases, circuito 1').selectOption('AB');
  await situacao(page, 1).click();
  await page.getByLabel('Com neutro').uncheck();
  await campo(page, 'Circuitos agrupados').fill('15');
  await page.getByRole('button', { name: 'Fechar o detalhe' }).click();
  await expect(situacao(page, 1)).toHaveText('ATENDE');

  await page.getByRole('button', { name: 'Adicionar quadro abaixo' }).click();
  await preencherAlimentador(page);
  await lancar(page, 1, 'Sala', '600');
  await campo(page, 'Eletroduto, circuito 1').fill('E1');
  await lancar(page, 2, 'Copa', '1200');
  await campo(page, 'Eletroduto, circuito 2').fill('E1');
  await expect(situacao(page, 2)).toHaveText('ATENDE');

  await page.getByRole('button', { name: /^QDG/ }).click();
  await campo(page, 'Seção, circuito 1').selectOption('2.5');
  await expect(situacao(page, 1)).toHaveText('NÃO ATENDE');
  await situacao(page, 1).click();
  await page.getByRole('button', { name: 'Usar 10 mm² e 20 A' }).click();
  await expect(situacao(page, 1)).toHaveText('ATENDE');
  await expect(page.getByRole('status', { name: 'Situação do projeto' })).toHaveText('ATENDE');

  await page.reload(); // antes dos 500 ms do salvamento automático
  await expect(campo(page, 'Nome do projeto')).toHaveValue('Edificação de teste');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await expect(campo(page, 'Seção, circuito 1')).toHaveValue('10');
  await expect(campo(page, 'Fases, circuito 1')).toHaveValue('AB');
  await expect(situacao(page, 1)).toHaveText('ATENDE');
  await page.getByRole('button', { name: /QD1/ }).click();
  await expect(campo(page, 'Nome, circuito 2')).toHaveValue('Copa');
  await expect(campo(page, 'Potência, circuito 2')).toHaveValue('1200');
  await expect(campo(page, 'Eletroduto, circuito 2')).toHaveValue('E1');
});

// Janela estreita de notebook: edita, e a situação fica à vista junto do campo em que se digita.
for (const largura of [1366, 900, 846, 700]) {
  test(`quadros a ${largura} px: situação e campo digitado aparecem juntos`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 768 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Cabos' }).waitFor();
    if (largura < 900) await page.getByRole('button', { name: 'Estudos', exact: true }).click();
    await page.getByRole('button', { name: 'Novo estudo' }).click();
    await page.getByRole('button', { name: 'Quadros e demanda' }).click();
    await page.getByRole('button', { name: 'Quadros', exact: true }).click();
    await lancar(page, 1, 'Tomadas de um nome comprido', '1000');
    const situacaoDaLinha = situacao(page, 1);
    for (const coluna of ['Tipo de carga', 'Potência', 'Comprimento', 'Eletroduto', 'Seção', 'Disjuntor', 'Uso', 'Fases']) {
      const alvo = campo(page, `${coluna}, circuito 1`);
      await alvo.focus();
      const [digitado, parado, nome] = await Promise.all(
        [alvo, situacaoDaLinha, campo(page, 'Nome, circuito 1')].map(async (x) => (await x.boundingBox())!),
      );
      expect(digitado.x, coluna).toBeGreaterThanOrEqual(nome.x + nome.width);
      expect(digitado.x + digitado.width, coluna).toBeLessThanOrEqual(parado.x);
      await expect(situacaoDaLinha).toBeInViewport({ ratio: 1 });
    }
  });
}

const COLADAS = [
  ['Número', 'Descrição', 'Uso (I ou F)', 'Tipo de carga', 'Quantidade', 'Potência (W)', 'FP', 'Fases', 'Eletroduto', 'Comprimento (m)'],
  ['2', 'Luz da sala', 'I', 'Iluminação', '10', '40', '0,92', 'A', 'E1', '15'],
  ['3', 'Tomadas da copa', 'F', 'Tomadas de uso geral', '6', '200', '0,92', 'A', 'E1', '18,5'],
  ['4', 'Chuveiro', 'F', 'Aquecimento de água', '1', '1.250', '1', 'AB', '', '12'],
  ['5', 'Forno elétrico', 'F', 'Fogão ou forno elétrico', '1', '2000', '1', 'A', 'E2', '10'],
  ['6', 'Bebedouro', 'F', 'Específica ou outra', '1', '500', '0,9', 'A', 'E2', '8'],
].map((l) => l.join('\t')).join('\r\n');

async function colar(page: Page) {
  await page.getByRole('button', { name: 'Colar do Excel' }).click();
  await campo(page, 'Linhas coladas do Excel').fill(COLADAS);
  await expect(page.getByText('4 linhas prontas, 1 recusada.')).toBeVisible();
  await expect(page.getByText(/Potência: “1\.250” é ambíguo/)).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar 4 circuitos' }).click();
}

test('quadros: cola do Excel, desfaz, cola de novo, equilibra as fases e reabre igual', async ({ page }) => {
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/');
  await page.getByRole('button', { name: 'Novo estudo' }).click();
  await page.getByRole('button', { name: 'Quadros e demanda' }).click();
  await campo(page, 'Nome do projeto').fill('Edificação de teste');
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await preencherAlimentador(page);
  await lancar(page, 1, 'Quadro de tomadas', '600');

  await colar(page);
  await expect(campo(page, 'Nome, circuito 6')).toHaveValue('Bebedouro');
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(campo(page, 'Nome, circuito 6')).toHaveCount(0);
  await expect(campo(page, 'Nome, circuito 1')).toHaveValue('Quadro de tomadas');
  await colar(page);

  await page.getByRole('button', { name: 'Sugerir fases' }).click();
  const janela = page.getByRole('dialog');
  await expect(janela.getByRole('table', { name: 'Correntes por fase' })).toContainText('Depois');
  await page.getByRole('button', { name: 'Aplicar' }).click();
  const fases = () => Promise.all([1, 2, 3, 5, 6].map((n) => campo(page, `Fases, circuito ${n}`).inputValue()));
  const aplicadas = await fases();
  expect(new Set(aplicadas).size).toBe(3);

  await page.reload();
  await page.getByRole('button', { name: 'Quadros', exact: true }).click();
  await expect(campo(page, 'Nome, circuito 6')).toHaveValue('Bebedouro');
  await expect(campo(page, 'Comprimento, circuito 3')).toHaveValue('18,5');
  expect(await fases()).toEqual(aplicadas);
});
