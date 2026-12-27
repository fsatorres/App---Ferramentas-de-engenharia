import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { LINHAS_PRONTAS } from '../../modulos/quadros/linhasProntas';
import { FONTE_AUTOMATICA, type Curto, type Projeto } from '../../modulos/quadros/projeto';
import { corfio, estudoQuadros, projetoComCurto, transformador } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';
import { calcularProjeto } from '../../modulos/quadros/calculo';
import { kaMinimo, SERIE_DE_KA } from '../../modulos/quadros/curto';

beforeEach(async () => {
  await limparBanco();
  await banco.cabos.bulkPut(corfio);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView;
  vi.unstubAllGlobals();
});

const estudo = (mudar: (p: Projeto, k: Curto) => void = () => {}): EstudoQuadros => {
  const projeto = projetoComCurto();
  mudar(projeto, projeto.curto!);
  return estudoQuadros({ id: 'curto', rascunhos: {}, emissoes: [], projeto });
};
const semCurto = () => estudo((p) => { delete p.curto; });

async function abrir(e: EstudoQuadros, aba: string | null = 'Curto-circuito') {
  await banco.estudos.put(e);
  const usuario = userEvent.setup();
  render(<App />);
  await screen.findByRole('group', { name: 'Partes do projeto' });
  if (aba) await usuario.click(screen.getByRole('button', { name: aba }));
  return usuario;
}
// O que está gravado, depois do salvamento automático.
const gravado = async (conferir: (e: EstudoQuadros) => void) =>
  waitFor(async () => conferir(await banco.estudos.get('curto') as EstudoQuadros));
const campo = (rotulo: string) => screen.getByLabelText<HTMLInputElement>(rotulo, { exact: true });
// Cada quadro é uma região; cada disjuntor analisado, um grupo com o nome dele.
const TOMADAS = 'Circuito 1 “Tomadas”';
const PRINCIPAL = 'Disjuntor principal (alimentador de QDG)';
const FRACO = { analisar: true, capacidade: { ka: 1, tensao: 380 } } as const;
const quadroDe = (nome: string) => screen.getByRole('region', { name: `Quadro ${nome}` });
const item = (nome: string) => screen.getByRole('group', { name: nome });
const itemQueHa = (nome: string) => screen.queryByRole('group', { name: nome });
const kaDe = (nome: string) => within(item(nome)).getByRole<HTMLSelectElement>('combobox', { name: `kA do disjuntor, ${nome}` });
const opcoesDe = (lista: HTMLElement) => within(lista).getAllByRole('option').map((o) => o.textContent);
const recolhido = (titulo: string) => screen.getByText(titulo, { selector: 'summary' }).closest('details')!;
const abrirRecolhido = (usuario: ReturnType<typeof userEvent.setup>, titulo: string) => usuario.click(screen.getByText(titulo, { selector: 'summary' }));
const DISPARO = 'Verificar o disparo no fim da linha';
const CATALOGOS = 'Catálogos de disjuntores';
const AJUSTAR = 'Ajustar dados do transformador';
const VOLTAR = 'Voltar aos valores de tabela';
const QUEM = 'Quem alimenta a instalação';
const TROCAR = 'Trocar quem alimenta';
const pontos = () => screen.findByRole('heading', { name: 'Corrente em cada ponto' });
const fonte = () => screen.getByRole('group', { name: 'Fonte, na origem da instalação' });
const disjuntores = () => recolhido(CATALOGOS);
const marca = () => screen.getByRole('checkbox', { name: 'Verificar curto-circuito' });
const confirmar = (usuario: ReturnType<typeof userEvent.setup>, titulo: string, acao: string) =>
  usuario.click(within(screen.getByRole('dialog', { name: titulo })).getByRole('button', { name: acao }));

test('a aba fica entre Quadros e Unifilar; a caixa vem desligada; desligar guarda os dados', async () => {
  const usuario = await abrir(semCurto());
  const abas = within(screen.getByRole('group', { name: 'Partes do projeto' })).getAllByRole('button').map((b) => b.textContent);
  expect(abas.slice(1, 4)).toEqual(['Quadros', 'Curto-circuito', 'Unifilar']);
  await screen.findByRole('checkbox', { name: 'Verificar curto-circuito' });
  expect(marca()).not.toBeChecked();
  expect(screen.queryByRole('group', { name: /^Fonte/ })).not.toBeInTheDocument();
  await usuario.click(marca());
  await usuario.selectOptions(campo('Potência'), '150');
  await usuario.click(marca());
  expect(screen.queryByRole('group', { name: /^Fonte/ })).not.toBeInTheDocument();
  await gravado((e) => expect(e.projeto.curto).toMatchObject({ ligado: false, fonte: { modo: 'transformador', potencia: 150 } }));
  await usuario.click(marca());
  expect(campo('Potência')).toHaveValue('150');
});

test('a fonte nos dois modos, com a potência de curto em branco explicada e o cabo até a origem', async () => {
  const usuario = await abrir(estudo((_, k) => {
    k.fonte = { modo: 'transformador', potencia: 150, impedancia: 3.5, perdasVazio: 0, perdasTotais: 1850, potenciaDeCurto: null, cabo: null };
  }));
  await screen.findByRole('checkbox', { name: 'Verificar curto-circuito' });
  await abrirRecolhido(usuario, AJUSTAR);
  expect(fonte()).toHaveTextContent('Em branco, o app supõe uma rede muito forte: vale para a capacidade de interrupção, mas não para o disparo.');
  await usuario.click(within(fonte()).getByRole('checkbox', { name: 'Há um cabo do transformador até a origem' }));
  await usuario.selectOptions(campo('Seção do cabo'), '70');
  await usuario.selectOptions(campo('Seção do neutro'), '70');
  await usuario.type(campo('Comprimento do cabo'), '15');
  await gravado((e) => {
    expect(e.projeto.curto!.fonte).toMatchObject({ cabo: { secao: 70, neutro: 70, comprimento: 15, condutoresPorFase: 1 } });
    expect(e.projeto.cabos.some((c) => c.origem === (e.projeto.curto!.fonte as { cabo: { origemCabo: string } }).cabo.origemCabo)).toBe(true);
  });
  // Por terminar, prende o que o curto verifica.
  await usuario.type(campo('Comprimento do cabo'), 'x');
  await gravado((e) => expect(e.rascunhos.curto).toEqual({ 'fonte.cabo.comprimento': '15x' }));
  expect(within(quadroDe('QDG')).queryByText(/Disjuntores neste quadro/)).not.toBeInTheDocument();

  await usuario.selectOptions(campo(QUEM), 'corrente');
  await confirmar(usuario, TROCAR, 'Trocar');
  await gravado((e) => expect(e.rascunhos.curto).toBeUndefined());
  await usuario.type(campo('Ik máxima na origem'), '10');
  expect(screen.getByText(/^Informe a Ik mínima na origem/)).toBeInTheDocument();
  await usuario.type(campo('Ik mínima na origem'), '6');
  await gravado((e) => expect(e.projeto.curto!.fonte).toEqual({ modo: 'corrente', maxima: 10, minima: 6 }));
  // Trocar apaga os dados do modo atual: quem desiste fica com eles.
  await usuario.selectOptions(campo(QUEM), 'proprio');
  await confirmar(usuario, TROCAR, 'Cancelar');
  expect(campo('Ik máxima na origem')).toHaveValue('10');
  await usuario.selectOptions(campo(QUEM), 'proprio');
  await confirmar(usuario, TROCAR, 'Trocar');
  expect(campo('Potência')).toHaveValue('automatica');
  // Sem nada digitado, troca direto.
  await usuario.selectOptions(campo(QUEM), 'corrente');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('linhas de disjuntores: recolhidas, sem I²t e sem dividir por In; a pronta entra uma vez, na ordem escolhida', async () => {
  const usuario = await abrir(estudo((_, k) => { k.disjuntores = []; k.particulares = {}; }));
  await pontos();
  expect(recolhido(CATALOGOS)).not.toHaveAttribute('open');
  await abrirRecolhido(usuario, CATALOGOS);
  expect(disjuntores()).toHaveTextContent('Vale a primeira linha da lista que serve a cada disjuntor.');
  const prontas = () => within(campo('Linha pronta')).queryAllByRole('option').map((o) => o.textContent);
  expect(prontas().slice(1)).toEqual(LINHAS_PRONTAS.map((x) => x.nome));
  const acrescentar = async (nome: string) => {
    await usuario.selectOptions(campo('Linha pronta'), nome);
    await usuario.click(screen.getByRole('button', { name: 'Acrescentar a linha pronta' }));
  };
  await acrescentar('Easy9 6 kA');
  await acrescentar('ComPacT NSXm E');
  expect(prontas()).not.toContain('Easy9 6 kA');
  const tabela = () => screen.getByRole('table', { name: 'Linhas de disjuntores' });
  const colunas = within(tabela()).getAllByRole('columnheader').map((c) => c.textContent);
  expect(colunas).toEqual(['Ordem', 'Nome', 'Curvas', 'Capacidade', 'In', 'Ações']);
  const celulas = () => within(tabela()).getAllByRole('row').slice(1).map((r) => [...r.children].slice(0, 5).map((c) => c.textContent));
  expect(celulas()).toEqual([
    ['1', 'Easy9 6 kA', 'C', '10 kA até 230 V; 6 kA até 400 V', '6 a 63 A'],
    ['2', 'ComPacT NSXm E', 'sem', '25 kA até 240 V; 16 kA até 415 V; 10 kA até 440 V', '16 a 160 A (10 valores)'],
  ]);
  expect(disjuntores()).not.toHaveTextContent('I²t');
  expect(disjuntores().textContent!.match(/Schneider, catálogo Easy9, p. 8 a 10/g)).toHaveLength(1);
  await usuario.click(screen.getByRole('button', { name: 'Subir ComPacT NSXm E' }));
  expect(celulas().map((c) => c[1])).toEqual(['ComPacT NSXm E', 'Easy9 6 kA']);
  await usuario.click(screen.getByRole('button', { name: 'Excluir Easy9 6 kA' }));
  await confirmar(usuario, 'Excluir a linha de disjuntores', 'Excluir');
  await gravado((e) => expect(e.projeto.curto!.disjuntores.map((x) => x.nome)).toEqual(['ComPacT NSXm E']));
});

test('linha própria: digitada, com o campo por terminar prendendo, e excluída sem deixar pendência', async () => {
  const usuario = await abrir(estudo((_, k) => { k.disjuntores = []; k.particulares = {}; }));
  await pontos();
  await abrirRecolhido(usuario, CATALOGOS);
  await usuario.click(screen.getByRole('button', { name: 'Acrescentar uma linha própria' }));
  await usuario.type(campo('Nome da linha'), 'Minha');
  await usuario.click(screen.getByRole('button', { name: 'Acrescentar tensão' }));
  await usuario.type(campo('Até (V), tensão 1'), '400');
  await usuario.type(campo('Capacidade (kA), tensão 1'), '10');
  await usuario.click(screen.getByRole('button', { name: 'Acrescentar faixa' }));
  await usuario.type(campo('In de (A), faixa 1'), '6');
  await usuario.type(campo('In até (A), faixa 1'), '125');
  await usuario.click(screen.getByRole('checkbox', { name: 'Curva C' }));
  expect(screen.queryByRole('checkbox', { name: /I²t/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Dividir por In/ })).not.toBeInTheDocument();
  await gravado((e) => expect(e.projeto.curto!.disjuntores[0]).toMatchObject({
    nome: 'Minha', curvas: ['C'], capacidades: [{ ate: 400, ka: 10 }], correntes: [{ de: 6, ate: 125, disparo: null, energia: null }],
  }));
  await usuario.type(campo('Capacidade (kA), tensão 1'), ',,');
  await gravado((e) => expect(Object.keys(e.rascunhos.curto)).toHaveLength(1));
  expect(screen.getByRole('status', { name: 'Situação do projeto' })).not.toHaveTextContent('ATENDE');
  await usuario.click(screen.getByRole('button', { name: 'Excluir Minha' }));
  await confirmar(usuario, 'Excluir a linha de disjuntores', 'Excluir');
  await gravado((e) => expect([e.rascunhos.curto, e.projeto.curto!.disjuntores]).toEqual([undefined, []]));
});

test('editar uma linha antiga guarda o I²t dela, sem mostrá-lo; o texto por terminar dele não marca a linha', async () => {
  const e = soEasy9((k) => { k.disjuntores[0].correntes[0].energia = { desde: 3, tensao: 400, pontos: [{ ik: 8, i2t: 20000 }] }; });
  e.rascunhos = { curto: { 'disjuntores.e9.correntes.0.energia.desde': '3x' } };
  const usuario = await abrir(e);
  await pontos();
  expect(recolhido(CATALOGOS)).not.toHaveAttribute('open');
  await abrirRecolhido(usuario, CATALOGOS);
  expect(screen.queryByText('Campo por terminar')).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Editar Easy9 6 kA' }));
  expect(disjuntores()).not.toHaveTextContent('I²t');
  await usuario.type(campo('Nome da linha'), ' novo');
  await gravado((x) => expect(x.projeto.curto!.disjuntores[0].correntes[0].energia).toEqual({ desde: 3, tensao: 400, pontos: [{ ik: 8, i2t: 20000 }] }));
});

test('os catálogos abrem sozinhos com campo por terminar; a linha diz o campo', async () => {
  const e = soEasy9();
  e.rascunhos = { curto: { 'disjuntores.e9.capacidades.0.ate': '230x' } };
  await abrir(e);
  await pontos();
  expect(recolhido(CATALOGOS)).toHaveAttribute('open');
  expect(screen.getByRole('rowheader', { name: /Easy9 6 kA.*Campo por terminar/ })).toBeInTheDocument();
});

test('confirmações: excluir a linha e tirar o cabo da fonte preenchido', async () => {
  const usuario = await abrir(soEasy9());
  await pontos();
  await abrirRecolhido(usuario, CATALOGOS);
  await clicar(usuario, 'Excluir Easy9 6 kA');
  await confirmar(usuario, 'Excluir a linha de disjuntores', 'Cancelar');
  expect(screen.getByRole('button', { name: 'Excluir Easy9 6 kA' })).toBeInTheDocument();
  await abrirRecolhido(usuario, AJUSTAR);
  await marcar(usuario, 'Há um cabo do transformador até a origem');
  await confirmar(usuario, 'Retirar o cabo da fonte', 'Retirar');
  await gravado((e) => expect(e.projeto.curto!.fonte).toMatchObject({ cabo: null }));
  // Recém-marcado, sem nada: sai sem perguntar.
  await marcar(usuario, 'Há um cabo do transformador até a origem');
  await marcar(usuario, 'Há um cabo do transformador até a origem');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('corrente em cada ponto: um bloco por quadro, com a Ik e o kA mínimo, e os disjuntores analisados dentro', async () => {
  const usuario = await abrir(estudo());
  await pontos();
  const ik = calcularProjeto(estudo().projeto).curto!.quadros;
  for (const nome of ['QDG', 'QD1']) {
    expect(quadroDe(nome)).toHaveTextContent(`Curto no quadro`);
    expect(quadroDe(nome)).toHaveTextContent(`Disjuntores neste quadro: ${String(kaMinimo(ik[nome].maxima!)).replace('.', ',')} kA ou mais`);
    expect(within(quadroDe(nome)).getByRole('heading').querySelector('strong')).toHaveTextContent(/^\d+,\d+ kA$/);
  }
  expect(quadroDe('QDG').compareDocumentPosition(quadroDe('QD1')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(quadroDe('QDG')).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual([
    PRINCIPAL, TOMADAS, 'Circuito 3 “Torno”', 'Circuito 3 “Torno”, depois do transformador',
  ]);
  const c1 = item(TOMADAS);
  expect(c1).toHaveTextContent('16 A, curva C');
  expect(c1).toHaveTextContent(/Curto no ponto\s*\d+,\d+ kA/);
  expect(c1).toHaveTextContent('ATENDE');
  // Atendendo, não há motivo a mostrar.
  expect(c1).not.toHaveTextContent('Capacidade de interrupção de');
  expect(c1).toHaveTextContent(/Disjuntor 1P 16 A, curva C, mínimo [\d,]+ kA em 220\/380 V, I²t máximo de [\d.]+ A²s no curto de [\d,]+ kA/);
  // O nome leva ao circuito.
  await usuario.click(within(c1).getByRole('button', { name: TOMADAS }));
  const detalhe = await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ });
  const bloco = within(detalhe).getByRole('region', { name: 'Curto-circuito' });
  expect(bloco).toHaveTextContent('Capacidade de interrupção de 20,00 kA');
  expect(bloco).toHaveTextContent('Linha de disjuntores: Linha A (Catálogo fictício, p. 1)');
  expect(bloco).toHaveTextContent('Memória do curto-circuito');
});

test('a especificação se copia', async () => {
  const usuario = await abrir(estudo());
  await pontos();
  const escrever = vi.spyOn(navigator.clipboard, 'writeText');
  await usuario.click(within(item(TOMADAS)).getByRole('button', { name: `Copiar a especificação de ${TOMADAS}` }));
  expect(escrever).toHaveBeenCalledWith(calcularProjeto(estudo().projeto).curto!.linhas.c1.especificacao);
  expect(await within(item(TOMADAS)).findByText('Copiada.')).toBeInTheDocument();
  escrever.mockRejectedValueOnce(new Error('negado'));
  await usuario.click(within(item(TOMADAS)).getByRole('button', { name: `Copiar a especificação de ${TOMADAS}` }));
  expect(await within(item(TOMADAS)).findByText('Não deu para copiar: selecione o texto.')).toBeInTheDocument();
});

test('lista de kA: a série com o mínimo marcado; escolher grava o kA com a tensão do ponto, até atender', async () => {
  const usuario = await abrir(estudo((_, k) => { k.disjuntores = []; k.particulares = { c1: { analisar: true } }; }));
  await pontos();
  const ik = calcularProjeto(estudo().projeto).curto!.linhas.c1.noInicio.maxima!;
  const minimo = kaMinimo(ik);
  expect(kaDe(TOMADAS)).toHaveValue('');
  expect(opcoesDe(kaDe(TOMADAS))).toEqual(['Escolha…', ...SERIE_DE_KA.map((x) => `${String(x).replace('.', ',')} kA${x === minimo ? ' (mínimo)' : ''}`)]);
  expect(item(TOMADAS)).toHaveTextContent('PENDENTE');
  const dito = `${String(minimo).replace('.', ',')} kA ou mais`;
  expect(item(TOMADAS)).toHaveTextContent(`Escolha um disjuntor de ${dito}.`);
  expect(item(TOMADAS)).not.toHaveTextContent('o curto aqui é de');
  await usuario.selectOptions(kaDe(TOMADAS), '3');
  expect(item(TOMADAS)).toHaveTextContent('NÃO ATENDE');
  expect(item(TOMADAS)).toHaveTextContent(`Use um disjuntor de ${dito} em 380 V.`);
  expect(item(TOMADAS)).not.toHaveTextContent('Capacidade de interrupção');
  await usuario.selectOptions(kaDe(TOMADAS), String(minimo));
  expect(item(TOMADAS)).toHaveTextContent('ATENDE');
  expect(item(TOMADAS)).not.toHaveTextContent('NÃO ATENDE');
  await gravado((e) => expect(e.projeto.curto!.particulares.c1).toEqual({ analisar: true, capacidade: { ka: minimo, tensao: 380 } }));
  await usuario.selectOptions(kaDe(TOMADAS), '');
  await gravado((e) => expect(e.projeto.curto!.particulares.c1).toEqual({ analisar: true }));
});

test('lista de kA: o do catálogo, o valor fora da série, o texto antigo por terminar e a tensão que mudou', async () => {
  const e = estudo((_, k) => {
    k.particulares = { c1: { analisar: true }, c2: { analisar: true, capacidade: { ka: 22, tensao: 380 } }, c3: { analisar: true, capacidade: { ka: 25, tensao: 220 } } };
  });
  e.rascunhos = { c1: { 'curto:ka': '1,' } };
  const usuario = await abrir(e);
  await pontos();
  expect(opcoesDe(kaDe('Circuito 2 “Forno”'))).toContain('22 kA');
  expect(kaDe('Circuito 2 “Forno”')).toHaveValue('22');
  // Escolhido para 220 V e agora em 380 V: volta a pedir.
  expect(kaDe('Circuito 3 “Torno”')).toHaveValue('');
  expect(item('Circuito 3 “Torno”')).toHaveTextContent(/escolhido para até 220 V, e ele está em 380 V\. Escolha um disjuntor de [\d,]+ kA ou mais\./);
  await usuario.selectOptions(kaDe(TOMADAS), '25');
  await gravado((x) => {
    expect(x.rascunhos.c1).toBeUndefined();
    expect(x.projeto.curto!.particulares.c1).toEqual({ analisar: true, capacidade: { ka: 25, tensao: 380 } });
  });
  await usuario.selectOptions(kaDe(TOMADAS), '');
  expect(within(kaDe(TOMADAS)).getByRole('option', { name: 'Do catálogo: 20 kA' })).toBeInTheDocument();
});

test('analisar outro circuito: a lista só escolhe e o botão acrescenta; retirar apaga os dados do curto nos dois trechos', async () => {
  const e = estudo((_, k) => { k.particulares.c1.disparo = 100; });
  e.rascunhos = { 'c3:secundario': { 'curto:disparo': '2x' }, c3: { 'curto:ka': '1x' } };
  const usuario = await abrir(e);
  await pontos();
  expect(screen.queryByRole('combobox', { name: 'Analisar outro circuito' })).not.toBeInTheDocument();
  expect(within(quadroDe('QDG')).queryByText(/Os disjuntores dos circuitos também/)).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /^Retirar da análise/ })).toHaveLength(3); // um por circuito
  await usuario.click(screen.getByRole('button', { name: 'Retirar da análise: Circuito 3 “Torno”' }));
  await confirmar(usuario, 'Retirar da análise', 'Cancelar');
  expect(item('Circuito 3 “Torno”')).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Retirar da análise: Circuito 3 “Torno”' }));
  await confirmar(usuario, 'Retirar da análise', 'Retirar');
  expect(itemQueHa('Circuito 3 “Torno”')).not.toBeInTheDocument();
  expect(itemQueHa('Circuito 3 “Torno”, depois do transformador')).not.toBeInTheDocument();
  expect(quadroDe('QDG')).toHaveTextContent(/Curto neste quadro: [\d,]+ kA\. Os disjuntores dos circuitos também precisam suportar/);
  await gravado((x) => {
    expect(Object.keys(x.projeto.curto!.particulares).filter((a) => a.startsWith('c3'))).toEqual([]);
    expect(x.rascunhos).toEqual({});
  });
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Analisar outro circuito' }), 'c3');
  expect(itemQueHa('Circuito 3 “Torno”')).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Analisar' }));
  expect(item('Circuito 3 “Torno”, depois do transformador')).toBeInTheDocument();
  await gravado((x) => expect(x.projeto.curto!.particulares.c3).toEqual({ analisar: true }));
  // Só com o kA escolhido, não há o que perguntar.
  await usuario.selectOptions(kaDe('Circuito 3 “Torno”'), '25');
  await usuario.click(screen.getByRole('button', { name: 'Retirar da análise: Circuito 3 “Torno”' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(itemQueHa('Circuito 3 “Torno”')).not.toBeInTheDocument();
});

test.each<[string, Curto['particulares'], Record<string, Record<string, string>>?]>([
  ['disparo', { c1: { analisar: true, disparo: 100 } }],
  ['linha escolhida', { c1: { analisar: true, linhaId: 'l1' } }],
  ['I²t antigo', { c1: { analisar: true, energia: { ik: 5, i2t: 1000, tensao: 380 } } }],
  ['disparo por terminar', { c1: { analisar: true } }, { c1: { 'curto:disparo': '2x' } }],
])('retirar pergunta antes quando há %s digitado', async (_, particulares, rascunhos = {}) => {
  const e = estudo((_p, k) => { k.particulares = particulares; });
  e.rascunhos = rascunhos;
  const usuario = await abrir(e);
  await pontos();
  await usuario.click(screen.getByRole('button', { name: `Retirar da análise: ${TOMADAS}` }));
  await confirmar(usuario, 'Retirar da análise', 'Retirar');
  expect(itemQueHa(TOMADAS)).not.toBeInTheDocument();
});

test('circuito marcado e sem carga continua na tela, para poder ser retirado', async () => {
  const usuario = await abrir(estudo((p, k) => { p.circuitos[0].cargas[0].reserva = true; k.particulares.c1 = { analisar: true }; }));
  await pontos();
  expect(item(TOMADAS)).toHaveTextContent('Sem carga: nada a verificar.');
  await usuario.click(screen.getByRole('button', { name: `Retirar da análise: ${TOMADAS}` }));
  expect(itemQueHa(TOMADAS)).not.toBeInTheDocument();
});

test('no detalhe do circuito, a marca "Analisar curto-circuito"', async () => {
  const usuario = await abrir(estudo((_, k) => { delete k.particulares.c1; }), 'Quadros');
  await usuario.click(screen.getByRole('button', { name: /detalhar circuito 1/ }));
  const detalhe = await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ });
  const marcaDoCircuito = within(detalhe).getByRole('checkbox', { name: 'Analisar curto-circuito' });
  expect(marcaDoCircuito).not.toBeChecked();
  expect(within(detalhe).queryByRole('region', { name: 'Curto-circuito' })).not.toBeInTheDocument();
  await usuario.click(marcaDoCircuito);
  expect(within(detalhe).getByRole('region', { name: 'Curto-circuito' })).toBeInTheDocument();
  await gravado((e) => expect(e.projeto.curto!.particulares.c1).toEqual({ analisar: true }));
  await usuario.click(marcaDoCircuito);
  await gravado((e) => expect(e.projeto.curto!.particulares.c1).toBeUndefined());
  // Com o disparo digitado, desmarcar pergunta antes.
  await usuario.click(marcaDoCircuito);
  await usuario.selectOptions(within(detalhe).getByRole('combobox', { name: /^Linha de disjuntores/ }), 'l1');
  await usuario.click(marcaDoCircuito);
  await confirmar(usuario, 'Retirar da análise', 'Cancelar');
  expect(marcaDoCircuito).toBeChecked();
  await usuario.click(marcaDoCircuito);
  await confirmar(usuario, 'Retirar da análise', 'Retirar');
  expect(marcaDoCircuito).not.toBeChecked();
});

test('o disparo vem recolhido e desligado, sem a Ik mínima da fonte; ligado, mostra a mínima e a situação por linha', async () => {
  const usuario = await abrir(estudo((_, k) => {
    delete k.verificarDisparo;
    k.fonte = { modo: 'corrente', maxima: 10, minima: null };
  }));
  await pontos();
  expect(screen.queryByLabelText('Ik mínima na origem')).not.toBeInTheDocument();
  expect(recolhido(DISPARO)).not.toHaveAttribute('open');
  await abrirRecolhido(usuario, DISPARO);
  expect(screen.queryByRole('group', { name: `Disparo de ${TOMADAS}` })).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('checkbox', { name: 'Verificar o disparo' }));
  await gravado((e) => expect(e.projeto.curto!.verificarDisparo).toBe(true));
  expect(item(`Disparo de ${TOMADAS}`)).toHaveTextContent('PENDENTE');
  expect(item(TOMADAS)).toHaveTextContent('PENDENTE');
  expect(item(TOMADAS)).toHaveTextContent('O disparo no fim da linha está pendente: veja abaixo.');
  await usuario.type(campo('Ik mínima na origem'), '6');
  expect(item(`Disparo de ${TOMADAS}`)).toHaveTextContent(/Ik mínima no fim\s*\d/);
  await usuario.click(screen.getByRole('checkbox', { name: 'Verificar o disparo' }));
  await gravado((e) => expect('verificarDisparo' in e.projeto.curto!).toBe(false));
  expect(item(TOMADAS)).not.toHaveTextContent('disparo');
});

test('com o disparo reprovado, o bloco abre sozinho, com as sugestões; o disparo próprio se informa ali', async () => {
  const usuario = await abrir(estudo((p) => { p.circuitos[0].trecho.comprimento = 300; }));
  await pontos();
  expect(recolhido(DISPARO)).toHaveAttribute('open');
  expect(item(TOMADAS)).toHaveTextContent('NÃO ATENDE');
  expect(item(TOMADAS)).toHaveTextContent('O disparo no fim da linha não atende: veja abaixo.');
  const disparo = () => item(`Disparo de ${TOMADAS}`);
  expect(disparo()).toHaveTextContent(/Aumente a seção|Nenhuma seção maior/);
  expect(disparo()).toHaveTextContent('o comprimento máximo é de');
  await usuario.type(within(disparo()).getByLabelText('Disparo instantâneo próprio'), '50');
  await gravado((e) => expect(e.projeto.curto!.particulares.c1.disparo).toBe(50));
});

test('não atende por pouco: o disparo mostra a Ik mínima com as casas do motivo', async () => {
  const usuario = await abrir(estudo());
  await pontos();
  await abrirRecolhido(usuario, DISPARO);
  const disparo = () => item(`Disparo de ${TOMADAS}`);
  const minima = calcularProjeto(estudo().projeto).curto!.linhas.c1.minimaNoFim!;
  await usuario.type(within(disparo()).getByLabelText('Disparo instantâneo próprio'), (minima + 0.2).toFixed(2).replace('.', ','));
  const dita = /Ik mínima de ([\d.]+,\d+) A/.exec(disparo().textContent!)![1];
  expect(disparo()).toHaveTextContent(new RegExp(`Ik mínima no fim ${dita.replace('.', '\\.')} A`));
});

test('cada faixa diz a que In serve; no limite entre duas, vale a do menor', async () => {
  const faixa = (de: number, ate: number) => ({ de, ate, disparo: null, energia: null });
  const usuario = await abrir(soEasy9((k) => { k.disjuntores[0].correntes = [faixa(6, 10), faixa(10, 16), faixa(16, 63)]; }));
  await pontos();
  await abrirRecolhido(usuario, CATALOGOS);
  await clicar(usuario, 'Editar Easy9 6 kA');
  expect(screen.getAllByText(/^Para (o disjuntor|os disjuntores) de/).map((x) => x.textContent))
    .toEqual(['Para os disjuntores de 6 e 10 A.', 'Para o disjuntor de 16 A.', 'Para os disjuntores de 20 a 63 A.']);
});

test('os avisos do projeto ficam numa caixa só, no fim', async () => {
  await abrir(estudo());
  const caixa = await screen.findByRole('list', { name: 'Avisos do curto-circuito' });
  expect(within(caixa).getAllByRole('listitem').length).toBeGreaterThan(1);
  expect(quadroDe('QD1').compareDocumentPosition(caixa) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('origem sem nenhum quadro calculado: nada de "undefined" nem NaN', async () => {
  await abrir(estudo((p, k) => {
    p.quadros = p.quadros.slice(0, 1);
    p.circuitos = [];
    k.fonte = { modo: 'corrente', maxima: null, minima: null };
    k.particulares = {};
  }));
  await pontos();
  expect(quadroDe('QDG')).toHaveTextContent('–');
  expect(document.body).not.toHaveTextContent(/undefined|NaN/);
});

test('Verificações leva à aba certa: a fonte à do curto, o circuito ao detalhe, o geral ao quadro', async () => {
  const usuario = await abrir(estudo((_, k) => {
    k.fonte = { modo: 'corrente', maxima: 10, minima: null };
    k.particulares.c1 = FRACO;
    k.particulares['QD1:geral'] = { capacidade: { ka: 1, tensao: 380 } };
  }), 'Verificações');
  expect(screen.queryByText(/^Curto-circuito e capacidade de interrupção/)).not.toBeInTheDocument();
  expect(screen.getByText(/^Barramento e DPS na Ik do quadro/)).toBeInTheDocument();
  expect(screen.getByText(/^Não verifica seletividade, coordenação de retaguarda/)).toBeInTheDocument();
  const ir = async (nome: RegExp) => {
    await usuario.click(screen.getByRole('button', { name: 'Verificações' }));
    await usuario.click(within(screen.getByRole('list', { name: 'Pendências' })).getAllByRole('button', { name: nome })[0]);
  };
  await ir(/^Ir para Projeto/);
  expect(await screen.findByRole('checkbox', { name: 'Verificar curto-circuito' })).toBeInTheDocument();
  await ir(/disjuntor geral/);
  expect(await screen.findByRole('region', { name: 'Detalhe: Alimentador de QD1' })).toBeInTheDocument();
  await ir(/Tomadas/);
  expect(await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ })).toBeInTheDocument();
});

test('acima de 125 A, a linha da aba não diz a curva', async () => {
  await abrir(estudo((p) => { Object.assign(p.quadros[0].alimentador, { disjuntor: 160, secao: 95 }); }));
  await pontos();
  expect(within(item(PRINCIPAL)).getByText('160 A')).toBeInTheDocument();
  expect(item(PRINCIPAL)).not.toHaveTextContent('curva C');
});

test.each([
  [true, false], [false, true],
])('Verificações com disparo %s: a seletividade e os circuitos não marcados', async (disparo, soRegistrada) => {
  await abrir(estudo((_, k) => { if (!disparo) delete k.verificarDisparo; }), 'Verificações');
  expect(screen.getByText(soRegistrada ? 'Seletividade entre proteções (a curva é só registrada)' : 'Seletividade entre proteções')).toBeInTheDocument();
  expect(screen.getByText('Curto-circuito nos circuitos não marcados: eles não são analisados')).toBeInTheDocument();
});

test('sem o curto, Verificações não fala em circuitos marcados', async () => {
  await abrir(semCurto(), 'Verificações');
  expect(screen.getByText('Seletividade entre proteções (a curva é só registrada)')).toBeInTheDocument();
  expect(screen.queryByText(/circuitos não marcados/)).not.toBeInTheDocument();
});

test('retirar o disjuntor geral com dados próprios pede confirmação', async () => {
  const usuario = await abrir(estudo(), 'Quadros');
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Quadro' }), 'QD1');
  await usuario.click(screen.getByRole('button', { name: /^Alimentador: cabo/ }));
  const marca = await screen.findByRole('checkbox', { name: 'Disjuntor geral na entrada do quadro' });
  await usuario.click(marca);
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
  expect(marca).toBeChecked();
  await usuario.click(marca);
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Retirar' }));
  expect(marca).not.toBeChecked();
  await gravado((e) => expect(e.projeto.curto!.particulares['QD1:geral']).toBeUndefined());
});

test('com o cálculo desligado, o detalhe e as Verificações ficam como eram', async () => {
  const usuario = await abrir(estudo((_, k) => { k.ligado = false; }), 'Verificações');
  expect(screen.getByText(/^Curto-circuito e capacidade de interrupção/)).toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  await usuario.click(screen.getByRole('button', { name: /detalhar circuito 1/ }));
  const detalhe = await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ });
  expect(within(detalhe).queryByRole('region', { name: 'Curto-circuito' })).not.toBeInTheDocument();
  expect(detalhe).toHaveTextContent('A curva é só registrada: não é verificada.');
});

test('no celular, a consulta mostra a corrente, os disjuntores e a especificação, sem editar', async () => {
  simularCelular();
  const usuario = await abrir(estudo());
  await pontos();
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.queryByText(CATALOGOS)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Retirar da análise/ })).not.toBeInTheDocument();
  expect(item(PRINCIPAL)).toHaveTextContent(/kA do disjuntor\s*20 kA, do catálogo \(Linha A\)/);
  expect(item(TOMADAS)).toHaveTextContent('Disjuntor 1P 16 A, curva C');
  await abrirRecolhido(usuario, DISPARO);
  expect(item(`Disparo de ${TOMADAS}`)).toHaveTextContent('Ik mínima no fim');
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  const cartao = screen.getAllByRole('listitem').find((li) => within(li).queryByText(/Tomadas/, { selector: 'strong' }))!;
  expect(cartao).toHaveTextContent('Ik mínima no fim');
  expect(cartao).toHaveTextContent('Interrupção');
  expect(cartao).toHaveTextContent(/Curto no ponto\s*\d+,\d+ kA/);
  expect(cartao).toHaveTextContent(/kA do disjuntor: 20 kA, do catálogo \(Linha A\)/);
  const consulta = screen.getByRole('region', { name: 'Curto-circuito no quadro' });
  expect(consulta).toHaveTextContent(/Curto no quadro: \d+,\d+ kA/);
  expect(within(consulta).getByText(PRINCIPAL)).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('Ik máxima');
});

test('no celular, a frase do que falta aparece uma vez, curta', async () => {
  simularCelular();
  await abrir(estudo((_, k) => { k.disjuntores = []; k.particulares = { c1: { analisar: true } }; }), 'Quadros');
  const cartao = screen.getAllByRole('listitem').find((li) => within(li).queryByText(/Tomadas/, { selector: 'strong' }))!;
  expect(within(cartao).getAllByText(/Escolha um disjuntor de/)).toHaveLength(1);
  expect(cartao).not.toHaveTextContent('Escolha o kA do disjuntor');
  expect(cartao).toHaveTextContent('kA do disjuntor: –');
});

// ---- Editor de disjuntores ----

const EASY9 = () => ({ id: 'e9', ...structuredClone(LINHAS_PRONTAS.find((x) => x.nome === 'Easy9 6 kA')!) });
const soEasy9 = (mudar: (k: Curto) => void = () => {}) => estudo((_, k) => {
  k.disjuntores = [EASY9()];
  k.particulares = {};
  mudar(k);
});
const marcar = (usuario: ReturnType<typeof userEvent.setup>, nome: string) => usuario.click(screen.getByRole('checkbox', { name: nome }));
const clicar = (usuario: ReturnType<typeof userEvent.setup>, nome: string) => usuario.click(screen.getByRole('button', { name: nome }));

test('a ajuda diz o que a Ik mínima precisa incluir', async () => {
  await abrir(soEasy9((k) => { k.fonte = { modo: 'corrente', maxima: 10, minima: 6 }; }));
  expect(screen.getByText(/menor curto.*fase-neutro.*disparo.*otimista/i)).toBeInTheDocument();
});

test('a linha do transformador ao quadro aparece nos avisos da aba', async () => {
  const e = estudoQuadros({ id: 'curto', rascunhos: {}, projeto: projetoComCurto() });
  Object.assign(e.projeto.quadros[1], { transformador: transformador({ secundario: { ...e.projeto.quadros[1].alimentador, comprimento: 7 } }) });
  await abrir(e);
  expect(screen.getByRole('list', { name: 'Avisos do curto-circuito' })).toHaveTextContent(/7 m entre o transformador.*QD1.*5\.3\.5\.3 a\)/);
});

test('linha sem curva: o disjuntor não mostra a letra, e a ajuda diz que ela não entra', async () => {
  const usuario = await abrir(estudo((_, k) => {
    k.disjuntores[0].curvas = null;
    k.disjuntores[0].correntes[0].disparo = 100;
    k.particulares = { c1: { analisar: true } };
  }));
  await pontos();
  expect(item(TOMADAS)).not.toHaveTextContent(/curva [BCD]/);
  await usuario.click(within(item(TOMADAS)).getByRole('button', { name: TOMADAS }));
  const detalhe = await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ });
  expect(detalhe).toHaveTextContent('A letra não entra na conta: a linha de disjuntores usada não tem curva.');
});

// ---- Fonte preenchida sozinha ----

const resumo = () => fonte().querySelector('.resumo-da-fonte')?.textContent ?? null;
const origem = () => within(quadroDe('QDG')).getByRole('heading').querySelector('strong')!.textContent;
const automatica = (mudar: (k: Curto) => void = () => {}) => estudo((p, k) => {
  p.origem = 'trafo-ou-gerador';
  k.fonte = { ...FONTE_AUTOMATICA };
  mudar(k);
});

test('ligar basta: a corrente no quadro sem digitar nada, e uma linha dizendo o que foi suposto', async () => {
  const usuario = await abrir(estudo((p) => { delete p.curto; p.origem = 'trafo-ou-gerador'; }));
  await usuario.click(await screen.findByRole('checkbox', { name: 'Verificar curto-circuito' }));
  expect(origem()).toMatch(/^\d+,\d+ kA$/);
  expect(campo(QUEM)).toHaveValue('proprio');
  expect(campo('Tipo')).toHaveValue('oleo');
  expect(screen.getByLabelText<HTMLSelectElement>('Potência').selectedOptions[0]).toHaveTextContent(/^Automático \([\d,]+ kVA\)$/);
  expect(resumo()).toMatch(/^[\d,]+ kVA, estimado (pela demanda de|pela corrente do alimentador, que equivale a|pelo disjuntor principal de 125 A, que equivale a) [\d,]+ kVA · [\d,]+% \(ETU-109\.6\)$/);
  expect(within(fonte()).queryByLabelText('Impedância')).not.toBeInTheDocument();
  expect(within(fonte()).queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Avisos do curto-circuito' })).toHaveTextContent('Potência do transformador estimada.');
});

test('escolher outro kVA muda a corrente; "Outra…" abre o campo, que não some enquanto se digita', async () => {
  const usuario = await abrir(automatica());
  await pontos();
  const antes = origem();
  await usuario.selectOptions(campo('Potência'), '300');
  expect(origem()).not.toBe(antes);
  expect(resumo()).toBe('300 kVA · 4,5% (ETU-109.6), valores de tabela, a confirmar com a placa');
  await usuario.selectOptions(campo('Potência'), 'outra');
  await usuario.clear(campo('Potência em kVA'));
  await usuario.type(campo('Potência em kVA'), '150');
  expect(campo('Potência em kVA')).toHaveValue('150');
  await gravado((e) => expect(e.projeto.curto!.fonte).toMatchObject({ potencia: 150, deTabela: true }));
  await usuario.selectOptions(campo('Potência'), 'automatica');
  await gravado((e) => expect(e.projeto.curto!.fonte).toEqual({ ...FONTE_AUTOMATICA }));
  expect(screen.queryByLabelText('Potência em kVA')).not.toBeInTheDocument();
});

test('digitar a impedância tira as perdas da tabela; apagar não prende, e o botão volta à tabela', async () => {
  const usuario = await abrir(automatica());
  await pontos();
  const antes = origem();
  await abrirRecolhido(usuario, AJUSTAR);
  expect(fonte()).toHaveTextContent('Da tabela: 3,5%.');
  expect(within(fonte()).queryByRole('button', { name: VOLTAR })).not.toBeInTheDocument();
  await usuario.type(campo('Impedância'), '6');
  expect(origem()).not.toBe(antes);
  expect(resumo()).toMatch(/6% \(digitado\)$/);
  expect(fonte()).toHaveTextContent('As da tabela deixaram de valer.');
  await usuario.clear(campo('Impedância'));
  expect(fonte()).toHaveTextContent('Informe a impedância do transformador');
  await clicar(usuario, VOLTAR);
  expect(origem()).toBe(antes);
  await gravado((e) => expect(e.projeto.curto!.fonte).toEqual({ ...FONTE_AUTOMATICA }));
});

test('rede da rua: 150 kVA sem nada digitado, a NDU à vista e o ramal opcional; só pergunta se houver o que perder', async () => {
  const usuario = await abrir(automatica());
  await pontos();
  await usuario.selectOptions(campo(QUEM), 'rua');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(origem()).toMatch(/ kA$/);
  expect(screen.queryByLabelText('Tipo')).not.toBeInTheDocument();
  expect(resumo()).toBe('150 kVA, estimado: suposição para o transformador da rua · 3,5% (ETU-109.6)');
  expect(fonte()).toHaveTextContent('A NDU 001 da Energisa pede disjuntor de entrada de no mínimo 5 kA. O valor calculado abaixo pode pedir mais.');
  await abrirRecolhido(usuario, AJUSTAR);
  await marcar(usuario, 'Ramal, do transformador até a entrada');
  expect(fonte()).toHaveTextContent('Sem ele, o curto sai maior.');
  expect(screen.getByLabelText('Comprimento do ramal')).toBeInTheDocument();
  await usuario.selectOptions(campo(QUEM), 'proprio');
  await confirmar(usuario, TROCAR, 'Trocar');
  await gravado((e) => expect(e.projeto.curto!.fonte).toEqual({ ...FONTE_AUTOMATICA }));
});

test('com o disparo ligado, a potência estimada é pendência junto da lista, sem abrir o recolhido', async () => {
  await abrir(automatica((k) => { k.verificarDisparo = true; }));
  await pontos();
  expect(fonte()).toHaveTextContent('Informe a potência do transformador. Sem ela, o disparo dos disjuntores fica pendente.');
  expect(recolhido(AJUSTAR)).not.toHaveAttribute('open');
});

test('no celular, o mesmo resumo, sem escolhas', async () => {
  simularCelular();
  await abrir(automatica());
  await pontos();
  expect(screen.getByText(/^Transformador próprio: [\d,]+ kVA, estimado/)).toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});

const MAIOR = 'Se o transformador real for maior, o curto é maior. Confirme com a placa ou com a concessionária.';

test('origem na rua: ligar já supõe a rede; escolher o contrário avisa; a frase da estimativa fica sob o resumo', async () => {
  const usuario = await abrir(estudo((p) => { delete p.curto; p.origem = 'entrega-bt'; }));
  await usuario.click(await screen.findByRole('checkbox', { name: 'Verificar curto-circuito' }));
  expect(campo(QUEM)).toHaveValue('rua');
  expect(fonte().querySelector('.resumo-da-fonte')!.nextElementSibling).toHaveTextContent(MAIOR);
  expect(fonte()).not.toHaveTextContent('A origem do projeto é');
  await usuario.selectOptions(campo(QUEM), 'proprio');
  expect(fonte()).toHaveTextContent('A origem do projeto é ponto de entrega em baixa tensão, e aqui há transformador próprio. Confira.');
  await usuario.selectOptions(campo('Potência'), '300');
  expect(fonte()).not.toHaveTextContent(MAIOR);
});

test('o contrário também avisa; a fonte digitada na 0.7.1, não', async () => {
  await abrir(automatica((k) => { k.fonte = { ...FONTE_AUTOMATICA, alimenta: 'rua' }; }));
  await pontos();
  expect(fonte()).toHaveTextContent('A origem do projeto é transformador ou gerador próprio, e aqui há rede da rua. Confira.');
});

test('fonte digitada na 0.7.1 com a origem na rua: sem aviso', async () => {
  await abrir(estudo((p) => { p.origem = 'entrega-bt'; }));
  await pontos();
  expect(fonte()).not.toHaveTextContent('A origem do projeto é');
});

test('mudar a origem leva a fonte automática junto', async () => {
  const usuario = await abrir(automatica(), 'Cargas e demanda');
  await usuario.selectOptions(campo('Origem da instalação'), 'entrega-bt');
  await gravado((e) => expect(e.projeto.curto!.fonte).toEqual({ ...FONTE_AUTOMATICA, alimenta: 'rua' }));
});

test('disjuntor principal fixado: o resumo diz que a potência veio dele', async () => {
  await abrir(automatica((k) => { delete k.verificarDisparo; }));
  await pontos();
  expect(resumo()).toBe('112,5 kVA, estimado pelo disjuntor principal de 125 A, que equivale a 82,3 kVA · 3,5% (ETU-109.6)');
});

test('fonte da 0.7.1: o tipo não é dito até ser escolhido', async () => {
  const usuario = await abrir(estudo());
  await pontos();
  expect(campo('Tipo')).toHaveValue('');
  expect(screen.getByLabelText<HTMLSelectElement>('Tipo').selectedOptions[0]).toHaveTextContent('Não informado');
  await usuario.selectOptions(campo('Tipo'), 'oleo');
  await gravado((e) => expect(e.projeto.curto!.fonte).toMatchObject({ tipo: 'oleo' }));
});
