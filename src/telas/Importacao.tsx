import { useState } from 'react';
import { chaveCabo } from '../catalogo/csv';
import { importar, lerArquivo } from '../estudos/arquivo';
import { banco } from '../estudos/banco';
import { lerPerfil } from '../estudos/estudos';
import type { Conteudo } from '../estudos/tipos';
import { mensagemDe } from './arquivos';
import { Arquivo } from './Campo';
import { Dialogo } from './Dialogo';
import { esquecerPerfilPendente } from './perfilPendente';
import type { EstudoAberto } from './useEstudoAberto';

type Conflito = 'substituir' | 'manter-ambos';

// Há algo no aparelho que a importação poderia trocar ou duplicar?
async function haConflito(c: Conteudo): Promise<boolean> {
  const estudos = c.tipo === 'estudo' ? [c.estudo] : c.estudos;
  if ((await banco.estudos.bulkGet(estudos.map((e) => e.id))).some(Boolean)) return true;
  if (c.tipo === 'estudo') return false;

  const locais = await banco.cabos.toArray();
  const ids = new Set(locais.map((l) => l.id));
  const chaves = new Set(locais.map(chaveCabo));
  if (c.cabos.some((n) => ids.has(n.id) || chaves.has(chaveCabo(n)))) return true;

  const local = await lerPerfil();
  const preenchido = (p: typeof local) => Boolean(p.responsavel || p.registro || p.logotipo);
  return preenchido(local) && preenchido(c.perfil) && JSON.stringify(local) !== JSON.stringify(c.perfil);
}

type Props = {
  aberto: EstudoAberto;
  aoImportar: () => void; // um estudo entrou: mostrar o editor
  aoGravar: () => void; // os dados do aparelho mudaram
};

export function Importacao({ aberto, aoImportar, aoGravar }: Props) {
  const [erro, definirErro] = useState('');
  const [feito, definirFeito] = useState('');
  const [pendente, definirPendente] = useState<Conteudo>();

  async function gravar(c: Conteudo, conflito: Conflito) {
    definirPendente(undefined);
    let antes: Set<string>;
    try {
      await aberto.salvamento.descarregar();
      antes = new Set(await banco.estudos.toCollection().primaryKeys());
      await importar(c, conflito);
    } catch (e) {
      definirErro(`A importação falhou e nada foi alterado. ${mensagemDe(e)}`);
      return;
    }
    if (c.tipo === 'backup' && conflito === 'substituir') esquecerPerfilPendente();
    aoGravar();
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
        definirFeito('Backup importado.');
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
      if (await haConflito(lido.conteudo)) definirPendente(lido.conteudo);
      else await gravar(lido.conteudo, 'manter-ambos');
    } catch (e) {
      definirErro(mensagemDe(e));
    }
  }

  const backup = pendente?.tipo === 'backup';

  return (
    <>
      <Arquivo rotulo="Importar arquivo" aceita=".json,application/json,text/plain" aoEscolher={escolher} />
      {erro && <p className="alerta" role="alert">{erro}</p>}
      {feito && <p className="ajuda" role="status">{feito}</p>}
      {pendente && (
        <Dialogo
          titulo={backup ? 'O backup coincide com dados deste aparelho' : 'Este estudo já existe neste aparelho'}
          aoCancelar={() => definirPendente(undefined)}
          acoes={[
            { texto: 'Manter ambos', aoEscolher: () => void gravar(pendente, 'manter-ambos') },
            { texto: 'Substituir', perigo: true, aoEscolher: () => void gravar(pendente, 'substituir') },
          ]}
        >
          {pendente.tipo === 'estudo' && <p>Estudo do arquivo: “{pendente.estudo.nome}”.</p>}
          <p>
            <strong>Substituir:</strong> o que está neste aparelho é trocado pelo que está no arquivo, mesmo que o
            daqui seja mais recente.{backup && ' Os cabos coincidentes e o perfil profissional também são substituídos.'}
          </p>
          <p>
            <strong>Manter ambos:</strong> nada do aparelho muda. Estudo que já existe entra como “(cópia)”.
            {backup && ' Cabos já cadastrados e o perfil atual são mantidos.'}
          </p>
        </Dialogo>
      )}
    </>
  );
}
