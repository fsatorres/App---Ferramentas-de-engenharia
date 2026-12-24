import { useCallback, useEffect, useState } from 'react';
import { carregarCabosDeFabrica } from '../catalogo/fabrica';
import { mensagemDe } from './arquivos';

// Carrega, na abertura, os cabos que acompanham o app; o resto da tela não espera por eles.
export function useCabosDeFabrica(): { carregando: boolean; erro: string; restaurados: () => void } {
  const [estado, definir] = useState({ carregando: true, erro: '' });
  useEffect(() => {
    carregarCabosDeFabrica().then(
      () => definir({ carregando: false, erro: '' }),
      (e) => definir({
        carregando: false,
        erro: `Não foi possível carregar os cabos de fábrica; o app tenta de novo na próxima abertura. ${mensagemDe(e)}`,
      }),
    );
  }, []);
  // Restaurados à mão, o aviso de falha já não vale.
  const restaurados = useCallback(() => definir({ carregando: false, erro: '' }), []);
  return { ...estado, restaurados };
}
