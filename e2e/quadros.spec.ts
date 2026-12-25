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
