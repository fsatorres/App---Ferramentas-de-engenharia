// O relatório só é carregado quando se abre a aba; se não vier, o resto do projeto continua em uso.
import { useEffect, useState, type ComponentProps } from 'react';
import { FalhaAoCarregar } from '../FalhaAoCarregar';
import type { RelatorioQuadros } from './RelatorioQuadros';

// Uma vez carregado, fica: voltar à aba não mostra “Carregando” de novo.
let carregado: { Tela: typeof RelatorioQuadros } | null = null;

export function AbaRelatorio(props: ComponentProps<typeof RelatorioQuadros>) {
  const [carga, definirCarga] = useState<{ Tela: typeof RelatorioQuadros } | 'falhou' | null>(carregado);
  useEffect(() => {
    if (carregado) return undefined;
    let naTela = true;
    import('./RelatorioQuadros').then(
      (m) => {
        carregado = { Tela: m.RelatorioQuadros };
        if (naTela) definirCarga(carregado);
      },
      () => naTela && definirCarga('falhou'),
    );
    return () => {
      naTela = false;
    };
  }, []);

  if (carga === 'falhou') return <FalhaAoCarregar oQue="o relatório" salvamento={props.aberto.salvamento} />;
  if (!carga) return <p className="ajuda">Carregando o relatório…</p>;
  return <carga.Tela {...props} />;
}
