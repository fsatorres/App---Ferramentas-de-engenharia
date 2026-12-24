import { Document, Math as Equacao, Packer, Paragraph } from 'docx';
import { calcular, type Entrada, type Sistema } from '../modulos/queda-tensao/calculo';
import type { Passo } from '../nucleo/tipos';
import { cabo, entrada } from '../testes/dados';
import { abrirDocx } from '../testes/word';
import { equacao } from './equacao';

async function converter(textos: string[]) {
  const documento = new Document({
    sections: [{ children: textos.map((t) => new Paragraph({ children: [new Equacao({ children: equacao(t) })] })) }],
  });
  return abrirDocx(await Packer.toBlob(documento));
}

function passos(dados: Partial<Entrada>): Passo[] {
  const saida = calcular(entrada(dados));
  if (!saida.ok) throw new Error(JSON.stringify(saida.erros));
  return saida.resultado.passos;
}

const casos: Partial<Entrada>[] = (['cc', 'mono', 'bi', 'tri'] as Sistema[]).flatMap((sistema) => [
  { sistema },
  { sistema, carga: { tipo: 'potencia' as const, w: 12000, rendimento: 0.92 }, condutoresPorFase: 3 },
  { sistema, natureza: 'capacitiva' as const, fp: 0.2, cabo: cabo({ r: 0.1 }), condutoresPorFase: 2 },
  // Temperaturas negativas e elevação com carga por potência.
  { sistema, natureza: 'capacitiva' as const, fp: 0.3, cabo: cabo({ r: 0.05, tempRef: -5 }), tempCondutor: -10,
    carga: { tipo: 'potencia' as const, w: 5000, rendimento: 1 } },
]);

test('todo passo dos quatro sistemas vira equação sem perder nem trocar nada', async () => {
  const textos = casos.flatMap((c) => passos(c).flatMap((p) => [p.formula, p.substituicao]));
  expect(textos.some((t) => t.includes('(-'))).toBe(true);
  const { equacoes } = await converter(textos);
  expect(equacoes).toEqual(textos);
});

test('usa fração, radical, função e índice nativos', async () => {
  const { texto } = await converter(passos({ carga: { tipo: 'potencia', w: 12000, rendimento: 0.92 } })
    .flatMap((p) => [p.formula, p.substituicao]));
  const xml = texto('word/document.xml');
  for (const marca of ['<m:f>', '<m:rad>', '<m:func>', '<m:sSub>', '<m:d>']) expect(xml).toContain(marca);
  // Nenhuma barra ou raiz sobra como texto.
  expect([...xml.matchAll(/<m:t[^>]*>([^<]*)<\/m:t>/g)].filter(([, t]) => /[/√]/.test(t))).toEqual([]);
});

test.each(['a ? b', 'x = (1 + 2', '2 2', 'raio = 3 m²', ''])(
  'o que não se entende sai inteiro como texto matemático: "%s"', async (t) => {
    const { documento } = await converter([t]);
    const runs = [...documento.getElementsByTagName('m:t')].map((n) => n.textContent).join('');
    expect(runs).toBe(t);
  });
