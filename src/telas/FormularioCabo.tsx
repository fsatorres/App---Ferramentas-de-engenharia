import { useState } from 'react';
import { salvarCabo } from '../catalogo/catalogo';
import { lerNumero, paraCampo } from '../nucleo/numeros';
import type { Cabo } from '../nucleo/tipos';
import { mensagemDe } from './arquivos';
import { Campo, Selecao } from './Campo';
import { useRascunho } from './pendencias';
import { pedirPersistencia } from './preferencias';

const TEXTOS = [['nome', 'Nome'], ['origem', 'Origem'], ['isolacao', 'Isolação'], ['arranjo', 'Arranjo'], ['fonte', 'Fonte']] as const;
type Regra = [nome: 'secao' | 'r' | 'tempRef' | 'x', rotulo: string, unidade: string, aceita: (n: number) => boolean, exigencia: string];
const NUMEROS: Regra[] = [
  ['secao', 'Seção', 'mm²', (n) => n > 0, 'maior que zero'],
  ['r', 'Resistência (R)', 'Ω/km', (n) => n > 0, 'maior que zero'],
  ['tempRef', 'Temperatura de referência', '°C', () => true, ''],
  ['x', 'Reatância (X)', 'Ω/km', (n) => n >= 0, 'zero ou maior'],
];

export function FormularioCabo({ cabo, aoFechar }: { cabo: Cabo | null; aoFechar: (salvo?: Cabo) => void }) {
  const [id] = useState(() => cabo?.id ?? crypto.randomUUID());
  const [inicial] = useState<Record<string, string>>(() => ({
    nome: cabo?.nome ?? '', origem: cabo?.origem ?? '', isolacao: cabo?.isolacao ?? '', arranjo: cabo?.arranjo ?? '',
    fonte: cabo?.fonte ?? '', material: cabo?.material ?? 'cobre',
    ...Object.fromEntries(NUMEROS.map(([nome]) => [nome, cabo ? paraCampo(cabo[nome]) : ''])),
  }));
  const [campos, definir] = useState(inicial);
  useRascunho(Object.keys(inicial).some((nome) => campos[nome] !== inicial[nome]));
  const [erros, definirErros] = useState<Record<string, string>>({});
  const [falha, definirFalha] = useState('');

  async function salvar() {
    const achados: Record<string, string> = {};
    for (const [nome, rotulo] of TEXTOS) if (!campos[nome].trim()) achados[nome] = `Preencha: ${rotulo}.`;
    for (const [nome, rotulo, , aceita, exigencia] of NUMEROS) {
      const n = lerNumero(campos[nome]);
      if (n === null || !aceita(n)) achados[nome] = `${rotulo}: informe um número ${exigencia}`.trim() + '.';
    }
    definirErros(achados);
    definirFalha('');
    if (Object.keys(achados).length) return;
    try {
      const novo: Cabo = {
        id, nome: campos.nome, origem: campos.origem, material: campos.material as Cabo['material'],
        isolacao: campos.isolacao, arranjo: campos.arranjo, fonte: campos.fonte,
        secao: lerNumero(campos.secao)!, r: lerNumero(campos.r)!, tempRef: lerNumero(campos.tempRef)!,
        x: lerNumero(campos.x)!,
      };
      await salvarCabo(novo);
      pedirPersistencia();
      aoFechar(novo);
    } catch (e) {
      definirFalha(mensagemDe(e));
    }
  }

  const campo = (nome: string, rotulo: string, unidade?: string) => (
    <Campo key={nome} rotulo={rotulo} unidade={unidade} numerico={unidade !== undefined} valor={campos[nome]}
      erro={erros[nome]} aoMudar={(v) => definir((c) => ({ ...c, [nome]: v }))} />
  );

  return (
    <form className="cartao" noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <h3>{cabo ? 'Editar cabo' : 'Novo cabo'}</h3>
      <div className="grade">
        {TEXTOS.slice(0, 2).map(([nome, rotulo]) => campo(nome, rotulo))}
        <Selecao rotulo="Material" valor={campos.material} aoMudar={(material) => definir((c) => ({ ...c, material }))}
          opcoes={[['cobre', 'Cobre'], ['aluminio', 'Alumínio']]} />
        {TEXTOS.slice(2, 4).map(([nome, rotulo]) => campo(nome, rotulo))}
        {NUMEROS.map(([nome, rotulo, unidade]) => campo(nome, rotulo, unidade))}
      </div>
      {campo('fonte', 'Fonte')}
      {falha && <p className="alerta" role="alert">{falha}</p>}
      <div className="botoes">
        <button type="button" onClick={() => aoFechar()}>Cancelar</button>
        <button type="submit" className="principal">Salvar cabo</button>
      </div>
    </form>
  );
}
