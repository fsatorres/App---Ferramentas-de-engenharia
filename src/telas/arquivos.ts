import { nomeSeguro } from '../nucleo/nomes';

const EXTENSAO = '.fengs.json';
export function nomeEstudo(nome: string): string {
  return `${nomeSeguro(nome) || 'estudo'}${EXTENSAO}`;
}

export function nomeBackup(quando: Date): string {
  const doisDigitos = (n: number) => String(n).padStart(2, '0');
  const data = `${quando.getFullYear()}-${doisDigitos(quando.getMonth() + 1)}-${doisDigitos(quando.getDate())}`;
  return `backup-ferramentas-${data}${EXTENSAO}`;
}

export function baixar(arquivo: File): void {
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
): Promise<'compartilhado' | 'baixado' | 'cancelado'> {
  const arquivo = new File([conteudo], nome, { type: tipo });
  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] });
      return 'compartilhado';
    } catch (erro) {
      if (erro instanceof DOMException && erro.name === 'AbortError') return 'cancelado';
      // O aparelho recusa alguns tipos de arquivo: resta baixar.
    }
  }
  baixar(arquivo);
  return 'baixado';
}

// À parte para os testes a trocarem.
export const recarregar = () => window.location.reload();

export const mensagemDe = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));
