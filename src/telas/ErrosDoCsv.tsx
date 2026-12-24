import type { ErroCsv } from '../catalogo/csv';

// Os erros de uma planilha recusada, com as linhas.
export function ErrosDoCsv({ erros }: { erros: ErroCsv[] }) {
  if (erros.length === 0) return null;
  return (
    <div className="alerta" role="alert">
      <p>Nada foi importado. Corrija a planilha:</p>
      <ul>
        {erros.slice(0, 20).map((e, i) => <li key={i}>Linha {e.linha}: {e.mensagem}</li>)}
      </ul>
      {erros.length > 20 && <p>… e mais {erros.length - 20} erros.</p>}
    </div>
  );
}
