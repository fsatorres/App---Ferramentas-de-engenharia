import { estudoQuadros, projetoComCurto } from '../../testes/quadros';
import { calcularComRascunhos } from '../../modulos/quadros/rascunhos';
import { marcarOsComDados } from '../../modulos/quadros/projeto';
import { dividirPorIn, escreverProprio, excluirLinha, ligarCurto, marcarEnergia, retirarDaLinha } from './edicao';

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

test('I²t próprio: com a tensão do quadro mudada, editar um campo apaga o outro, com o texto dele', () => {
  const meu = (x: ReturnType<typeof estudo>) => x.projeto.curto!.particulares.c2;
  const com = (energia: { ik: number; i2t: number; tensao: number }) => {
    const x = estudo();
    x.projeto.curto!.particulares.c2 = { energia };
    x.rascunhos.c2 = { 'curto:ik': '2x', 'curto:ka': '3x' };
    return x;
  };
  const guardada = { ik: 10, i2t: 30000, tensao: 380 };
  expect(meu(escreverProprio('c2', 'i2t', '20000', 440)(com(guardada)))).toEqual({ energia: { ik: 0, i2t: 20000, tensao: 440 } });
  expect(escreverProprio('c2', 'i2t', '20000', 440)(com(guardada)).rascunhos.c2).toEqual({ 'curto:ka': '3x' });
  expect(meu(escreverProprio('c2', 'ik', '8', 220)(com(guardada)))).toEqual({ energia: { ik: 8, i2t: 0, tensao: 220 } });
  expect(meu(escreverProprio('c2', 'i2t', '', 440)(com(guardada)))).toBeUndefined();
  // Na mesma tensão, o outro fica.
  expect(meu(escreverProprio('c2', 'i2t', '20000', 380)(com(guardada)))).toEqual({ energia: { ik: 10, i2t: 20000, tensao: 380 } });
  // E, incompleto, não deixa nada pendente: o I²t não se verifica.
  const depois = escreverProprio('c2', 'i2t', '20000', 380)(com({ ...guardada, tensao: 220 }));
  expect(calcularComRascunhos(marcarOsComDados(depois.projeto, {}), {}).curto!.linhas.c2.interrupcao.classe).toBe('atende');
});

test('capacidade própria: só a própria edição a passa para a tensão nova', () => {
  const x = estudo();
  x.projeto.curto!.particulares.c2 = { analisar: true, capacidade: { ka: 10, tensao: 220 } };
  expect(escreverProprio('c2', 'disparo', '100', 380)(x).projeto.curto!.particulares.c2.capacidade).toEqual({ ka: 10, tensao: 220 });
  expect(calcularComRascunhos(x.projeto, {}).curto!.linhas.c2.interrupcao.classe).toBe('pendente');
  expect(escreverProprio('c2', 'ka', '12', 380)(x).projeto.curto!.particulares.c2.capacidade).toEqual({ ka: 12, tensao: 380 });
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

test('ligar de novo um projeto da 0.7.0 marca os circuitos com dados próprios; desligar não mexe em nada', () => {
  const e = estudo();
  const curto = e.projeto.curto!;
  Object.assign(curto, { ligado: false, particulares: { c1: { disparo: 100 }, 'QD1:geral': { capacidade: { ka: 15, tensao: 380 } } } });
  const ligado = ligarCurto(true)(e);
  expect(ligado.projeto.curto!.particulares).toEqual({ ...curto.particulares, c1: { disparo: 100, analisar: true } });
  expect(ligarCurto(false)(e).projeto.curto).toEqual(curto);
  e.rascunhos = { c2: { 'curto:ka': '1,' } };
  expect(ligarCurto(true)(e).projeto.curto!.particulares.c2).toEqual({ analisar: true });
});
