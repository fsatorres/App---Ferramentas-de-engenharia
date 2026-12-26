// O projeto de quadros, o catálogo, as configurações, os relatórios, o unifilar, o detalhe de um trecho e a janela de colar só são carregados quando se abrem; se não vierem, o resto do app continua em uso.
import { useEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react';
import type { Catalogo } from '../Catalogo';
import { FalhaAoCarregar } from '../FalhaAoCarregar';
import type { Relatorio as DaQueda } from '../Relatorio';
import type { EstudoAberto } from '../useEstudoAberto';
import type { Curto } from './Curto';
import type { DadosDoTransformador as Trafo } from './DadosDoTransformador';
import type { DetalheTrecho as Detalhe } from './DetalheTrecho';
import type { JanelaDeColagem as Janela } from './JanelaDeColagem';
import type { Projeto } from './Projeto';
import type { RelatorioQuadros } from './RelatorioQuadros';
import type { Unifilar } from './Unifilar';

// `aVista`: o que se abre abaixo do que se vê traz a mensagem de carregando ou de falha para a tela e, ao chegar, só
// recebe o foco (`focar`) se a pessoa não passou para outra coisa.
function sobDemanda<P extends object>(importar: () => Promise<ComponentType<P>>, oQue: string, aVista = false) {
  // Uma vez carregado, fica: voltar à aba não mostra “Carregando” de novo.
  let carregado: { Tela: ComponentType<P> } | null = null;
  const buscar = () => importar().then((Tela) => (carregado ??= { Tela }));

  function Aba({ salvamento, ...props }: P & { salvamento: EstudoAberto['salvamento'] }) {
    const [carga, definirCarga] = useState<{ Tela: ComponentType<P> } | 'falhou' | null>(carregado);
    const [origem] = useState(() => document.activeElement);
    const mensagem = useRef<HTMLDivElement>(null);
    // Quem clicou pode ter sumido da tela (o foco vai para o corpo): isso não é ter passado para outra coisa.
    const passou = () => document.activeElement !== origem && document.activeElement !== document.body;
    const [focar, definirFocar] = useState(true); // decidido uma vez, quando a tela chega
    useEffect(() => {
      if (aVista && !passou()) mensagem.current?.scrollIntoView?.({ block: 'nearest' });
    }, [carga]);
    useEffect(() => {
      if (carga) return undefined;
      let naTela = true;
      buscar().then(
        (chegada) => {
          if (!naTela) return;
          definirFocar(!passou());
          definirCarga(chegada);
        },
        () => naTela && definirCarga('falhou'),
      );
      return () => {
        naTela = false;
      };
    }, []);

    if (carga === 'falhou') return <div ref={mensagem}><FalhaAoCarregar oQue={oQue} salvamento={salvamento} /></div>;
    if (!carga) return <div ref={mensagem}><p className="ajuda">Carregando {oQue}…</p></div>;
    return <carga.Tela {...(props as unknown as P)} {...(aVista && { focar })} />;
  }
  // Busca antes de a tela ser pedida; a falha se diz quando ela for aberta.
  Aba.precarregar = () => void buscar().catch(() => {});
  return Aba;
}

export const AbaProjeto = sobDemanda<ComponentProps<typeof Projeto>>(
  () => import('./Projeto').then((m) => m.Projeto), 'o projeto');
export const precarregarProjeto = () => AbaProjeto.precarregar();

export const AbaCatalogo = sobDemanda<ComponentProps<typeof Catalogo>>(
  () => import('../Catalogo').then((m) => m.Catalogo), 'o catálogo');

export const AbaConfiguracoes = sobDemanda<object>(
  () => import('../Configuracoes').then((m) => m.Configuracoes), 'as configurações');

const RelatorioDaQueda = sobDemanda<ComponentProps<typeof DaQueda>>(
  () => import('../Relatorio').then((m) => m.Relatorio), 'o relatório');

const ID_RELATORIO = 'relatorio';
export const ParteDoRelatorio = (props: ComponentProps<typeof DaQueda>) => (
  <div id={ID_RELATORIO}><RelatorioDaQueda {...props} salvamento={props.aberto.salvamento} /></div>
);
// Na janela estreita o relatório fica abaixo da memória de cálculo. Sem ele, vai-se ao que a tela diz no lugar.
export function irParaORelatorio() {
  const parte = document.getElementById(ID_RELATORIO);
  const gerar = parte?.querySelector<HTMLElement>('.relatorio > button.principal');
  (gerar ?? parte)?.scrollIntoView({ block: 'center' });
  gerar?.focus({ preventScroll: true });
}

const Relatorio = sobDemanda<ComponentProps<typeof RelatorioQuadros>>(
  () => import('./RelatorioQuadros').then((m) => m.RelatorioQuadros), 'o relatório');

export const AbaRelatorio = (props: ComponentProps<typeof RelatorioQuadros>) => <Relatorio {...props} salvamento={props.aberto.salvamento} />;

const DoCurto = sobDemanda<ComponentProps<typeof Curto>>(
  () => import('./Curto').then((m) => m.Curto), 'o curto-circuito');

export const AbaCurto = (props: ComponentProps<typeof Curto> & { salvamento: EstudoAberto['salvamento'] }) => <DoCurto {...props} />;

export const AbaUnifilar = sobDemanda<ComponentProps<typeof Unifilar>>(
  () => import('./Unifilar').then((m) => m.Unifilar), 'o unifilar');

export const DetalheTrecho = sobDemanda<ComponentProps<typeof Detalhe>>(
  () => import('./DetalheTrecho').then((m) => m.DetalheTrecho), 'o detalhe', true);

export const DadosDoTransformador = sobDemanda<ComponentProps<typeof Trafo>>(
  () => import('./DadosDoTransformador').then((m) => m.DadosDoTransformador), 'o transformador');

export const JanelaDeColagem = sobDemanda<ComponentProps<typeof Janela>>(
  () => import('./JanelaDeColagem').then((m) => m.JanelaDeColagem), 'a janela de colar');
