import { useState } from 'react';
import { decodificarCsv, type ErroCsv } from '../catalogo/csv';
import { lerMetodosCsv } from '../catalogo/metodosCsv';
import { lerDescricoes, removerDescricoes, salvarDescricoes } from '../estudos/estudos';
import { mensagemDe } from './arquivos';
import { Arquivo } from './Campo';
import { Dialogo } from './Dialogo';
import { ErrosDoCsv } from './ErrosDoCsv';
import { pedirPersistencia } from './preferencias';
import { useConsulta } from './useConsulta';

// O texto da norma não acompanha o app: vem da cópia do usuário, por arquivo.
export function DescricoesMetodos() {
  const { valor, erro } = useConsulta(lerDescricoes);
  const [erros, definirErros] = useState<ErroCsv[]>([]);
  const [falha, definirFalha] = useState('');
  const [removendo, definirRemovendo] = useState(false);
  const quantas = Object.keys(valor ?? {}).length;

  async function executar(acao: () => Promise<void>) {
    definirErros([]);
    definirFalha('');
    try {
      await acao();
    } catch (e) {
      definirFalha(mensagemDe(e));
    }
  }

  const importar = (arquivo: File) => executar(async () => {
    const lido = lerMetodosCsv(decodificarCsv(await arquivo.arrayBuffer()));
    if (!lido.ok) return definirErros(lido.erros);
    await salvarDescricoes(lido.descricoes);
    pedirPersistencia();
  });

  return (
    <>
      <h3>Descrições da Tabela 33</h3>
      <p className="ajuda">
        Descrições dos métodos de instalação, da sua cópia da NBR 5410. Planilha CSV com as colunas “numero;descricao”;
        importar de novo troca todas. Vão no backup.
      </p>
      {!erro && (
        <p role="status">
          {quantas === 0 ? 'Nenhuma descrição carregada: aparece o rótulo curto.'
            : quantas === 1 ? '1 descrição carregada.' : `${quantas} descrições carregadas.`}
        </p>
      )}
      <div className="botoes">
        <Arquivo rotulo="Importar descrições (CSV)" aceita=".csv,text/csv,text/comma-separated-values" aoEscolher={importar} />
        {quantas > 0 && <button type="button" onClick={() => definirRemovendo(true)}>Remover descrições</button>}
      </div>
      {(falha || erro) && <p className="alerta" role="alert">{falha || erro}</p>}
      <ErrosDoCsv erros={erros} />
      {removendo && (
        <Dialogo titulo="Remover descrições" aoCancelar={() => definirRemovendo(false)}
          acoes={[{
            texto: 'Remover', perigo: true,
            aoEscolher: () => { definirRemovendo(false); void executar(removerDescricoes); },
          }]}>
          <p>Remover as descrições da Tabela 33 deste aparelho? Os cálculos não mudam; para tê-las de volta, importe o arquivo.</p>
        </Dialogo>
      )}
    </>
  );
}
