import { estudoQuadros, projetoComCurto } from '../../testes/quadros';
import { calcularComRascunhos } from '../../modulos/quadros/rascunhos';
import { marcarOsComDados } from '../../modulos/quadros/projeto';
import { analisar, escolherKa, escreverDisparo, excluirLinha, ligarCurto, retirarDaAnalise, retirarDaLinha, verificarDisparo } from './edicao';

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

test('escolher o kA grava com a tensão do ponto, apaga o texto antigo do campo; sem kA, sai', () => {
  const x = estudo();
  x.projeto.curto!.particulares.c2 = { analisar: true, capacidade: { ka: 10, tensao: 220 } };
  x.rascunhos = { c2: { 'curto:ka': '1,', 'curto:disparo': '2x' } };
  const depois = escolherKa('c2', 25, 380)(x);
  expect(depois.projeto.curto!.particulares.c2).toEqual({ analisar: true, capacidade: { ka: 25, tensao: 380 } });
  expect(depois.rascunhos.c2).toEqual({ 'curto:disparo': '2x' });
  expect(calcularComRascunhos(depois.projeto, {}).curto!.linhas.c2.interrupcao.classe).toBe('atende');
  expect(escolherKa('c2', null, 380)(depois).projeto.curto!.particulares.c2).toEqual({ analisar: true });
});

test('disparo próprio: não mexe na capacidade; apagado, sai', () => {
  const x = estudo();
  x.projeto.curto!.particulares.c2 = { analisar: true, capacidade: { ka: 10, tensao: 220 } };
  const com = escreverDisparo('c2', '100')(x);
  expect(com.projeto.curto!.particulares.c2).toEqual({ analisar: true, capacidade: { ka: 10, tensao: 220 }, disparo: 100 });
  expect(escreverDisparo('c2', '')(com).projeto.curto!.particulares.c2).toEqual({ analisar: true, capacidade: { ka: 10, tensao: 220 } });
});

test('ligar e desligar o disparo: o campo some do arquivo quando desligado', () => {
  const e = estudo();
  const desligado = verificarDisparo(false)(e);
  expect('verificarDisparo' in desligado.projeto.curto!).toBe(false);
  expect(verificarDisparo(true)(desligado).projeto.curto!.verificarDisparo).toBe(true);
});

test('retirar da análise apaga tudo do circuito no curto, nos dois trechos, e ele não volta marcado', () => {
  const e = estudo();
  e.rascunhos = { c3: { 'curto:ka': '1x', comprimento: '2x' }, 'c3:secundario': { 'curto:disparo': '3x' }, c1: { 'curto:ka': '4x' } };
  const depois = retirarDaAnalise('c3')(e);
  expect(Object.keys(depois.projeto.curto!.particulares).sort()).toEqual(['QD1:geral', 'c1', 'c2']);
  expect(depois.rascunhos).toEqual({ c3: { comprimento: '2x' }, c1: { 'curto:ka': '4x' } });
  expect(marcarOsComDados(depois.projeto, depois.rascunhos)).toBe(depois.projeto);
  expect(analisar('c3')(depois).projeto.curto!.particulares.c3).toEqual({ analisar: true });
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
