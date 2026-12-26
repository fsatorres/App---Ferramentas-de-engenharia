import { estudoQuadros, projetoComCurto } from '../../testes/quadros';
import { excluirLinha, retirarDaLinha } from './edicao';

const estudo = () => estudoQuadros({ rascunhos: {}, projeto: projetoComCurto() });

test('retirar um item da linha leva junto o texto por terminar dos que mudam de lugar', () => {
  const e = estudo();
  e.rascunhos.curto = {
    'disjuntores.l2.capacidades.0.ka': '1x', 'disjuntores.l2.capacidades.1.ka': '2x', 'disjuntores.l1.capacidades.1.ka': '3x',
  };
  const depois = retirarDaLinha('l2', 'capacidades', 0)(e);
  expect(depois.projeto.curto!.disjuntores[1].capacidades).toEqual([{ ate: 440, ka: 20 }]);
  expect(depois.rascunhos.curto).toEqual({ 'disjuntores.l2.capacidades.0.ka': '2x', 'disjuntores.l1.capacidades.1.ka': '3x' });
});

test('excluir a linha tira o texto por terminar dela', () => {
  const e = estudo();
  e.rascunhos.curto = { 'disjuntores.l2.capacidades.0.ka': '1x', 'fonte.potencia': 'x' };
  expect(excluirLinha('l2')(e).rascunhos.curto).toEqual({ 'fonte.potencia': 'x' });
});
