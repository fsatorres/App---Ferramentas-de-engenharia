import { strFromU8, unzipSync } from 'fflate';

const bytesDe = (blob: Blob) => new Promise<Uint8Array>((resolver, recusar) => {
  const leitor = new FileReader();
  leitor.onload = () => resolver(new Uint8Array(leitor.result as ArrayBuffer));
  leitor.onerror = () => recusar(leitor.error);
  leitor.readAsArrayBuffer(blob);
});

const filhos = (no: Element, nome?: string) => [...no.children].filter((f) => !nome || f.nodeName === nome);
const um = (no: Element, nome: string) => filhos(no, nome)[0];

const OPERADORES = new Set(['=', '+', '-', '·']);

// Volta de uma equação do Word para a notação linear dos passos, lendo a estrutura gravada.
export function linear(no: Element): string {
  return filhos(no).map((f) => {
    switch (f.nodeName) {
      case 'm:r': {
        const t = um(f, 'm:t')?.textContent ?? '';
        return OPERADORES.has(t) ? ` ${t} ` : t;
      }
      case 'm:f': return `${entre(um(f, 'm:num'), ['+', '-'], false)} / ${entre(um(f, 'm:den'), [...OPERADORES], true)}`;
      case 'm:d': return `(${linear(um(f, 'm:e'))})`;
      case 'm:rad': return `√${linear(um(f, 'm:e'))}`;
      case 'm:func': return `${linear(um(f, 'm:fName'))} ${linear(um(f, 'm:e'))}`;
      case 'm:sSup': return `${linear(um(f, 'm:e'))}²`;
      case 'm:sSub': return `${linear(um(f, 'm:e'))}${linear(um(f, 'm:sub'))}`;
      default: return '';
    }
  }).join('');
}

// A barra de fração dispensa os parênteses; na volta eles reaparecem.
function entre(no: Element, operadores: string[], fracao: boolean): string {
  const precisa = filhos(no).some((f) => (fracao && f.nodeName === 'm:f')
    || (f.nodeName === 'm:r' && operadores.includes(um(f, 'm:t')?.textContent ?? '')));
  return precisa ? `(${linear(no)})` : linear(no);
}

export async function abrirDocx(blob: Blob) {
  const arquivos = unzipSync(await bytesDe(blob));
  const texto = (nome: string) => strFromU8(arquivos[nome]);
  const xml = (nome: string) => {
    const doc = new DOMParser().parseFromString(texto(nome), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error(`XML inválido em ${nome}`);
    return doc;
  };
  const documento = xml('word/document.xml');
  const textoDe = (no: Element) => [...no.getElementsByTagName('*')]
    .filter((n) => n.nodeName === 'w:t' || n.nodeName === 'm:t').map((n) => n.textContent).join('');
  const paragrafos = [...documento.getElementsByTagName('w:p')].map((p) => ({
    estilo: p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') ?? '',
    texto: textoDe(p),
    conta: [...p.getElementsByTagName('m:oMath')].map(linear).join(''), // com os índices e os expoentes
  }));
  return {
    arquivos, texto, xml, documento, paragrafos,
    corrido: paragrafos.map((p) => p.texto).join('\n'),
    equacoes: [...documento.getElementsByTagName('m:oMath')].map(linear),
    tabelas: [...documento.getElementsByTagName('w:tbl')].map((t) => [...t.getElementsByTagName('w:tr')]
      .map((l) => [...l.getElementsByTagName('w:tc')].map(textoDe))),
    rodape: Object.keys(arquivos).filter((n) => /^word\/footer\d*\.xml$/.test(n)).map(texto).join(''),
  };
}
