// Gera os PNG de public/ a partir de public/icone.svg, com o Chrome já instalado.
// Rodar na raiz do app: node icones/gerar.mjs
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync('public/icone.svg', 'utf8');
const sangrado = svg.replace(' rx="96"', ''); // fundo até a borda: quem recorta é o sistema
// No ícone mascarável o desenho fica dentro do círculo central de 80%.
const mascaravel = sangrado.replace('<g id="desenho"', '<g id="desenho" transform="translate(51.2 51.2) scale(0.8)"');

const navegador = await chromium.launch({ channel: 'chrome' });
const pagina = await navegador.newPage();
for (const [nome, lado, desenho] of [
  ['icone-192.png', 192, svg], ['icone-512.png', 512, svg],
  ['icone-mascaravel-512.png', 512, mascaravel], ['apple-touch-icon.png', 180, sangrado],
]) {
  await pagina.setViewportSize({ width: lado, height: lado });
  await pagina.setContent(`<style>body{margin:0}svg{display:block;width:${lado}px;height:${lado}px}</style>${desenho}`);
  writeFileSync(`public/${nome}`, await pagina.screenshot({ omitBackground: true }));
}
await navegador.close();
