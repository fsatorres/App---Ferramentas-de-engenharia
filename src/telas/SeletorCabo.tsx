import { chaveCabo } from '../catalogo/csv';
import { formatar, lerNumero, paraCampo } from '../nucleo/numeros';
import type { Cabo } from '../nucleo/tipos';
import { Campo, Selecao } from './Campo';
import { camposDoCabo, ID_MANUAL, SEM_CABO, type Campos } from './campos';

type Props = {
  campos: Campos;
  catalogo: Cabo[];
  erros: Record<string, string>;
  aoMudar: (mudanca: Campos) => void;
};

export const nomeMaterial = (m: string) => (m === 'aluminio' ? 'alumínio' : 'cobre');

const distintos = (valores: string[]) => [...new Set(valores)];

// O cabo do catálogo que corresponde à cópia do estudo, se os valores dele mudaram.
function atualizado(copia: Cabo | null, catalogo: Cabo[]): Cabo | undefined {
  if (!copia) return undefined;
  const atual = catalogo.find((c) => c.id === copia.id) ?? catalogo.find((c) => chaveCabo(c) === chaveCabo(copia));
  const mudou = atual && (['material', 'secao', 'r', 'x', 'tempRef'] as const).some((k) => atual[k] !== copia[k]);
  return mudou ? atual : undefined;
}

export function SeletorCabo({ campos, catalogo, erros, aoMudar }: Props) {
  const manual = (campos.caboModo || (catalogo.length ? 'catalogo' : 'manual')) === 'manual';
  const cc = campos.sistema === 'cc';

  if (manual) {
    // Ao digitar, o cabo passa a ser "informado à mão".
    const informar = (mudanca: Campos) => aoMudar({ caboModo: 'manual', caboId: ID_MANUAL, ...mudanca });
    return (
      <>
        {catalogo.length === 0 ? (
          <p className="ajuda">Catálogo vazio: informe os dados do cabo ou importe em “Cabos”.</p>
        ) : (
          <button type="button" onClick={() => aoMudar({ ...SEM_CABO, caboModo: 'catalogo', origem: '', arranjo: '' })}>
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

  // O cabo copiado no estudo aparece mesmo que o catálogo deste aparelho não o tenha.
  const escolhido = copiaDoCabo(campos);
  const opcoes = escolhido && !catalogo.some((c) => c.id === escolhido.id) ? [...catalogo, escolhido] : catalogo;
  const daOrigem = opcoes.filter((c) => c.origem === campos.origem);
  const doArranjo = daOrigem.filter((c) => c.arranjo === campos.arranjo);
  const novo = atualizado(escolhido, catalogo);
  const erroCabo = erros.secao || erros.r;

  return (
    <>
      <div className="grade larga">
        <Selecao rotulo="Origem" valor={campos.origem}
          aoMudar={(origem) => aoMudar({ ...SEM_CABO, caboModo: 'catalogo', origem, arranjo: '' })}
          opcoes={[['', 'Escolha…'], ...distintos(opcoes.map((c) => c.origem)).map((o): [string, string] => [o, o])]} />
        <Selecao rotulo="Arranjo" valor={campos.arranjo} disabled={!campos.origem}
          aoMudar={(arranjo) => aoMudar({ ...SEM_CABO, caboModo: 'catalogo', arranjo })}
          opcoes={[['', 'Escolha…'], ...distintos(daOrigem.map((c) => c.arranjo)).map((a): [string, string] => [a, a])]} />
      </div>
      <Selecao rotulo="Seção" valor={campos.caboId} disabled={!campos.arranjo} erro={campos.caboId ? undefined : erroCabo}
        aoMudar={(id) => {
          const cabo = opcoes.find((c) => c.id === id);
          aoMudar(cabo ? { ...camposDoCabo(cabo), caboModo: 'catalogo' } : SEM_CABO);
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
          O catálogo tem valores diferentes para este cabo. O estudo mantém os que foram copiados.
          <button type="button" onClick={() => aoMudar(camposDoCabo(novo))}>Atualizar e recalcular</button>
        </div>
      )}
      <button type="button" onClick={() => aoMudar({
        caboModo: 'manual', caboId: ID_MANUAL,
        // Os valores deixam de ser os do catálogo quando editados à mão.
        ...(escolhido ? { origem: '', arranjo: '', isolacao: '', caboNome: '', fonte: '' } : {}),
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
