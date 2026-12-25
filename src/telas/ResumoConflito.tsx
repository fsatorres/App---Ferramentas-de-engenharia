import type { Estudo } from '../estudos/tipos';
import type { Cabo } from '../nucleo/tipos';

// O que há no aparelho e a importação encontraria: cada estudo local ao lado do que veio com o mesmo id.
export type Par = { local: Estudo; doArquivo: Estudo };

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const idade = ({ local, doArquivo }: Par) => Date.parse(local.alteradoEm) - Date.parse(doArquivo.alteradoEm);

const PREENCHIVEIS: [string, (e: Estudo) => string][] = [
  ['cliente', (e) => e.cliente], ['ART', (e) => e.art],
  ['objetivo', (e) => e.textos.objetivo], ['conclusão', (e) => e.textos.conclusao],
];

// O que mais se perde ao trocar por um arquivo com menos.
function contar(e: Estudo): { quantos: number; texto: string } {
  const [quantos, um, varios] = e.modulo === 'quadros'
    ? [e.projeto.circuitos.length, 'circuito', 'circuitos'] as const : [e.cenarios.length, 'cenário', 'cenários'] as const;
  return { quantos, texto: `${quantos} ${quantos === 1 ? um : varios}` };
}

export function ResumoDoEstudo({ local, doArquivo }: Par) {
  const diferenca = idade({ local, doArquivo });
  const revisoes = local.emissoes.map((x) => x.revisao);
  const uma = revisoes.length === 1;
  const trocados = PREENCHIVEIS
    .filter(([, ler]) => ler(local).trim() && ler(local) !== ler(doArquivo))
    .map(([nome]) => nome);
  const [aqui, la] = [contar(local), contar(doArquivo)];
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
      {local.modulo === doArquivo.modulo && aqui.quantos > la.quantos && (
        <p className="aviso">
          O deste aparelho tem {aqui.texto}, e o do arquivo, {la.quantos}: ao substituir, ficam os do arquivo.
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

export type CabosEmConflito = {
  diferentes: Cabo[]; // mesma chave nos dois lados, com valores diferentes
  alterados: number; // mesmo id, mas outra origem, material, isolação, arranjo ou seção
};

const NOMEADOS = 5;

export function ResumoDoBackup({ pares, diferentes, alterados }: { pares: Par[] } & CabosEmConflito) {
  return (
    <>
      {pares.length > 0 && <EstudosDoBackup pares={pares} />}
      {diferentes.length > 0 && <CabosDiferentes cabos={diferentes} />}
      {alterados > 0 && (
        <p className="aviso">
          {alterados === 1 ? '1 cabo do arquivo e o correspondente deste aparelho'
            : `${alterados} cabos do arquivo e os correspondentes deste aparelho`} diferem em origem, material,
          isolação, arranjo ou seção. “Manter ambos” {alterados === 1 ? 'o' : 'os'} acrescenta, sem
          mexer {alterados === 1 ? 'no' : 'nos'} daqui; “Substituir” troca {alterados === 1 ? 'o' : 'os'} daqui
          {alterados === 1 ? ' por ele' : ' por eles'}.
        </p>
      )}
    </>
  );
}

function CabosDiferentes({ cabos }: { cabos: Cabo[] }) {
  const um = cabos.length === 1;
  return (
    <div className="aviso">
      <p>
        {um ? '1 cabo do arquivo tem' : `${cabos.length} cabos do arquivo têm`} valores diferentes dos deste
        aparelho:
      </p>
      <ul>
        {cabos.slice(0, NOMEADOS).map((c) => <li key={c.id}>{c.nome} ({c.arranjo})</li>)}
        {cabos.length > NOMEADOS && <li>e mais {cabos.length - NOMEADOS}</li>}
      </ul>
      <p>
        <strong>
          “Manter ambos” conserva os valores deste aparelho {um ? 'nesse cabo' : 'nesses cabos'} e não traz os do
          arquivo; “Substituir” usa os do arquivo.
        </strong>
      </p>
    </div>
  );
}

function EstudosDoBackup({ pares }: { pares: Par[] }) {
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
