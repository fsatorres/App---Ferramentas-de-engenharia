import { useEffect, useState } from 'react';
import { listarCabos } from '../catalogo/catalogo';
import { exportarBackup, exportarEstudo } from '../estudos/arquivo';
import { diferencas } from '../estudos/diferencas';
import { backupPendente, registrarBackup } from '../estudos/estudos';
import { entregarArquivo, mensagemDe, nomeBackup, nomeEstudo } from './arquivos';
import { AvisoAtualizacao } from './AvisoAtualizacao';
import { avaliar } from './campos';
import { Cenarios, SeletorCenario } from './Cenarios';
import { DescartarCabo } from './DescartarCabo';
import { Dialogo } from './Dialogo';
import { FormularioQueda } from './FormularioQueda';
import { ListaEstudos } from './ListaEstudos';
import { AbaCatalogo, AbaConfiguracoes, AbaProjeto, irParaORelatorio, ParteDoRelatorio, precarregarProjeto } from './quadros/AbasSobDemanda';
import { useEntradasDosAvisos } from './quadros/entradasDosAvisos';
import type { Visao } from './quadros/Projeto';
import { gravarPendencias, haRascunho } from './pendencias';
import { lerPendentes } from './pendentes';
import { Destaque, ResultadoQueda } from './ResultadoQueda';
import { useCabosDeFabrica } from './useCabosDeFabrica';
import { useConsulta } from './useConsulta';
import { useEstudoAberto } from './useEstudoAberto';
import { useLargo, useNotebook } from './useLargo';
import type { Falha } from './useSalvamento';
import './estilos.css';

type Tela = 'estudo' | 'estudos' | 'catalogo' | 'config';

const TELAS: [Tela, string][] = [
  ['estudo', 'Queda de tensão'], ['estudos', 'Estudos'], ['catalogo', 'Cabos'], ['config', 'Configurações'],
];

const ENVIO_BAIXADO = 'Arquivo baixado. Procure em Downloads e envie-o ao outro aparelho.';
const BACKUP_BAIXADO = 'Backup baixado. Procure em Downloads e guarde-o fora deste aparelho.';

// Um backup pronto, à espera de o usuário aceitar que alguns estudos ficaram de fora.
// `naoGravadas`: estudos com uma edição guardada que não está no banco, nem portanto no backup.
type Copia = { quando: Date; texto: string; deFora: string[]; naoGravadas: string[] };

function avisoDeNaoGravadas(nomes: string[]): string {
  if (nomes.length === 0) return '';
  const citados = nomes.map((nome) => `“${nome}”`).join(', ');
  return nomes.length === 1
    ? `A edição não gravada de ${citados} não está neste nem em nenhum outro backup.`
    : `As edições não gravadas de ${citados} não estão neste nem em nenhum outro backup.`;
}

const semBackup = () => backupPendente(new Date());

export function App() {
  const largo = useLargo();
  const notebook = useNotebook();
  const aberto = useEstudoAberto();
  const { salvamento, estudo, campos, cenarioId } = aberto;
  const cabos = useConsulta(listarCabos);
  // Carregado desde já, abrir um projeto não pisca.
  useEffect(precarregarProjeto, []);
  const fabrica = useCabosDeFabrica();
  // Sem conseguir ler o catálogo, ainda se pode calcular com o cabo informado à mão.
  const catalogo = cabos.erro ? [] : cabos.valor;
  const { valor: lembrar, erro: erroLembrete } = useConsulta(semBackup);
  // Importar pode trocar o perfil: a tela de configurações é remontada.
  const [importacoes, definirImportacoes] = useState(0);
  const [telaEscolhida, definirTela] = useState<Tela>('estudo');
  const [erro, definirErro] = useState('');
  // Ir a Cabos e voltar não perde a parte nem o quadro em que se estava no projeto.
  const [visao, definirVisao] = useState<Visao>();
  // E os avisos das mudanças automáticas continuam, enquanto o estudo for o mesmo.
  const entradasDosAvisos = useEntradasDosAvisos(estudo?.id);
  const [baixado, definirBaixado] = useState('');
  const [destino, definirDestino] = useState<Tela>();
  const [incompleta, definirIncompleta] = useState<Copia>();
  const [descartando, definirDescartando] = useState<Falha>();
  const [trocando, definirTrocando] = useState<Falha & { perdas: string[] }>();
  // No notebook a lista de estudos fica sempre ao lado.
  const tela = largo && telaEscolhida === 'estudos' ? 'estudo' : telaEscolhida;

  // Sair de uma tela com um formulário começado pede confirmação.
  function ir(destino: Tela) {
    if (destino !== tela && haRascunho()) definirDestino(destino);
    else mudarDeTela(destino);
  }

  function mudarDeTela(destino: Tela) {
    void salvamento.descarregar();
    definirBaixado('');
    definirTela(destino);
    if (destino === 'estudo') aberto.atualizarPerfil().catch((e) => definirErro(mensagemDe(e)));
  }

  async function gravarAntesDeAtualizar() {
    const [estudos, telaPendente] = await Promise.all([salvamento.gravarTudo(), gravarPendencias()]);
    if (telaPendente) ir(telaPendente); // o erro está lá
    return estudos && !telaPendente;
  }

  async function fazerBackup() {
    definirErro('');
    definirBaixado('');
    try {
      // O backup é o que está no banco: o que não se conseguir gravar ficaria de fora sem ninguém saber.
      const estudosSalvos = await salvamento.gravarTudo();
      const telaPendente = await gravarPendencias();
      const faltam = [!estudosSalvos && 'estudo', telaPendente && 'perfil (em Configurações)'].filter(Boolean);
      if (faltam.length > 0) {
        definirErro(`O backup não foi feito: há alterações não salvas neste aparelho (${faltam.join(' e ')}), `
          + 'que ficariam de fora. Resolva o erro e tente de novo.');
        return;
      }
      const copia = { quando: new Date(), ...await exportarBackup(), naoGravadas: lerPendentes().map((p) => p.nome) };
      if (copia.deFora.length > 0) definirIncompleta(copia);
      else await entregarBackup(copia);
    } catch (e) {
      definirErro(mensagemDe(e));
    }
  }

  async function compararComSalva(f: Falha) {
    const par = await aberto.compararComSalva(f.id);
    if (par) definirTrocando({ ...f, perdas: diferencas(par.minha, par.salva) });
  }
  const oUsuario = (acao: Promise<unknown>) => void acao.catch((e) => definirErro(mensagemDe(e)));

  async function entregarBackup({ quando, texto, deFora, naoGravadas }: Copia) {
    definirIncompleta(undefined);
    try {
      const entrega = await entregarArquivo(nomeBackup(quando), texto);
      if (entrega === 'cancelado') return;
      definirBaixado([entrega === 'baixado' && BACKUP_BAIXADO, avisoDeNaoGravadas(naoGravadas)].filter(Boolean).join(' '));
      // Só o backup completo cala o lembrete.
      if (deFora.length === 0 && naoGravadas.length === 0) await registrarBackup(quando);
    } catch (e) {
      definirErro(mensagemDe(e));
    }
  }

  async function enviar() {
    definirErro('');
    definirBaixado('');
    try {
      await salvamento.descarregar();
      const atual = (await salvamento.abrir(estudo!.id)) ?? estudo!;
      const entrega = await entregarArquivo(nomeEstudo(atual.nome), exportarEstudo(atual));
      if (entrega === 'baixado') definirBaixado(ENVIO_BAIXADO);
    } catch (e) {
      definirErro(mensagemDe(e));
    }
  }

  const lista = (
    <ListaEstudos
      aberto={aberto} aoAbrir={() => ir('estudo')} aoFazerBackup={() => void fazerBackup()}
      aoImportar={() => definirImportacoes((n) => n + 1)} aoFalhar={definirErro}
    />
  );

  function editor() {
    if (aberto.erroAbertura) return <p className="alerta" role="alert">{aberto.erroAbertura}</p>;
    if (estudo?.modulo === 'quadros') {
      if (!catalogo) return <p>Carregando…</p>;
      return (
        <AbaProjeto key={estudo.id} salvamento={salvamento} aberto={aberto} estudo={estudo} catalogo={catalogo} edita={notebook}
          visao={visao?.estudo === estudo.id ? visao : undefined} aoVer={definirVisao} aoEnviar={() => void enviar()} aoFalhar={definirErro}
          entradasDosAvisos={entradasDosAvisos} />
      );
    }
    if (!estudo || !campos || !cenarioId || !catalogo) return <p>Carregando…</p>;
    const avaliacao = avaliar(campos[cenarioId], catalogo.length > 0);
    const destaque = (
      <Destaque avaliacao={avaliacao} situacao={salvamento.situacao} aoSalvar={aberto.salvar} aoEnviar={() => void enviar()}
        aoIrParaORelatorio={!largo && notebook ? irParaORelatorio : undefined} />
    );
    const detalhes = (
      <ResultadoQueda estudo={estudo} cenarioId={cenarioId} campos={campos} catalogo={catalogo} comparar={largo}
        aoMudar={aberto.mudarCampos} />
    );
    const entradas = (
      <section className="entradas">
        <h2>Entradas</h2>
        {!largo && estudo.cenarios.length > 1 && (
          <SeletorCenario estudo={estudo} cenarioId={cenarioId} aoEscolher={aberto.escolherCenario} />
        )}
        <FormularioQueda
          key={`${estudo.id}/${cenarioId}`} estudo={estudo} campos={campos[cenarioId]} catalogo={catalogo}
          largo={largo} carregando={fabrica.carregando} aoMudar={aberto.mudarCampos} aoMudarMeta={aberto.mudarMeta}
        />
      </section>
    );
    const relatorio = notebook
      ? <ParteDoRelatorio key={estudo.id} aberto={aberto} estudo={estudo} catalogo={catalogo} aoFalhar={definirErro} />
      : <p className="ajuda">O Word é gerado no notebook.</p>;
    if (!largo) {
      return (
        <div className="editor">
          {entradas}
          {destaque}
          {detalhes}
          {relatorio}
        </div>
      );
    }
    return (
      <div className="editor">
        {entradas}
        <section className="resultados">
          <h2>Resultados</h2>
          {destaque}
          {detalhes}
          <Cenarios
            estudo={estudo} cenarioId={cenarioId} campos={campos} aoEscolher={aberto.escolherCenario}
            aoRenomear={aberto.renomearCenario} aoAdicionar={aberto.adicionarCenario} aoExcluir={aberto.excluirCenario}
          />
          {relatorio}
        </section>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="lateral">
        <h1>Ferramentas de Engenharia</h1>
        <nav aria-label="Telas">
          {TELAS.filter(([t]) => !largo || t !== 'estudos').map(([t, nome]) => (
            <button key={t} type="button" aria-current={t === tela ? 'page' : undefined} onClick={() => ir(t)}>
              {t === 'estudo' && estudo?.modulo === 'quadros' ? 'Projeto' : nome}
            </button>
          ))}
        </nav>
        {largo && lista}
      </header>
      <main>
        <AvisoAtualizacao gravarTudo={gravarAntesDeAtualizar} />
        {destino && (
          <DescartarCabo acao="mudar de tela" aoCancelar={() => definirDestino(undefined)}
            aoDescartar={() => {
              definirDestino(undefined);
              mudarDeTela(destino);
            }} />
        )}
        {incompleta && (
          <Dialogo titulo="O backup não leva todos os estudos" aoCancelar={() => definirIncompleta(undefined)}
            acoes={[{ texto: 'Fazer backup sem eles', aoEscolher: () => void entregarBackup(incompleta) }]}>
            <p>
              Esta versão do app não consegue ler por inteiro{' '}
              {incompleta.deFora.length === 1 ? 'este estudo, que fica' : 'estes estudos, que ficam'} de fora do backup:
            </p>
            <ul>{incompleta.deFora.map((nome, i) => <li key={i}>{nome}</li>)}</ul>
            <p>
              Nada muda neles: continuam só neste aparelho. Podem ter sido gravados por uma versão mais nova do app ou
              estar danificados. Feche todas as janelas do app, abra-o de novo para atualizar e refaça o backup.
            </p>
          </Dialogo>
        )}
        {descartando && (
          <Dialogo titulo="Descartar a edição não gravada" aoCancelar={() => definirDescartando(undefined)}
            acoes={[{
              texto: 'Descartar', perigo: true,
              aoEscolher: () => {
                salvamento.dispensar(descartando.id);
                definirDescartando(undefined);
              },
            }]}>
            <p>Descartar a edição de “{descartando.nome}” que não chegou a ser gravada? Não há como desfazer.</p>
          </Dialogo>
        )}
        {trocando && (
          <Dialogo titulo={`Abrir a versão salva de “${trocando.nome}”`} aoCancelar={() => definirTrocando(undefined)}
            acoes={[{
              texto: 'Abrir a versão salva', perigo: true,
              aoEscolher: () => {
                definirTrocando(undefined);
                definirTela('estudo');
                oUsuario(aberto.abrirSalva(trocando.id));
              },
            }]}>
            <p>Perde-se o que foi feito nesta janela e não está na versão salva, sem como desfazer. As duas diferem em:</p>
            <ul>{trocando.perdas.map((p) => <li key={p}>{p}</li>)}</ul>
            <p>Para ficar com as duas, cancele e escolha “Guardar a minha como cópia”.</p>
          </Dialogo>
        )}
        {salvamento.falhas.map((f) => (
          <div className="alerta" role="alert" key={f.id}>
            Não salvo: “{f.nome}”. {f.mensagem}
            {f.copiavel && <button type="button" onClick={() => void salvamento.gravarComoCopia(f)}>Gravar como cópia</button>}
            {f.acao === 'descartar' && <button type="button" onClick={() => definirDescartando(f)}>Descartar a edição</button>}
            {f.acao === 'conflito' && (
              <>
                <button type="button" onClick={() => oUsuario(aberto.guardarComoCopia(f.id))}>Guardar a minha como cópia</button>
                <button type="button" onClick={() => oUsuario(compararComSalva(f))}>Abrir a versão salva</button>
              </>
            )}
            {f.acao === 'fechar' && <button type="button" onClick={() => salvamento.dispensar(f.id)}>Fechar</button>}
            {!f.acao && <button type="button" onClick={salvamento.tentarDeNovo}>Tentar novamente</button>}
          </div>
        ))}
        {/* Sobre a página: quem tocou num botão lá embaixo também vê. */}
        <div className="flutuantes">
          {erro && (
            <div className="alerta" role="alert">
              {erro}
              <button type="button" onClick={() => definirErro('')}>Fechar</button>
            </div>
          )}
          {baixado && (
            <div className="aviso" role="status">
              <span>{baixado}</span>
              <button type="button" onClick={() => definirBaixado('')}>Fechar</button>
            </div>
          )}
        </div>
        {[cabos.erro, fabrica.erro, erroLembrete].filter(Boolean).map((mensagem, i) => (
          <div className="alerta" role="alert" key={i}>{mensagem}</div>
        ))}
        {lembrar && (
          <div className="lembrete" role="status">
            Há mais de 30 dias sem backup. Limpar o navegador apaga os estudos.
            <button type="button" onClick={() => void fazerBackup()}>Fazer backup agora</button>
          </div>
        )}
        {/* Já se pediu outro estudo: o que se digitasse neste não ficaria em lugar nenhum. */}
        {tela === 'estudo' && aberto.abrindo && <p className="abrindo" role="status">Abrindo…</p>}
        {tela === 'estudo' && <fieldset className="tela" disabled={aberto.abrindo}>{editor()}</fieldset>}
        {tela === 'estudos' && lista}
        {tela === 'catalogo' && <AbaCatalogo cabos={catalogo ?? []} aoRestaurar={fabrica.restaurados} salvamento={salvamento} />}
        {tela === 'config' && <AbaConfiguracoes key={importacoes} salvamento={salvamento} />}
      </main>
    </div>
  );
}
