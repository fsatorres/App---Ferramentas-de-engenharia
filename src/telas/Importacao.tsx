import { useState } from 'react';
import { createPortal } from 'react-dom';
import { chaveCabo } from '../catalogo/csv';
import { cabosDeFabricaAssentados } from '../catalogo/fabrica';
import { conferirSubstituicao, importar, lerArquivo, type Conflito } from '../estudos/arquivo';
import { banco } from '../estudos/banco';
import { legivel, lerPerfil } from '../estudos/estudos';
import type { Conteudo } from '../estudos/tipos';
import { cabosDiferem } from '../nucleo/cabos';
import type { Cabo } from '../nucleo/tipos';
import { mensagemDe } from './arquivos';
import { Arquivo } from './Campo';
import { Dialogo } from './Dialogo';
import { lerPendentes } from './pendentes';
import { esquecerPerfilPendente } from './perfilPendente';
import { ResumoDoBackup, ResumoDoEstudo, type CabosEmConflito, type Par } from './ResumoConflito';
import type { EstudoAberto } from './useEstudoAberto';

// `pares`: só os que se conseguem ler. `impedimentos`: por que não se pode substituir, um por estudo local que a troca estragaria.
type Pendencia = { conteudo: Conteudo; pares: Par[]; impedimentos: string[] } & CabosEmConflito;

function impedimentoDe({ local, doArquivo }: Par): string[] {
  try {
    conferirSubstituicao(local, doArquivo);
    return [];
  } catch (e) {
    return [mensagemDe(e)];
  }
}

// Os cabos do arquivo que pedem decisão. Os de fábrica estão em todo aparelho: idênticos não contam, e o que
// só seria acrescentado também não.
async function cabosEmConflito(doArquivo: Cabo[]): Promise<CabosEmConflito> {
  const locais = await banco.cabos.toArray();
  const porChave = new Map(locais.map((c) => [chaveCabo(c), c]));
  // Como na importação: chave repetida no arquivo vale uma vez, a última.
  const cabos = [...new Map(doArquivo.map((c) => [chaveCabo(c), c])).values()];
  const diferentes = cabos.filter((c) => {
    const local = porChave.get(chaveCabo(c));
    return local && cabosDiferem(local, c);
  });
  // Mesmo id com outra chave: "Substituir" troca o daqui, se ele não for o par de outro cabo do arquivo.
  const usados = new Set(cabos.map((c) => porChave.get(chaveCabo(c))?.id));
  const ids = new Set(locais.map((c) => c.id));
  const alterados = cabos.filter((c) => !porChave.has(chaveCabo(c)) && ids.has(c.id) && !usados.has(c.id)).length;
  return { diferentes, alterados };
}

// Há algo no aparelho que a importação poderia trocar ou duplicar?
async function conflitoCom(conteudo: Conteudo): Promise<Pendencia | null> {
  const doArquivo = conteudo.tipo === 'estudo' ? [conteudo.estudo] : conteudo.estudos;
  const locais = await banco.estudos.bulkGet(doArquivo.map((e) => e.id));
  const coincidentes = doArquivo.flatMap((e, i) => {
    const local = locais[i];
    return local ? [{ local, doArquivo: e }] : [];
  });
  const impedimentos = coincidentes.flatMap(impedimentoDe);
  const pares = coincidentes.filter((p) => legivel(p.local));
  if (conteudo.tipo === 'estudo') {
    return coincidentes.length ? { conteudo, pares, impedimentos, diferentes: [], alterados: 0 } : null;
  }

  const pendencia = { conteudo, pares, impedimentos, ...await cabosEmConflito(conteudo.cabos) };
  if (coincidentes.length || pendencia.diferentes.length || pendencia.alterados) return pendencia;

  const local = await lerPerfil();
  const preenchido = (p: typeof local) => Boolean(p.responsavel || p.registro || p.logotipo);
  const outro = preenchido(local) && preenchido(conteudo.perfil)
    && JSON.stringify(local) !== JSON.stringify(conteudo.perfil);
  return outro ? pendencia : null;
}

// Os estudos do arquivo com uma edição guardada neste aparelho: substituir a descarta.
function editadosSemGravar(c: Conteudo): string[] {
  const ids = new Set((c.tipo === 'estudo' ? [c.estudo] : c.estudos).map((e) => e.id));
  return lerPendentes().filter((p) => ids.has(p.id)).map((p) => `“${p.nome}”`);
}

const naoDuplicados = (quantos: number) => {
  if (quantos === 0) return '';
  return quantos === 1
    ? ' 1 estudo idêntico ao deste aparelho não foi duplicado.'
    : ` ${quantos} estudos idênticos aos deste aparelho não foram duplicados.`;
};

type Props = {
  aberto: EstudoAberto;
  aoImportar: () => void; // um estudo entrou: mostrar o editor
  aoGravar: () => void; // os dados do aparelho mudaram
};

export function Importacao({ aberto, aoImportar, aoGravar }: Props) {
  const [erro, definirErro] = useState('');
  const [feito, definirFeito] = useState('');
  const [aguardando, definirAguardando] = useState(false);
  const [pendente, definirPendente] = useState<Pendencia>();

  async function gravar(c: Conteudo, conflito: Conflito) {
    definirPendente(undefined);
    let antes: Set<string>;
    let ignorados: number;
    try {
      await aberto.salvamento.descarregar();
      antes = new Set(await banco.estudos.toCollection().primaryKeys());
      ({ ignorados } = await importar(c, conflito, lerPendentes().length > 0));
    } catch (e) {
      definirErro(`A importação falhou e nada foi alterado. ${mensagemDe(e)}`);
      return;
    }
    if (c.tipo === 'backup' && conflito === 'substituir') esquecerPerfilPendente();
    aoGravar();
    // Nada entrou: fica-se onde se está, com o aviso à vista.
    if (c.tipo === 'estudo' && ignorados > 0) {
      return definirFeito('O estudo é idêntico ao deste aparelho e não foi duplicado.');
    }
    try {
      // Uma versão local que não pôde ser gravada não vale mais que a que acabou de entrar.
      const doArquivo = c.tipo === 'estudo' ? [c.estudo] : c.estudos;
      if (conflito === 'substituir') doArquivo.forEach((e) => aberto.salvamento.descartar(e.id));
      const novo = (await banco.estudos.toCollection().primaryKeys()).find((id) => !antes.has(id));
      if (c.tipo === 'estudo') {
        await aberto.recarregar(novo ?? c.estudo.id);
        aoImportar();
      } else {
        if (aberto.estudo) await aberto.recarregar(aberto.estudo.id);
        definirFeito(`Backup importado.${naoDuplicados(ignorados)}`);
      }
    } catch (e) {
      definirErro(`O arquivo foi importado, mas a tela não pôde ser atualizada; recarregue o app. ${mensagemDe(e)}`);
    }
  }

  async function escolher(arquivo: File) {
    definirErro('');
    definirFeito('');
    try {
      const lido = lerArquivo(await arquivo.text());
      if (!lido.ok) return definirErro(lido.mensagem);
      // O que está na tela vai para o banco antes de comparar.
      await aberto.salvamento.descarregar();
      // Na primeira abertura os cabos de fábrica podem estar chegando: a pergunta se faz depois deles.
      if (lido.conteudo.tipo === 'backup') {
        definirAguardando(true);
        await cabosDeFabricaAssentados();
        definirAguardando(false);
      }
      const conflito = await conflitoCom(lido.conteudo);
      if (conflito) definirPendente(conflito);
      else await gravar(lido.conteudo, 'manter-ambos');
    } catch (e) {
      definirErro(mensagemDe(e));
    }
  }

  const backup = pendente?.conteudo.tipo === 'backup';
  const comEdicaoGuardada = pendente ? editadosSemGravar(pendente.conteudo) : [];

  return (
    <>
      <Arquivo rotulo="Importar arquivo" aceita=".json,application/json,text/plain" aoEscolher={escolher} />
      {erro && <p className="alerta" role="alert">{erro}</p>}
      {aguardando && <p className="ajuda" role="status">Aguardando os cabos de fábrica…</p>}
      {feito && <p className="ajuda" role="status">{feito}</p>}
      {/* Fora da barra presa ao topo: o diálogo cobre a tela inteira. */}
      {pendente && createPortal(
        <Dialogo
          titulo={backup ? 'O backup coincide com dados deste aparelho' : 'Este estudo já existe neste aparelho'}
          aoCancelar={() => definirPendente(undefined)}
          acoes={[
            { texto: 'Manter ambos', aoEscolher: () => void gravar(pendente.conteudo, 'manter-ambos') },
            {
              texto: 'Substituir', perigo: true, desativada: pendente.impedimentos.length > 0,
              aoEscolher: () => void gravar(pendente.conteudo, 'substituir'),
            },
          ]}
        >
          {backup ? <ResumoDoBackup {...pendente} /> : pendente.pares[0] && <ResumoDoEstudo {...pendente.pares[0]} />}
          {pendente.impedimentos.map((motivo, i) => <p className="aviso" key={i}>Não dá para substituir. {motivo}</p>)}
          <p>
            <strong>Substituir:</strong> o que está neste aparelho é trocado pelo que está no arquivo, mesmo que o
            daqui seja mais recente. As revisões já emitidas aqui continuam registradas.
            {backup && ' Os cabos coincidentes, o perfil profissional e o último limite usado também são substituídos.'}
          </p>
          {comEdicaoGuardada.length > 0 && (
            <p className="aviso">
              Com “Substituir”, vai junto a edição guardada que não chegou a ser gravada: {comEdicaoGuardada.join(', ')}.
            </p>
          )}
          <p>
            <strong>Manter ambos:</strong> nada do aparelho muda. Estudo que já existe entra como “(cópia)”; o
            idêntico não é duplicado.{backup && ' Cabos já cadastrados e o perfil atual são mantidos.'}
          </p>
        </Dialogo>,
        document.body,
      )}
    </>
  );
}
