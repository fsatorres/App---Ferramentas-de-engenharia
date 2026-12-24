import type { Estudo } from '../estudos/tipos';

// O que há no aparelho e a importação encontraria: cada estudo local ao lado do que veio com o mesmo id.
export type Par = { local: Estudo; doArquivo: Estudo };

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const idade = ({ local, doArquivo }: Par) => Date.parse(local.alteradoEm) - Date.parse(doArquivo.alteradoEm);

const PREENCHIVEIS: [string, (e: Estudo) => string][] = [
  ['cliente', (e) => e.cliente], ['ART', (e) => e.art],
  ['objetivo', (e) => e.textos.objetivo], ['conclusão', (e) => e.textos.conclusao],
];

export function ResumoDoEstudo({ local, doArquivo }: Par) {
  const diferenca = idade({ local, doArquivo });
  const revisoes = local.emissoes.map((x) => x.revisao);
  const uma = revisoes.length === 1;
  const trocados = PREENCHIVEIS
    .filter(([, ler]) => ler(local).trim() && ler(local) !== ler(doArquivo))
    .map(([nome]) => nome);
  const [aqui, la] = [local.cenarios.length, doArquivo.cenarios.length];
  return (
    <>
      <p>Estudo do arquivo: “{doArquivo.nome}”.</p>
      <p>
        Última alteração: neste aparelho, {quando(local.alteradoEm)}; no arquivo, {quando(doArquivo.alteradoEm)}.{' '}
        <strong>
          {diferenca > 0 ? 'O deste aparelho é o mais recente.'
            : diferenca < 0 ? 'O do arquivo é o mais recente.' : 'As duas datas são iguais.'}
        </strong>
      </p>
      {revisoes.length > 0 && (
        <p className="aviso">
          O deste aparelho tem {uma ? 'revisão emitida' : 'revisões emitidas'} ({revisoes.join(', ')}): o registro{' '}
          {uma ? 'dela' : 'delas'} é mantido, também ao substituir.
        </p>
      )}
      {aqui > la && (
        <p className="aviso">
          O deste aparelho tem {aqui} cenários, e o do arquivo, {la}: ao substituir, ficam os do arquivo.
        </p>
      )}
      {trocados.length > 0 && (
        <p className="aviso">
          {trocados.length === 1 ? 'Preenchido aqui e diferente' : 'Preenchidos aqui e diferentes'} no arquivo:{' '}
          {trocados.join(', ')}. Ao substituir, {trocados.length === 1 ? 'é trocado' : 'são trocados'}.
        </p>
      )}
    </>
  );
}

export function ResumoDoBackup({ pares }: { pares: Par[] }) {
  if (pares.length === 0) return null;
  const maisNovos = pares.filter((p) => idade(p) > 0).length;
  const emitidos = pares.filter((p) => p.local.emissoes.length > 0).length;
  return (
    <>
      <p>
        {pares.length === 1 ? '1 estudo do arquivo já existe' : `${pares.length} estudos do arquivo já existem`}{' '}
        neste aparelho.
      </p>
      <p className={maisNovos ? 'aviso' : undefined}>Mais recentes aqui do que no arquivo: {maisNovos}.</p>
      <p>Com revisões emitidas aqui: {emitidos}{emitidos > 0 && ' (o registro delas é mantido)'}.</p>
    </>
  );
}
