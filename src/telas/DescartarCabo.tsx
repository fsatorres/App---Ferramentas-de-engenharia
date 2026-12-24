import { Dialogo } from './Dialogo';

export function DescartarCabo({ acao, aoCancelar, aoDescartar }: {
  acao: string; aoCancelar: () => void; aoDescartar: () => void;
}) {
  return (
    <Dialogo titulo={`Descartar o cabo em edição e ${acao}?`} aoCancelar={aoCancelar}
      acoes={[{ texto: 'Descartar', perigo: true, aoEscolher: aoDescartar }]}>
      <p>O que foi digitado no formulário do cabo não está salvo.</p>
    </Dialogo>
  );
}
