// Desenha um SVG (com viewBox) em PNG de fundo branco, na largura pedida. Só no navegador.
export async function svgParaPng(svg: string, largura: number): Promise<Uint8Array> {
  const raiz = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const [, , l, a] = (raiz.getAttribute('viewBox') ?? '').split(/\s+/).map(Number);
  if (!(l > 0 && a > 0)) throw new Error('Não foi possível desenhar o gráfico.');
  const altura = Math.round((largura * a) / l);
  // Sem tamanho próprio, o navegador desenharia o SVG pequeno e o ampliaria borrado.
  raiz.setAttribute('width', String(largura));
  raiz.setAttribute('height', String(altura));

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(raiz)], { type: 'image/svg+xml' }));
  try {
    const imagem = new Image();
    imagem.src = url;
    await imagem.decode();
    const tela = document.createElement('canvas');
    tela.width = largura;
    tela.height = altura;
    const desenho = tela.getContext('2d')!;
    desenho.fillStyle = '#ffffff';
    desenho.fillRect(0, 0, largura, altura);
    desenho.drawImage(imagem, 0, 0, largura, altura);
    const png = await new Promise<Blob | null>((resolver) => tela.toBlob(resolver, 'image/png'));
    if (!png) throw new Error('Não foi possível desenhar o gráfico.');
    return new Uint8Array(await png.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
