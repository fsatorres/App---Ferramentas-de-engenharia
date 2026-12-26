import { estudoQuadros, projetoComCurto } from '../../testes/quadros';
import { dividirPorIn, excluirLinha, marcarEnergia, retirarDaLinha } from './edicao';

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

test('tirar o I²t de uma faixa leva o texto por terminar dele, e só o dele', () => {
  const e = estudo();
  e.rascunhos.curto = {
    'disjuntores.l2.correntes.0.energia.desde': 'x', 'disjuntores.l2.correntes.0.energia.pontos.0.ik': 'x',
    'disjuntores.l2.correntes.0.disparo': 'x', 'disjuntores.l1.correntes.0.energia.desde': 'x',
  };
  const depois = marcarEnergia('l2', 0, false)(e);
  expect(depois.projeto.curto!.disjuntores[1].correntes[0].energia).toBeNull();
  expect(depois.rascunhos.curto).toEqual({ 'disjuntores.l2.correntes.0.disparo': 'x', 'disjuntores.l1.correntes.0.energia.desde': 'x' });
});

test('dividir por In: um por In da série, com o disparo e sem o I²t; o que vem depois muda de lugar com o seu texto', () => {
  const e = estudo();
  const energia = { desde: 1, tensao: 440, pontos: [{ ik: 5, i2t: 1000 }] };
  e.projeto.curto!.disjuntores[0].correntes = [{ de: 6, ate: 20, disparo: 200, energia }, { de: 25, ate: 25, disparo: null, energia: null }];
  e.rascunhos.curto = { 'disjuntores.l1.correntes.0.energia.desde': 'x', 'disjuntores.l1.correntes.1.disparo': 'y' };
  const depois = dividirPorIn('l1', 0)(e);
  expect(depois.projeto.curto!.disjuntores[0].correntes).toEqual([
    { de: 6, ate: 10, disparo: 200, energia: null }, { de: 10, ate: 16, disparo: 200, energia: null },
    { de: 16, ate: 20, disparo: 200, energia: null }, { de: 25, ate: 25, disparo: null, energia: null },
  ]);
  expect(depois.rascunhos.curto).toEqual({ 'disjuntores.l1.correntes.3.disparo': 'y' });
});
