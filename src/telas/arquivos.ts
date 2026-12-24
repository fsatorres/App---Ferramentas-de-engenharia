const EXTENSAO = '.fengs.json';
const RESERVADOS = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

export function nomeEstudo(nome: string): string {
  const limpo = [...nome.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')]
    .slice(0, 80).join('')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  const base = limpo || 'estudo';
  return `${RESERVADOS.test(base) ? '_' : ''}${base}${EXTENSAO}`;
}

export function nomeBackup(quando: Date): string {
  const doisDigitos = (n: number) => String(n).padStart(2, '0');
  const data = `${quando.getFullYear()}-${doisDigitos(quando.getMonth() + 1)}-${doisDigitos(quando.getDate())}`;
  return `backup-ferramentas-${data}${EXTENSAO}`;
}

function baixar(arquivo: File): void {
  const url = URL.createObjectURL(arquivo);
  const link = document.createElement('a');
  link.href = url;
  link.download = arquivo.name;
  link.click();
  // Só depois de o navegador ter começado a baixar.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Compartilha pelo aparelho ou, se não der, baixa. Desistir do compartilhamento não é entrega.
export async function entregarArquivo(
  nome: string, conteudo: string, tipo = 'application/json',
): Promise<'entregue' | 'cancelado'> {
  const arquivo = new File([conteudo], nome, { type: tipo });
  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] });
      return 'entregue';
    } catch (erro) {
      if (erro instanceof DOMException && erro.name === 'AbortError') return 'cancelado';
      // O aparelho recusa alguns tipos de arquivo: resta baixar.
    }
  }
  baixar(arquivo);
  return 'entregue';
}

export const mensagemDe = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));
