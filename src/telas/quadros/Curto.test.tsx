import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { banco } from '../../estudos/banco';
import type { EstudoQuadros } from '../../estudos/tipos';
import { LINHAS_PRONTAS } from '../../modulos/quadros/linhasProntas';
import type { Curto, Projeto } from '../../modulos/quadros/projeto';
import { corfio, estudoQuadros, projetoComCurto, transformador } from '../../testes/quadros';
import { limparBanco, simularCelular } from '../../testes/tela';
import { App } from '../App';
import { calcularProjeto } from '../../modulos/quadros/calculo';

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
// A linha do resultado, pelo botão que a abre; aberta, o que interessa está no grupo "Detalhe de ...", embaixo dela.
const botaoDaLinha = (nome: RegExp) => screen.getByRole('button', { name: nome, expanded: false });
const linha = (nome: RegExp) => screen.getAllByRole('row').find((r) => within(r).queryByRole('button', { name: nome }))!;
const aberta = (nome: RegExp) => screen.getByRole('group', { name: (n) => nome.test(n.replace(/^Detalhe de /, '')) });
const abrirLinha = async (usuario: ReturnType<typeof userEvent.setup>, nome: RegExp) => {
  await usuario.click(botaoDaLinha(nome));
  return () => aberta(nome);
};
const TOMADAS = /^Circuito 1 “Tomadas”$/;
const fonte = () => screen.getByRole('group', { name: 'Fonte, na origem da instalação' });
const disjuntores = () => screen.getByRole('group', { name: 'Disjuntores do projeto' });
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
  await usuario.type(within(fonte()).getByLabelText('Potência'), '150');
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
  expect(within(screen.getByRole('table', { name: 'Curto-circuito nos quadros' })).queryByText(/kA/)).not.toBeInTheDocument();

  await usuario.selectOptions(campo('Fonte informada por'), 'corrente');
  await confirmar(usuario, 'Trocar o modo da fonte', 'Trocar');
  await gravado((e) => expect(e.rascunhos.curto).toBeUndefined());
  await usuario.type(campo('Ik máxima na origem'), '10');
  expect(screen.getByText(/informe a Ik mínima na origem/)).toBeInTheDocument();
  await usuario.type(campo('Ik mínima na origem'), '6');
  await gravado((e) => expect(e.projeto.curto!.fonte).toEqual({ modo: 'corrente', maxima: 10, minima: 6 }));
  // Trocar apaga os dados do modo atual: quem desiste fica com eles.
  await usuario.selectOptions(campo('Fonte informada por'), 'transformador');
  await confirmar(usuario, 'Trocar o modo da fonte', 'Cancelar');
  expect(campo('Ik máxima na origem')).toHaveValue('10');
  await usuario.selectOptions(campo('Fonte informada por'), 'transformador');
  await confirmar(usuario, 'Trocar o modo da fonte', 'Trocar');
  expect(campo('Potência')).toHaveValue('');
  // Sem nada digitado, troca direto.
  await usuario.selectOptions(campo('Fonte informada por'), 'corrente');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('linhas de disjuntores em tabela compacta: a pronta entra uma vez, na ordem escolhida', async () => {
  const usuario = await abrir(estudo((_, k) => { k.disjuntores = []; k.particulares = {}; }));
  await screen.findByRole('checkbox', { name: 'Verificar curto-circuito' });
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
  expect(colunas).toEqual(['Ordem', 'Nome', 'Curvas', 'Capacidade', 'In', 'I²t', 'Ações']);
  const celulas = () => within(tabela()).getAllByRole('row').slice(1).map((r) => [...r.children].slice(0, 6).map((c) => c.textContent));
  expect(celulas()).toEqual([
    ['1', 'Easy9 6 kA', 'C', '10 kA até 230 V; 6 kA até 400 V', '6 a 63 A', 'não'],
    ['2', 'ComPacT NSXm E', 'sem', '25 kA até 240 V; 16 kA até 415 V; 10 kA até 440 V', '16 a 160 A (10 valores)', 'sim'],
  ]);
  expect(disjuntores()).toHaveTextContent('I²t “não”: precisa vir do fabricante.');
  expect(disjuntores().textContent!.match(/Schneider, catálogo Easy9, p. 8 a 10/g)).toHaveLength(1);
  await usuario.click(screen.getByRole('button', { name: 'Subir ComPacT NSXm E' }));
  expect(celulas().map((c) => c[1])).toEqual(['ComPacT NSXm E', 'Easy9 6 kA']);
  await usuario.click(screen.getByRole('button', { name: 'Excluir Easy9 6 kA' }));
  await confirmar(usuario, 'Excluir a linha de disjuntores', 'Excluir');
  await gravado((e) => expect(e.projeto.curto!.disjuntores.map((x) => x.nome)).toEqual(['ComPacT NSXm E']));
});

test('linha própria: digitada, com o campo por terminar prendendo, e excluída sem deixar pendência', async () => {
  const usuario = await abrir(estudo((_, k) => { k.disjuntores = []; k.particulares = {}; }));
  await usuario.click(await screen.findByRole('button', { name: 'Acrescentar uma linha própria' }));
  await usuario.type(campo('Nome da linha'), 'Minha');
  await usuario.click(screen.getByRole('button', { name: 'Acrescentar tensão' }));
  await usuario.type(campo('Até (V), tensão 1'), '400');
  await usuario.type(campo('Capacidade (kA), tensão 1'), '10');
  await usuario.click(screen.getByRole('button', { name: 'Acrescentar faixa' }));
  await usuario.type(campo('In de (A), faixa 1'), '6');
  await usuario.type(campo('In até (A), faixa 1'), '125');
  await usuario.click(screen.getByRole('checkbox', { name: 'Curva C' }));
  await usuario.click(screen.getByRole('checkbox', { name: 'Tem I²t, faixa 1' }));
  await usuario.click(screen.getByRole('button', { name: 'Acrescentar ponto, faixa 1' }));
  await usuario.type(campo('Vale a partir de (kA), faixa 1'), '1');
  await usuario.type(campo('I²t até (V), faixa 1'), '400');
  await usuario.type(campo('Ik (kA), faixa 1, ponto 1'), '10');
  await usuario.type(campo('I²t (A²s), faixa 1, ponto 1'), '20000');
  await gravado((e) => expect(e.projeto.curto!.disjuntores[0]).toMatchObject({
    nome: 'Minha', curvas: ['C'], capacidades: [{ ate: 400, ka: 10 }],
    correntes: [{ de: 6, ate: 125, disparo: null, energia: { desde: 1, tensao: 400, pontos: [{ ik: 10, i2t: 20000 }] } }],
  }));
  await usuario.type(campo('Capacidade (kA), tensão 1'), ',,');
  await gravado((e) => expect(Object.keys(e.rascunhos.curto)).toHaveLength(1));
  expect(screen.getByRole('status', { name: 'Situação do projeto' })).not.toHaveTextContent('ATENDE');
  await usuario.click(screen.getByRole('button', { name: 'Excluir Minha' }));
  await confirmar(usuario, 'Excluir a linha de disjuntores', 'Excluir');
  await gravado((e) => expect([e.rascunhos.curto, e.projeto.curto!.disjuntores]).toEqual([undefined, []]));
});

test('resultado em tabela, um grupo por quadro, fechada; a linha abre os motivos e o atalho abre o circuito', async () => {
  const usuario = await abrir(estudo());
  const tabela = await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  expect(within(tabela).getAllByRole('row').map((r) => r.firstElementChild!.textContent)).toEqual(['Ponto', 'Origem', 'QDG', 'QD1']);
  const doQdg = screen.getByRole('table', { name: 'Curto-circuito do quadro QDG' });
  expect(screen.getByRole('table', { name: 'Curto-circuito do quadro QD1' })).toBeInTheDocument();
  expect(within(doQdg).getAllByRole('columnheader').map((c) => c.textContent))
    .toEqual(['Linha', 'Disjuntor', 'Ik máx.', 'Ik mín.', 'Interrupção', 'Disparo', 'Cabo']);
  const celulas = [...linha(TOMADAS).children].map((c) => c.textContent);
  expect(celulas.slice(1, 2)).toEqual(['16 A C · Linha A']);
  expect(celulas.slice(2, 4)).toEqual([expect.stringMatching(/kA$/), expect.stringMatching(/ A$/)]);
  expect(celulas.slice(4)).toEqual(['ATENDE', 'ATENDE', 'ATENDE']);
  // Tudo atende: o filtro vem desligado, e nada vem aberto.
  expect(screen.getByRole('checkbox', { name: 'Só o que não atende ou está pendente' })).not.toBeChecked();
  expect(screen.queryByText(/Conferido no catálogo/)).not.toBeInTheDocument();
  const abaixo = await abrirLinha(usuario, TOMADAS);
  expect(abaixo()).toHaveTextContent('Conferido no catálogo do fabricante: Catálogo fictício, p. 3.');
  expect(abaixo()).toHaveTextContent('Linha de disjuntores: Linha A (Catálogo fictício, p. 1)');
  await usuario.click(screen.getByRole('button', { name: TOMADAS, expanded: true }));
  expect(screen.queryByText(/Conferido no catálogo/)).not.toBeInTheDocument();
  await abrirLinha(usuario, TOMADAS);
  await usuario.click(screen.getByRole('button', { name: 'Abrir Circuito 1 “Tomadas” em Quadros' }));
  const detalhe = await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ });
  expect(within(detalhe).getByRole('region', { name: 'Curto-circuito' })).toHaveTextContent('Conferido no catálogo');
  expect(within(detalhe).getByRole('region', { name: 'Curto-circuito' })).toHaveTextContent('Memória do curto-circuito');
});

test('com algo reprovado ou pendente, o filtro vem ligado e mostra só isso; desligado, mostra tudo', async () => {
  const usuario = await abrir(estudo((_, k) => { delete k.particulares.c1.conferido; }));
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  const filtro = screen.getByRole('checkbox', { name: 'Só o que não atende ou está pendente' });
  expect(filtro).toBeChecked();
  expect(screen.getByRole('button', { name: TOMADAS })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Alimentador de QDG' })).not.toBeInTheDocument();
  await usuario.click(filtro);
  expect(screen.getByRole('button', { name: 'Alimentador de QDG' })).toBeInTheDocument();
});

test('os avisos do projeto ficam numa caixa só, depois das tabelas dos quadros', async () => {
  await abrir(estudo());
  const caixa = await screen.findByRole('list', { name: 'Avisos do curto-circuito' });
  expect(within(caixa).getAllByRole('listitem').length).toBeGreaterThan(1);
  const ultima = screen.getByRole('table', { name: 'Curto-circuito do quadro QD1' });
  expect(ultima.compareDocumentPosition(caixa) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('pendente pelo I²t: só confere com a referência; a linha aberta não some ao passar a atender', async () => {
  const usuario = await abrir(estudo((_, k) => { delete k.particulares.c1.conferido; }));
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  const c1 = await abrirLinha(usuario, TOMADAS);
  const conferir = () => within(c1()).getByRole('button', { name: 'Conferido no catálogo' });
  expect(conferir()).toBeDisabled();
  await usuario.type(within(c1()).getByLabelText('Referência do catálogo'), '   ');
  expect(conferir()).toBeDisabled();
  await usuario.type(within(c1()).getByLabelText('Referência do catálogo'), 'Catálogo X, p. 7');
  await usuario.click(conferir());
  expect(c1()).toHaveTextContent('Conferido no catálogo do fabricante: Catálogo X, p. 7.');
  await gravado((e) => {
    const feita = e.projeto.curto!.particulares.c1.conferido!;
    expect(feita).toMatchObject({ referencia: 'Catálogo X, p. 7', secao: 4, in: 16, curva: e.projeto.circuitos[0].trecho.curva, linhaId: 'l1' });
    expect(Object.keys(feita)).toEqual(expect.arrayContaining(['ik', 'neutro', 'origemCabo', 'tensao', 'dadosDaLinha', 'proprios']));
  });
  // Outra linha, com I²t: a conferência deixa de ser o que decide; voltando à primeira, ela vale de novo.
  await usuario.selectOptions(within(c1()).getByLabelText('Linha de disjuntores'), 'l2');
  expect(c1()).toHaveTextContent('I²t do disjuntor de');
  await usuario.selectOptions(within(c1()).getByLabelText('Linha de disjuntores'), '');
  expect(c1()).toHaveTextContent('Conferido no catálogo do fabricante');
});

test('a conferência vencida diz por quê', async () => {
  const usuario = await abrir(estudo((_, k) => { k.particulares.c1.conferido!.ik = 10; }));
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  const c1 = await abrirLinha(usuario, TOMADAS);
  expect(c1()).toHaveTextContent(/A conferência do cabo no catálogo não vale mais: a corrente de curto no cabo passou de/);
});

test('valores próprios: a capacidade e o I²t levam a tensão do quadro, e apagar os tira', async () => {
  const usuario = await abrir(estudo((_, k) => { delete k.particulares.c1.conferido; }));
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  const c1 = await abrirLinha(usuario, TOMADAS);
  const nele = (rotulo: string) => within(c1()).getByLabelText(rotulo, { exact: true });
  await usuario.type(nele('Capacidade de interrupção própria'), '25');
  await usuario.type(nele('I²t próprio'), '1000');
  expect(c1()).toHaveTextContent('incompleto');
  await usuario.type(nele('Ik até onde vale o I²t'), '30');
  expect(c1()).toHaveTextContent('Valem em 380 V');
  await gravado((e) => expect(e.projeto.curto!.particulares.c1).toEqual({
    capacidade: { ka: 25, tensao: 380 }, energia: { ik: 30, i2t: 1000, tensao: 380 },
  }));
  expect(c1()).toHaveTextContent('I²t do disjuntor de 1.000 A²s');
  for (const rotulo of ['Capacidade de interrupção própria', 'I²t próprio', 'Ik até onde vale o I²t']) await usuario.clear(nele(rotulo));
  await gravado((e) => expect(e.projeto.curto!.particulares.c1).toBeUndefined());
});

test('reprovada por uma seção: a linha aberta mostra as duas listas de sugestões', async () => {
  const usuario = await abrir(estudo((p) => { p.circuitos[0].trecho.comprimento = 300; }));
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  expect(screen.queryByText(/o comprimento máximo é de|Aumente a seção/)).not.toBeInTheDocument();
  const c1 = await abrirLinha(usuario, TOMADAS);
  expect(c1()).toHaveTextContent(/Aumente a seção|Nenhuma seção maior/);
  expect(c1()).toHaveTextContent('o comprimento máximo é de');
});

test('Verificações leva à aba certa: a fonte à do curto, o circuito ao detalhe, o geral ao quadro', async () => {
  const usuario = await abrir(estudo((_, k) => {
    k.fonte = { modo: 'corrente', maxima: 10, minima: null };
    delete k.particulares.c1.conferido;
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
  expect(detalhe).toHaveTextContent('Só registrada: não é verificada.');
});

test('no celular, a consulta mostra as Ik e as verificações, sem editar', async () => {
  simularCelular();
  const usuario = await abrir(estudo());
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  expect(screen.getAllByRole('checkbox').map((c) => c.parentElement!.textContent)).toEqual(['Só o que não atende ou está pendente']);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  const c1 = await abrirLinha(usuario, TOMADAS);
  expect(c1()).toHaveTextContent('Ik mínima no fim');
  expect(within(c1()).queryByRole('combobox')).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Quadros' }));
  const cartao = screen.getAllByRole('listitem').find((li) => within(li).queryByText(/Tomadas/, { selector: 'strong' }))!;
  expect(cartao).toHaveTextContent('Ik mínima no fim');
  expect(cartao).toHaveTextContent('Interrupção');
});

// ---- Editor de disjuntores ----

const EASY9 = () => ({ id: 'e9', ...structuredClone(LINHAS_PRONTAS.find((x) => x.nome === 'Easy9 6 kA')!) });
const soEasy9 = (mudar: (k: Curto) => void = () => {}) => estudo((_, k) => {
  k.disjuntores = [EASY9()];
  k.particulares = {};
  mudar(k);
});
const editarLinha = async (usuario: ReturnType<typeof userEvent.setup>, nome = 'Easy9 6 kA') =>
  usuario.click(await screen.findByRole('button', { name: `Editar ${nome}` }));
const marcar = (usuario: ReturnType<typeof userEvent.setup>, nome: string) => usuario.click(screen.getByRole('checkbox', { name: nome }));
const clicar = (usuario: ReturnType<typeof userEvent.setup>, nome: string) => usuario.click(screen.getByRole('button', { name: nome }));

test('o I²t da faixa continua aberto ao acrescentar o primeiro ponto', async () => {
  const usuario = await abrir(soEasy9());
  await editarLinha(usuario);
  await marcar(usuario, 'Tem I²t, faixa 1');
  expect(campo('Vale a partir de (kA), faixa 1')).toBeVisible();
  await clicar(usuario, 'Acrescentar ponto, faixa 1');
  expect(campo('Ik (kA), faixa 1, ponto 1')).toBeVisible();
  expect(campo('I²t (A²s), faixa 1, ponto 1')).toBeVisible();
});

test('campo por terminar na linha: a pendência diz linha, faixa e ponto; a tabela marca; desmarcar o I²t apaga', async () => {
  const usuario = await abrir(soEasy9());
  await editarLinha(usuario);
  await marcar(usuario, 'Tem I²t, faixa 1');
  await clicar(usuario, 'Acrescentar ponto, faixa 1');
  await usuario.type(campo('Ik (kA), faixa 1, ponto 1'), '3x');
  await usuario.type(campo('Até (V), tensão 1'), 'x');
  const tabela = screen.getByRole('table', { name: 'Linhas de disjuntores' });
  expect(within(tabela).getByRole('rowheader', { name: /Easy9 6 kA.*Campo por terminar/ })).toBeInTheDocument();
  await clicar(usuario, 'Verificações');
  expect(screen.getByRole('list', { name: 'Pendências' })).toHaveTextContent('Curto-circuito: linha “Easy9 6 kA”, faixa 1, ponto 1, Ik (kA): “3x” não é um número claro.');
  expect(screen.getByRole('list', { name: 'Pendências' })).toHaveTextContent('linha “Easy9 6 kA”, tensão 1, Até (V): “230x”');
  await clicar(usuario, 'Curto-circuito');
  await editarLinha(usuario);
  await marcar(usuario, 'Tem I²t, faixa 1');
  await confirmar(usuario, 'Retirar o I²t', 'Retirar');
  await gravado((e) => expect(Object.keys(e.rascunhos.curto!)).toEqual(['disjuntores.e9.capacidades.0.ate']));
});

test('confirmações: excluir a linha, tirar o I²t com pontos e tirar o cabo da fonte preenchido', async () => {
  const usuario = await abrir(soEasy9((k) => {
    k.disjuntores[0].correntes[0].energia = { desde: 3, tensao: 400, pontos: [{ ik: 8, i2t: 20000 }] };
  }));
  await editarLinha(usuario);
  await marcar(usuario, 'Tem I²t, faixa 1');
  await confirmar(usuario, 'Retirar o I²t', 'Cancelar');
  expect(screen.getByRole('checkbox', { name: 'Tem I²t, faixa 1' })).toBeChecked();
  await clicar(usuario, 'Excluir Easy9 6 kA');
  await confirmar(usuario, 'Excluir a linha de disjuntores', 'Cancelar');
  expect(screen.getByRole('button', { name: 'Excluir Easy9 6 kA' })).toBeInTheDocument();
  await marcar(usuario, 'Há um cabo do transformador até a origem');
  await confirmar(usuario, 'Retirar o cabo da fonte', 'Retirar');
  await gravado((e) => expect(e.projeto.curto!.fonte).toMatchObject({ cabo: null }));
  // Recém-marcado, sem nada: sai sem perguntar.
  await marcar(usuario, 'Há um cabo do transformador até a origem');
  await marcar(usuario, 'Há um cabo do transformador até a origem');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('faixa com vários In: avisa de que valor digitar e divide por In, sem copiar o I²t', async () => {
  const usuario = await abrir(soEasy9());
  await editarLinha(usuario);
  expect(disjuntores()).toHaveTextContent('Digite os valores do maior In desta faixa.');
  await clicar(usuario, 'Dividir por In, faixa 1');
  await gravado((e) => expect(e.projeto.curto!.disjuntores[0].correntes.map((x) => [x.de, x.ate, x.energia])).toEqual([
    [6, 10, null], [10, 16, null], [16, 20, null], [20, 25, null], [25, 32, null], [32, 40, null], [40, 50, null], [50, 63, null],
  ]));
  expect(screen.queryByRole('button', { name: /^Dividir por In/ })).not.toBeInTheDocument();
  // A tabela continua a dizer o que a linha cobre.
  expect(within(screen.getByRole('table', { name: 'Linhas de disjuntores' })).getByRole('cell', { name: '6 a 63 A' })).toBeInTheDocument();
});

test('as ajudas dizem o que a Ik mínima precisa incluir e que o retardo intencional fica fora', async () => {
  const usuario = await abrir(soEasy9((k) => { k.fonte = { modo: 'corrente', maxima: 10, minima: 6 }; }));
  expect(screen.getByText(/menor curto.*fase-neutro.*disparo.*otimista/i)).toBeInTheDocument();
  await editarLinha(usuario);
  expect(disjuntores()).toHaveTextContent(/retardo intencional/);
});

test('a linha do transformador ao quadro aparece nos avisos da aba', async () => {
  const e = estudoQuadros({ rascunhos: {}, projeto: projetoComCurto() });
  Object.assign(e.projeto.quadros[1], { transformador: transformador({ secundario: { ...e.projeto.quadros[1].alimentador, comprimento: 7 } }) });
  await abrir(e);
  expect(screen.getByRole('list', { name: 'Avisos do curto-circuito' })).toHaveTextContent(/7 m entre o transformador.*QD1.*5\.3\.5\.3 a\)/);
});

test('cada faixa diz a que In serve; no limite entre duas, vale a do menor', async () => {
  const usuario = await abrir(soEasy9());
  await editarLinha(usuario);
  expect(disjuntores()).toHaveTextContent('Para os disjuntores de 6 a 63 A.');
  await clicar(usuario, 'Dividir por In, faixa 1');
  const ditos = screen.getAllByText(/^Para (o disjuntor|os disjuntores) de/).map((x) => x.textContent);
  expect(ditos).toEqual(['Para os disjuntores de 6 e 10 A.', ...[16, 20, 25, 32, 40, 50, 63].map((x) => `Para o disjuntor de ${x} A.`)]);
});

test.each<[string, (k: Curto) => void, Record<string, string>?]>([
  ['fonte', (k) => { k.disjuntores[0].correntes[0].energia = { desde: 0, tensao: 0, pontos: [], fonte: 'Curva X' }; }],
  ['limites', (k) => { k.disjuntores[0].correntes[0].energia = { desde: 3, tensao: 0, pontos: [] }; }],
  ['rascunho', (k) => { k.disjuntores[0].correntes[0].energia = { desde: 0, tensao: 0, pontos: [] }; }, { 'disjuntores.e9.correntes.0.energia.desde': '3x' }],
])('dividir por In e tirar o I²t perguntam quando há %s dele', async (_, mudar, rascunho) => {
  const e = soEasy9(mudar);
  if (rascunho) e.rascunhos = { curto: rascunho };
  const usuario = await abrir(e);
  await editarLinha(usuario);
  await marcar(usuario, 'Tem I²t, faixa 1');
  await confirmar(usuario, 'Retirar o I²t', 'Cancelar');
  await clicar(usuario, 'Dividir por In, faixa 1');
  await confirmar(usuario, 'Dividir por In', 'Dividir');
  expect(screen.getByLabelText('In de (A), faixa 8')).toBeInTheDocument();
});

test('fonte do I²t apagada é o mesmo que ausente', async () => {
  const energia = { desde: 0.1, tensao: 440, pontos: [{ ik: 20, i2t: 20000 }] };
  const usuario = await abrir(soEasy9((k) => { k.disjuntores[0].correntes[0].energia = structuredClone(energia); }));
  await editarLinha(usuario);
  await usuario.type(campo('Fonte do I²t, faixa 1'), 'X');
  await gravado((e) => expect(e.projeto.curto!.disjuntores[0].correntes[0].energia!.fonte).toBe('X'));
  await usuario.clear(campo('Fonte do I²t, faixa 1'));
  await gravado((e) => expect(e.projeto.curto!.disjuntores[0].correntes[0].energia).toStrictEqual(energia));
});

test('excluir uma faixa não passa o aberto ou fechado dela para a seguinte', async () => {
  const usuario = await abrir(soEasy9((k) => {
    const com = (de: number, ate: number) => ({ de, ate, disparo: null, energia: { desde: 0.1, tensao: 440, pontos: [{ ik: 20, i2t: 20000 }] } });
    k.disjuntores[0].correntes = [com(6, 10), com(10, 16), com(16, 63)];
  }));
  await editarLinha(usuario);
  const estados = () => [1, 2, 3].flatMap((n) => screen.queryByText(new RegExp(`^I²t da faixa ${n}:`))?.closest('details')!.open ?? []);
  expect(estados()).toEqual([false, false, false]);
  await usuario.click(screen.getByText(/^I²t da faixa 2:/));
  await waitFor(() => expect(estados()).toEqual([false, true, false]));
  await clicar(usuario, 'Excluir faixa 1');
  await waitFor(() => expect(estados()).toEqual([true, false]));
  await clicar(usuario, 'Excluir faixa 1');
  await waitFor(() => expect(estados()).toEqual([false]));
});

test('a fonte do I²t tem campo próprio; em branco, o detalhe diz que não foi informada', async () => {
  const usuario = await abrir(soEasy9((k) => {
    k.disjuntores[0].correntes[0].energia = { desde: 0.1, tensao: 440, pontos: [{ ik: 20, i2t: 20000 }] };
  }));
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  const c1 = await abrirLinha(usuario, TOMADAS);
  expect(c1()).toHaveTextContent('fonte do I²t não informada');
  await editarLinha(usuario);
  await usuario.type(campo('Fonte do I²t, faixa 1'), 'Curva do fabricante');
  expect(aberta(TOMADAS)).toHaveTextContent('Fonte do I²t: Curva do fabricante');
  await gravado((e) => expect(e.projeto.curto!.disjuntores[0].correntes[0].energia!.fonte).toBe('Curva do fabricante'));
});

test('linha sem curva: a coluna do disjuntor não mostra a letra, e a ajuda da curva diz que ela não entra', async () => {
  const usuario = await abrir(estudo((_, k) => {
    k.disjuntores[0].curvas = null;
    k.disjuntores[0].correntes[0].disparo = 100;
    k.particulares = {};
  }));
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  expect(within(linha(TOMADAS)).getByRole('cell', { name: '16 A · Linha A' })).toBeInTheDocument();
  await abrirLinha(usuario, TOMADAS);
  expect(aberta(TOMADAS)).not.toHaveTextContent(/curva [BCD]/);
  await clicar(usuario, 'Abrir Circuito 1 “Tomadas” em Quadros');
  const detalhe = await screen.findByRole('region', { name: /^Detalhe: Circuito 1/ });
  expect(detalhe).toHaveTextContent('Não entra na conta: a linha de disjuntores usada não tem curva.');
});

test('não atende por pouco: a coluna e os quadros mostram as casas do motivo', async () => {
  const usuario = await abrir(estudo());
  await screen.findByRole('table', { name: 'Curto-circuito nos quadros' });
  const minima = calcularProjeto(estudo().projeto).curto!.linhas.c1.minimaNoFim!;
  const c1 = await abrirLinha(usuario, TOMADAS);
  await usuario.type(within(c1()).getByLabelText('Disparo instantâneo próprio'), (minima + 0.2).toFixed(2).replace('.', ','));
  const dita = /Ik mínima de ([\d.]+,\d+) A/.exec(c1().textContent!)![1];
  expect(within(linha(TOMADAS)).getByRole('cell', { name: new RegExp(`${dita.replace('.', '\\.')} A$`) })).toBeInTheDocument();
  expect(c1()).toHaveTextContent(new RegExp(`Ik mínima no fim${dita.replace('.', '\\.')} A`));
});
