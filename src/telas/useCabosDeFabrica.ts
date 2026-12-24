import { useEffect, useState } from 'react';
import { carregarCabosDeFabrica } from '../catalogo/fabrica';
import { mensagemDe } from './arquivos';

// Carrega, na abertura, os cabos que acompanham o app; o resto da tela não espera por eles.
export function useCabosDeFabrica(): { carregando: boolean; erro: string } {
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
  return estado;
}
