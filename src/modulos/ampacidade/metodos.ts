// Métodos de instalação da Tabela 33 da ABNT NBR 5410:2004. Os rótulos são resumos com palavras próprias.

export type TipoCabo = 'isolado' | 'unipolar' | 'multipolar';
export type Referencia = 'A1' | 'A2' | 'B1' | 'B2' | 'C' | 'D' | 'E' | 'F' | 'G';
export type Metodo = {
  id: string; // número da Tabela 33, com sufixo quando a referência depende de V/De
  numero: string;
  rotulo: string;
  condicao?: string;
  vao?: { v: string; de: 'cabo' | 'conduto' }; // só com `condicao`: o que é V e de quem é o diâmetro De
  referencia: Partial<Record<TipoCabo, Referencia>>; // tipo ausente: o método não o prevê
};

// Condutor isolado e cabo unipolar; só multipolar; unipolar e multipolar.
const fios = (r: Referencia) => ({ isolado: r, unipolar: r });
const multi = (r: Referencia) => ({ multipolar: r });
const cabos = (r: Referencia) => ({ unipolar: r, multipolar: r });
const suportes: Metodo['referencia'] = { unipolar: 'F', multipolar: 'E' };

function metodo(numero: string, rotulo: string, referencia: Metodo['referencia']): Metodo {
  return { id: numero, numero, rotulo, referencia };
}
// As duas faixas de V/De de um método.
function porVao(
  numero: string, rotulo: string, vao: Metodo['vao'], limite: number, maximo: number | null,
  referencia: (r: Referencia) => Metodo['referencia'],
): Metodo[] {
  return [
    { id: `${numero}-1`, numero, rotulo, vao, condicao: `1,5 De ≤ V < ${limite} De`, referencia: referencia('B2') },
    {
      id: `${numero}-2`, numero, rotulo, vao,
      condicao: maximo === null ? `V ≥ ${limite} De` : `${limite} De ≤ V < ${maximo} De`,
      referencia: referencia('B1'),
    },
  ];
}
const CABO_NO_VAO = { v: 'altura do vão', de: 'cabo' } as const;
const CONDUTO_NO_VAO = { v: 'altura do vão', de: 'conduto' } as const;
const soIsolado = (r: Referencia) => ({ isolado: r });

export const METODOS: Metodo[] = [
  metodo('1', 'Eletroduto em parede isolante térmica', fios('A1')),
  metodo('2', 'Eletroduto em parede isolante térmica, cabo multipolar', multi('A2')),
  metodo('3', 'Eletroduto aparente junto à parede', fios('B1')),
  metodo('4', 'Eletroduto aparente junto à parede, cabo multipolar', multi('B2')),
  metodo('5', 'Conduto aparente não circular na parede', fios('B1')),
  metodo('6', 'Conduto aparente não circular na parede, cabo multipolar', multi('B2')),
  metodo('7', 'Eletroduto embutido em alvenaria', fios('B1')),
  metodo('8', 'Eletroduto embutido em alvenaria, cabo multipolar', multi('B2')),
  metodo('11', 'Na parede, ou a menos de 0,3 do diâmetro do cabo', cabos('C')),
  metodo('11A', 'Fixado direto no teto', cabos('C')),
  metodo('11B', 'Abaixo do teto, a mais de 0,3 do diâmetro do cabo', cabos('C')),
  metodo('12', 'Bandeja sem furos, perfilado ou prateleira', cabos('C')),
  metodo('13', 'Bandeja com furos em 30% da área ou mais', suportes),
  metodo('14', 'Travessas, tela ou eletrocalha de arame', suportes),
  metodo('15', 'Longe da parede, a mais de 0,3 do diâmetro do cabo', suportes),
  metodo('16', 'Leito', suportes),
  metodo('17', 'Suspenso por cabo de sustentação', suportes),
  metodo('18', 'Sobre isoladores', fios('G')),
  ...porVao('21', 'Cabo em vão de construção', CABO_NO_VAO, 5, 50, cabos),
  ...porVao('22', 'Eletroduto em vão de construção, condutor isolado', CONDUTO_NO_VAO, 20, null, soIsolado),
  metodo('23', 'Eletroduto em vão de construção, cabo unipolar ou multipolar', cabos('B2')),
  ...porVao('24', 'Eletrocalha ou conduto não circular em vão de construção, condutor isolado', CONDUTO_NO_VAO, 20, null, soIsolado),
  metodo('25', 'Eletrocalha ou conduto não circular em vão de construção, cabo unipolar ou multipolar', cabos('B2')),
  ...porVao('26', 'Conduto não circular embutido em alvenaria, condutor isolado', { v: 'altura interna do conduto', de: 'cabo' }, 5, 50, soIsolado),
  metodo('27', 'Conduto não circular embutido em alvenaria, cabo unipolar ou multipolar', cabos('B2')),
  metodo('31', 'Eletrocalha na parede, trecho horizontal', fios('B1')),
  metodo('32', 'Eletrocalha na parede, trecho vertical', fios('B1')),
  metodo('31A', 'Eletrocalha na parede, trecho horizontal, cabo multipolar', multi('B2')),
  metodo('32A', 'Eletrocalha na parede, trecho vertical, cabo multipolar', multi('B2')),
  metodo('33', 'Canaleta fechada no piso', fios('B1')),
  metodo('34', 'Canaleta fechada no piso, cabo multipolar', multi('B2')),
  metodo('35', 'Eletrocalha ou perfilado suspenso', fios('B1')),
  metodo('36', 'Eletrocalha ou perfilado suspenso, cabo multipolar', multi('B2')),
  ...porVao('41', 'Eletroduto dentro de canaleta fechada', { v: 'altura interna da canaleta', de: 'conduto' }, 20, null, fios),
  metodo('42', 'Eletroduto em canaleta ventilada no piso', soIsolado('B1')),
  metodo('43', 'Cabo em canaleta ventilada no piso', cabos('B1')),
  metodo('51', 'Direto em parede isolante térmica', multi('A1')),
  metodo('52', 'Direto na alvenaria, sem proteção adicional', cabos('C')),
  metodo('53', 'Direto na alvenaria, com proteção adicional', cabos('C')),
  metodo('61', 'Eletroduto ou canaleta não ventilada no solo, cabo multipolar', multi('D')),
  metodo('61A', 'Eletroduto ou canaleta não ventilada no solo, cabos unipolares', { unipolar: 'D' }),
  metodo('63', 'Diretamente enterrado, com proteção mecânica', cabos('D')),
  metodo('71', 'Moldura', fios('A1')),
  metodo('72', 'Canaleta com divisórias sobre parede', fios('B1')),
  metodo('72A', 'Canaleta com divisórias sobre parede, cabo multipolar', multi('B2')),
  metodo('73', 'Caixilho de porta', { isolado: 'A1', unipolar: 'A1', multipolar: 'A1' }),
  metodo('74', 'Caixilho de janela', { isolado: 'A1', unipolar: 'A1', multipolar: 'A1' }),
  metodo('75', 'Canaleta embutida na parede', fios('B1')),
  metodo('75A', 'Canaleta embutida na parede, cabo multipolar', multi('B2')),
];
