import { chaveCabo } from '../catalogo/csv';
import { cabosDiferem } from '../nucleo/cabos';
import { formatar, lerNumero, paraCampo } from '../nucleo/numeros';
import type { Cabo } from '../nucleo/tipos';
import { Campo, Selecao } from './Campo';
import { escolhaDoCabo, filtrosPadrao, ID_MANUAL, SEM_CABO, type Campos } from './campos';

type Props = {
  campos: Campos;
  catalogo: Cabo[];
  carregando: boolean;
  erros: Record<string, string>;
  aoMudar: (mudanca: Campos) => void;
};

export const nomeMaterial = (m: string) => (m === 'aluminio' ? 'alumínio' : 'cobre');

const distintos = (valores: string[]) => [...new Set(valores)];

const ordem = new Intl.Collator('pt-BR');

// O cabo do catálogo que corresponde à cópia do estudo, se os valores dele mudaram.
function atualizado(copia: Cabo | null, catalogo: Cabo[]): Cabo | undefined {
  if (!copia) return undefined;
  const atual = catalogo.find((c) => c.id === copia.id) ?? catalogo.find((c) => chaveCabo(c) === chaveCabo(copia));
  const mudou = atual && cabosDiferem(atual, copia);
  return mudou ? atual : undefined;
}

// Origem e arranjo: a família do cabo. Nos quadros, é só o que se escolhe: a seção é do cálculo.
export function SeletorFamilia({ origem, origens, aoMudarOrigem, arranjo, arranjos, aoMudarArranjo, erro }: {
  origem: string; origens: string[]; aoMudarOrigem: (origem: string) => void;
  arranjo: string; arranjos: [string, string][]; aoMudarArranjo: (arranjo: string) => void; erro?: string;
}) {
  return (
    <div className="grade larga">
      <Selecao rotulo="Origem" valor={origem} erro={erro} aoMudar={aoMudarOrigem}
        opcoes={[['', 'Escolha…'], ...origens.map((o): [string, string] => [o, o])]} />
      <Selecao rotulo="Arranjo" valor={arranjo} disabled={!origem} opcoes={arranjos} aoMudar={aoMudarArranjo} />
    </div>
  );
}

export function SeletorCabo({ campos, catalogo, carregando, erros, aoMudar }: Props) {
  const manual = (campos.caboModo || (catalogo.length ? 'catalogo' : 'manual')) === 'manual';
  const cc = campos.sistema === 'cc';

  if (manual) {
    // Ao digitar, o cabo passa a ser "informado à mão".
    const informar = (mudanca: Campos) => aoMudar({ caboModo: 'manual', caboId: ID_MANUAL, ...mudanca });
    return (
      <>
        {catalogo.length === 0 ? (
          <p className="ajuda">
            {carregando
              ? 'Carregando os cabos de fábrica… Se preferir, informe os dados do cabo à mão.'
              : 'Catálogo vazio: informe os dados do cabo ou importe em “Cabos”.'}
          </p>
        ) : (
          <button type="button" onClick={() => aoMudar({ caboModo: 'catalogo', ...filtrosPadrao(campos.sistema) })}>
            Escolher no catálogo
          </button>
        )}
        <div className="grade">
          <Selecao rotulo="Material" valor={campos.material} aoMudar={(material) => informar({ material })}
            opcoes={[['cobre', 'Cobre'], ['aluminio', 'Alumínio']]} />
          <Campo rotulo="Seção" unidade="mm²" numerico valor={campos.secao} erro={erros.secao}
            aoMudar={(secao) => informar({ secao })} />
          <Campo rotulo="Resistência (R)" unidade="Ω/km" numerico valor={campos.r} erro={erros.r}
            aoMudar={(r) => informar({ r })} />
          {!cc && (
            <Campo rotulo="Reatância (X)" unidade="Ω/km" numerico valor={campos.x} erro={erros.x}
              aoMudar={(x) => informar({ x })} />
          )}
          <Campo rotulo="Temperatura de referência" unidade="°C" numerico valor={campos.tempRef} erro={erros.tempRef}
            aoMudar={(tempRef) => informar({ tempRef })} />
        </div>
        <Campo rotulo="Fonte dos dados do cabo" valor={campos.fonte} aoMudar={(fonte) => informar({ fonte })} />
      </>
    );
  }

  // Com um cabo escolhido, tudo o que se mostra é a cópia do estudo, mesmo que o catálogo tenha
  // mudado ou perdido esse cabo; sem cabo, valem os filtros.
  const temCabo = campos.caboId !== '' && campos.caboId !== ID_MANUAL;
  const escolhido = copiaDoCabo(campos);
  const chave = escolhido && chaveCabo(escolhido);
  const opcoes = escolhido
    ? [...catalogo.filter((c) => c.id !== escolhido.id && chaveCabo(c) !== chave), escolhido]
      .sort((a, b) => ordem.compare(a.origem, b.origem) || ordem.compare(a.arranjo, b.arranjo) || a.secao - b.secao)
    : catalogo;
  // Um filtro sem cabos (o padrão de um estudo novo, antes de eles chegarem) fica em "Escolha…".
  const origem = temCabo ? campos.origem
    : opcoes.some((c) => c.origem === campos.filtroOrigem) ? campos.filtroOrigem : '';
  const daOrigem = opcoes.filter((c) => c.origem === origem);
  const arranjo = temCabo ? campos.arranjo
    : daOrigem.some((c) => c.arranjo === campos.filtroArranjo) ? campos.filtroArranjo : '';
  const doArranjo = daOrigem.filter((c) => c.arranjo === arranjo);
  const novo = atualizado(escolhido, catalogo);

  // Trocar um filtro desfaz a escolha; o que foi digitado à mão permanece.
  const filtrar = (filtroOrigem: string, filtroArranjo: string) => aoMudar({
    caboModo: 'catalogo', filtroOrigem, filtroArranjo, ...(temCabo ? { ...SEM_CABO, origem: '', arranjo: '' } : {}),
  });

  return (
    <>
      <SeletorFamilia
        origem={origem} origens={distintos(opcoes.map((c) => c.origem))} aoMudarOrigem={(o) => filtrar(o, '')}
        arranjo={arranjo} aoMudarArranjo={(a) => filtrar(origem, a)}
        arranjos={[['', 'Escolha…'], ...distintos(daOrigem.map((c) => c.arranjo)).map((a): [string, string] => [a, a])]}
      />
      <Selecao rotulo="Seção" valor={temCabo ? campos.caboId : ''} disabled={!arranjo}
        erro={temCabo ? erros.secao || erros.r || erros.x || erros.tempRef : undefined}
        aoMudar={(id) => {
          const cabo = opcoes.find((c) => c.id === id);
          if (!cabo) return filtrar(origem, arranjo);
          aoMudar(escolhaDoCabo(cabo));
        }}
        opcoes={[['', 'Escolha…'], ...doArranjo.map((c): [string, string] =>
          [c.id, `${paraCampo(c.secao)} mm² · ${nomeMaterial(c.material)}, ${c.isolacao} · ${c.nome}`])]} />
      {escolhido && (
        <p className="ajuda">
          R = {formatar(escolhido.r, 4)} Ω/km a {paraCampo(escolhido.tempRef)} °C · X = {formatar(escolhido.x, 4)} Ω/km
          · Fonte: {escolhido.fonte || 'não informada'}
        </p>
      )}
      {novo && (
        <div className="aviso" role="status">
          Este cabo foi alterado no catálogo. O estudo mantém a própria cópia, mostrada acima.
          <button type="button" onClick={() => aoMudar(escolhaDoCabo(novo))}>Atualizar e recalcular</button>
        </div>
      )}
      <button type="button" onClick={() => aoMudar({
        caboModo: 'manual', caboId: ID_MANUAL,
        // Nada que veio do catálogo ou dos filtros acompanha um cabo informado à mão.
        origem: '', arranjo: '', isolacao: '', filtroOrigem: '', filtroArranjo: '',
        ...(temCabo ? { caboNome: '', fonte: '' } : {}),
      })}>
        Informar R e X à mão
      </button>
    </>
  );
}

// A cópia do cabo escolhido, lida dos campos mesmo com o resto do formulário incompleto.
function copiaDoCabo(c: Campos): Cabo | null {
  if (!c.caboId || c.caboId === ID_MANUAL) return null;
  const [secao, r, tempRef, x] = [c.secao, c.r, c.tempRef, c.x].map((t) => lerNumero(t));
  if (secao === null || r === null || tempRef === null || x === null) return null;
  return {
    id: c.caboId, nome: c.caboNome, origem: c.origem, material: c.material === 'aluminio' ? 'aluminio' : 'cobre',
    isolacao: c.isolacao, arranjo: c.arranjo, secao, r, tempRef, x, fonte: c.fonte,
  };
}
