// A frase das perdas de um circuito ou quadro ligado sozinho, em cada combinação, no Word e na folha.
import { textoDasPerdas } from './sozinho';

const DELE = ', com as perdas do transformador dele';
const DELA = ', com as perdas dos transformadores dos circuitos dela';
const VAZIO = 'às perdas em vazio dos transformadores dos outros circuitos, que seguem energizados';
const ENTRE = 'às perdas dos transformadores entre quadros';
const VAZIO_NA_FOLHA = 'as perdas em vazio dos transformadores dos outros circuitos';
const ENTRE_NA_FOLHA = 'as perdas dos transformadores entre quadros';

test.each([
  [false, false, false, '', ''],
  [true, false, false, '', ''],
  [false, true, false, `, somado ${VAZIO}`, `, mais ${VAZIO_NA_FOLHA}`],
  [false, false, true, `, somado ${ENTRE}`, `, mais ${ENTRE_NA_FOLHA}`],
  [false, true, true, `, somado ${VAZIO}, e ${ENTRE}`, `, mais ${VAZIO_NA_FOLHA} e ${ENTRE_NA_FOLHA}`],
  [true, true, false, `, somado ${VAZIO}`, `, mais ${VAZIO_NA_FOLHA}`],
  [true, false, true, `, somado ${ENTRE}`, `, mais ${ENTRE_NA_FOLHA}`],
  [true, true, true, `, somado ${VAZIO}, e ${ENTRE}`, `, mais ${VAZIO_NA_FOLHA} e ${ENTRE_NA_FOLHA}`],
])('próprias %s, paradas %s, entre quadros %s', (proprias, paradas, entreQuadros, noWord, naFolha) => {
  const quais = { proprias, paradas, entreQuadros };
  const dele = proprias ? DELE : '';
  const dela = proprias ? DELA : '';
  expect(textoDasPerdas(quais, 'circuito', 'word')).toBe(dele + noWord);
  expect(textoDasPerdas(quais, 'quadro', 'word')).toBe(dela + noWord.replace(', somado ', ', somada '));
  expect(textoDasPerdas(quais, 'circuito', 'folha')).toBe(dele + naFolha);
  expect(textoDasPerdas(quais, 'quadro', 'folha')).toBe(dela + naFolha);
});
