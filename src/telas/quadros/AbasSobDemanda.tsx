// O relatório, o unifilar, o detalhe de um trecho e a janela de colar só são carregados quando se abrem; se não vierem, o resto do projeto continua em uso.
import { useEffect, useState, type ComponentProps, type ComponentType } from 'react';
import { FalhaAoCarregar } from '../FalhaAoCarregar';
import type { EstudoAberto } from '../useEstudoAberto';
import type { DetalheTrecho as Detalhe } from './DetalheTrecho';
import type { JanelaDeColagem as Janela } from './JanelaDeColagem';
import type { RelatorioQuadros } from './RelatorioQuadros';
import type { Unifilar } from './Unifilar';

function sobDemanda<P extends object>(importar: () => Promise<ComponentType<P>>, oQue: string) {
  // Uma vez carregado, fica: voltar à aba não mostra “Carregando” de novo.
  let carregado: { Tela: ComponentType<P> } | null = null;

  return function Aba({ salvamento, ...props }: P & { salvamento: EstudoAberto['salvamento'] }) {
    const [carga, definirCarga] = useState<{ Tela: ComponentType<P> } | 'falhou' | null>(carregado);
    useEffect(() => {
      if (carregado) return undefined;
      let naTela = true;
      importar().then(
        (Tela) => {
          carregado = { Tela };
          if (naTela) definirCarga(carregado);
        },
        () => naTela && definirCarga('falhou'),
      );
      return () => {
        naTela = false;
      };
    }, []);

    if (carga === 'falhou') return <FalhaAoCarregar oQue={oQue} salvamento={salvamento} />;
    if (!carga) return <p className="ajuda">Carregando {oQue}…</p>;
    return <carga.Tela {...(props as unknown as P)} />;
  };
}

const Relatorio = sobDemanda<ComponentProps<typeof RelatorioQuadros>>(
  () => import('./RelatorioQuadros').then((m) => m.RelatorioQuadros), 'o relatório');

export const AbaRelatorio = (props: ComponentProps<typeof RelatorioQuadros>) => <Relatorio {...props} salvamento={props.aberto.salvamento} />;

export const AbaUnifilar = sobDemanda<ComponentProps<typeof Unifilar>>(
  () => import('./Unifilar').then((m) => m.Unifilar), 'o unifilar');

export const DetalheTrecho = sobDemanda<ComponentProps<typeof Detalhe>>(
  () => import('./DetalheTrecho').then((m) => m.DetalheTrecho), 'o detalhe');

export const JanelaDeColagem = sobDemanda<ComponentProps<typeof Janela>>(
  () => import('./JanelaDeColagem').then((m) => m.JanelaDeColagem), 'a janela de colar');
