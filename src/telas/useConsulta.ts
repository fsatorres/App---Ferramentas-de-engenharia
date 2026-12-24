import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { mensagemDe } from './arquivos';

// Resultado de uma consulta ao banco, atualizado quando os dados mudam. A consulta deve ser estável.
export function useConsulta<T>(consulta: () => Promise<T>): { valor: T | undefined; erro: string } {
  const [estado, definir] = useState<{ valor: T | undefined; erro: string }>({ valor: undefined, erro: '' });
  useEffect(() => {
    const inscricao = liveQuery(consulta).subscribe({
      next: (valor) => definir({ valor, erro: '' }),
      error: (erro) => definir({ valor: undefined, erro: `Não foi possível ler os dados. ${mensagemDe(erro)}` }),
    });
    return () => inscricao.unsubscribe();
  }, [consulta]);
  return estado;
}
