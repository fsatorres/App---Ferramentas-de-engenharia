import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

// Resultado de uma consulta ao banco, atualizado quando os dados mudam. A consulta deve ser estável.
export function useConsulta<T>(consulta: () => Promise<T>): T | undefined {
  const [valor, definir] = useState<T>();
  useEffect(() => {
    const inscricao = liveQuery(consulta).subscribe({ next: (v) => definir(() => v) });
    return () => inscricao.unsubscribe();
  }, [consulta]);
  return valor;
}
