import { calcular, type Entrada } from '../modulos/queda-tensao/calculo';
import type { Instalacao } from '../modulos/ampacidade/calculo';
import type { EstudoQueda } from '../estudos/tipos';
import { cabo, comInstalacao, entrada, estudo, instalacao } from '../testes/dados';
import {
  avaliar, camposDoCabo, camposDoCenario, cenarioComCampos, comMudanca, escolhaDoCabo, PADROES, trocaDeSistema, type Campos,
} from './campos';
import { avisoDe, avisosDaInstalacao, CAMPOS_INST, dispensarAviso, instalacaoDosCampos, opcoesInst, podeConferir, rotuloDe, valorInst, visivel, type CampoInst } from './camposInstalacao';
import { exportarEstudo } from '../estudos/arquivo';

const cenario = (e: Entrada) => ({ id: 'c1', nome: 'C', entrada: e, rascunho: null });
const abrir = (e: Entrada) => camposDoCenario(cenario(e));
const reabrir = (c: Campos) => camposDoCenario(cenarioComCampos({ id: 'c1', nome: 'C', entrada: null, rascunho: null }, c));
const BWF = 'Corfio BWF Flexível 750 V';
const pvc = cabo({ id: 'pvc', origem: BWF, isolacao: 'PVC' });
const hepr = cabo({ id: 'hepr', origem: 'Corfio HEPR Flexível 0,6/1 kV unipolar', isolacao: 'HEPR' });
const tripolar = cabo({ id: 'tri', origem: 'Prysmian GSette', arranjo: 'Cabo tripolar', isolacao: 'HEPR' });

const novo = (mudanca: Campos = {}): Campos => [
  { sistema: 'bi', tensao: '220', corrente: '10', comprimento: '10', limitePct: '4' }, escolhaDoCabo(pvc), mudanca,
].reduce(comMudanca, PADROES);
const inst = (c: Campos) => avaliar(c).entrada?.instalacao;

describe('ida e volta da instalação', () => {
  test.each<[string, Partial<Instalacao>, Partial<Entrada>]>([
    ['caso do projeto', {}, {}],
    ['classe, 4 carregados, temperatura quebrada', { classe: 70, condutoresCarregados: 4, temperatura: 32.5, circuitos: 3 }, { cabo: hepr }],
    ['condição de V/De', { metodo: '21-2', tipoCabo: 'unipolar' }, {}],
    ['F em plano', { metodo: '13', tipoCabo: 'unipolar', condutoresCarregados: 3, disposicao: 'plano', agrupamento: 'bandeja-perfurada' }, {}],
    ['G vertical', { metodo: '18', tipoCabo: 'unipolar', disposicao: 'vertical', circuitos: 1 }, {}],
    ['dutos no solo', { metodo: '61', tipoCabo: 'multipolar', agrupamento: 'eletrodutos-enterrados', circuitos: 3, distancia: '1,0', temperatura: 25, resistividadeSolo: 1.5 }, {}],
    ['direto no solo', { metodo: '63', tipoCabo: 'unipolar', agrupamento: 'diretamente-enterrados', circuitos: 2, distancia: 'diametro', temperatura: 20, resistividadeSolo: 2.5 }, {}],
    ['mesmo duto no solo', { metodo: '61A', tipoCabo: 'unipolar', agrupamento: 'feixe', circuitos: 2, temperatura: 20, resistividadeSolo: 3 }, {}],
  ])('%s', (_, i, dados) => {
    const original = comInstalacao({ instalacao: instalacao(i), ...dados });
    expect(calcular(original).ok).toBe(true);
    expect(avaliar(abrir(original)).entrada).toEqual(original);
    // Editar outro campo não perde nem muda a instalação.
    const editado = cenarioComCampos(cenario(original), comMudanca(abrir(original), { comprimento: '11' }));
    expect(editado.entrada).toEqual({ ...original, comprimento: 11 });
  });

  test('sem instalação, continua sem o campo', () => {
    expect(avaliar(abrir(entrada())).entrada).toEqual(entrada());
    expect(avaliar(abrir(entrada())).entrada).not.toHaveProperty('instalacao');
  });

  test('o que o cálculo recusa abre como está, com o erro no campo', () => {
    const c = abrir(comInstalacao({ sistema: 'tri' }));
    expect(valorInst('instCarregados', c)).toBe('2');
    expect(avaliar(c).erros).toHaveProperty('instCarregados');
  });

  test('o rascunho guarda as escolhas', () => {
    const c = novo({ instMetodo: '7', instCircuitos: '15', comprimento: '' });
    const { rascunho, entrada: e } = cenarioComCampos(cenario(entrada()), c);
    expect(e).toBeNull();
    const reaberto = camposDoCenario({ id: 'x', nome: '', entrada: null, rascunho });
    expect(inst(comMudanca(reaberto, { comprimento: '10' }))).toMatchObject({ metodo: '7', circuitos: 15 });
  });
});

describe('sugestões', () => {
  test('vêm do cabo e do sistema até o usuário trocar', () => {
    let c = novo({ instMetodo: '7' });
    expect(inst(c)).toEqual({
      metodo: '7', tipoCabo: 'isolado', classe: 70, condutoresCarregados: 2, agrupamento: 'feixe', circuitos: 1, temperatura: 30,
    });
    c = comMudanca(comMudanca(c, { sistema: 'tri' }), escolhaDoCabo(hepr));
    expect(inst(c)).toMatchObject({ tipoCabo: 'unipolar', classe: 90, condutoresCarregados: 3 });
    expect(avisosDaInstalacao(c)).toEqual([]);
  });

  test('a escolha do usuário fica ao mudar outro campo', () => {
    let c = novo({ instMetodo: '7' });
    c = ([{ instTipoCabo: 'unipolar' }, { instCarregados: '3' }, { instCircuitos: '4' }, { instTemperaturaAr: '40' }] as Campos[]).reduce(comMudanca, c);
    c = ([escolhaDoCabo(hepr), { sistema: 'tri' }, { sistema: 'mono' }, escolhaDoCabo(pvc), { instMetodo: '3' }] as Campos[]).reduce(comMudanca, c);
    expect(inst(c)).toMatchObject({ metodo: '3', tipoCabo: 'unipolar', condutoresCarregados: 3, circuitos: 4, temperatura: 40 });
    expect(avisosDaInstalacao(c).map((k) => avisoDe(k, c)).join()).not.toMatch(/trocou|desfez/);
  });

  test('2 carregados em trifásico voltam a 3, com aviso', () => {
    // Escolhido 4 e de volta a 2: passa a ser do usuário.
    const c = ([{ instCarregados: '4' }, { instCarregados: '2' }, { sistema: 'tri' }] as Campos[]).reduce(comMudanca, novo({ instMetodo: '7' }));
    expect(inst(c)!.condutoresCarregados).toBe(3);
    expect(avisoDe('instCarregados', c)).toMatch(/trocou 2 por 3.*trifásico/);
    // O aviso sai quando o usuário trata do campo.
    expect(avisoDe('instCarregados', comMudanca(c, { instCarregados: '4' }))).toBe('');
  });

  test('classe 90 informada à mão não passa para um cabo de 70 °C', () => {
    const semClasse = cabo({ id: 's', origem: BWF, isolacao: 'não se aplica' });
    let c = novo({ ...escolhaDoCabo(semClasse), instMetodo: '7' });
    expect(avaliar(c).erros).toHaveProperty('instClasse');
    c = comMudanca(c, { instClasse: '90' });
    expect(inst(c)!.classe).toBe(90);
    c = comMudanca(c, escolhaDoCabo(pvc));
    expect(inst(c)!.classe).toBe(70);
    expect(avisoDe('instClasse', c)).toMatch(/trocou 90 °C por 70 °C/);
  });

  test('agrupamento que o método não admite volta à sugestão, com aviso', () => {
    let c = novo({ ...escolhaDoCabo(hepr), instMetodo: '13' });
    c = comMudanca(comMudanca(c, { instAgrupamento: 'bandeja-perfurada' }), { instMetodo: '12' });
    expect(inst(c)!.agrupamento).toBe('feixe');
    expect(avisoDe('instAgrupamento', c)).toMatch(/Camada única em bandeja perfurada.*Mesmo eletroduto ou feixe/);
  });

  test('a distância e a disposição que deixam de existir voltam a "Escolha…", com aviso', () => {
    let c = novo({ ...escolhaDoCabo(hepr), instMetodo: '61A' });
    c = ([{ instAgrupamento: 'eletrodutos-enterrados' }, { instCircuitos: '2' }, { instDistancia: '1,0' }, { instMetodo: '63' }] as Campos[]).reduce(comMudanca, c);
    expect(valorInst('instDistancia', c)).toBe('');
    expect(avisoDe('instDistancia', c)).not.toBe('');
    expect(avaliar(c).erros).toHaveProperty('instDistancia');

    c = ([{ instMetodo: '13' }, { instCircuitos: '1' }, { instCarregados: '3' }, { instDisposicao: 'plano' }, { instMetodo: '18' }] as Campos[]).reduce(comMudanca, c);
    expect(valorInst('instDisposicao', c)).toBe('');
    expect(avisoDe('instDisposicao', c)).not.toBe('');
  });

  test('circuitos que o novo método recusa voltam a 1 e o aviso diz quantos eram', () => {
    let c = novo({ ...escolhaDoCabo(hepr), instMetodo: '15' });
    c = ([{ instCircuitos: '3' }, { instMetodo: '18' }] as Campos[]).reduce(comMudanca, c);
    expect(valorInst('instCircuitos', c)).toBe('1');
    expect(avisoDe('instCircuitos', c)).toMatch(/trocou 3 por 1.*Confira/);
    // Um dado que o usuário digitou não é trocado por outro menos seguro com o resultado à vista: falta conferir,
    // também depois de reabrir.
    c = comMudanca(c, { instDisposicao: 'horizontal' });
    const salvo = cenarioComCampos(cenario(entrada()), c);
    expect(salvo.entrada).toBeNull();
    c = camposDoCenario(salvo);
    expect(Object.keys(avaliar(c).erros!)).toEqual(['instCircuitos']);
    expect(inst(comMudanca(c, dispensarAviso('instCircuitos')))!.circuitos).toBe(1);
    expect(inst(comMudanca(c, { instCircuitos: '1' }))!.circuitos).toBe(1);
    expect(inst(comMudanca(c, { instMetodo: '3' }))).toBeUndefined();
  });

  test('o que já estava recusado não é trocado ao mudar outro campo', () => {
    const c = ([{ instTemperaturaAr: '65' }, { comprimento: '20' }, { instCircuitos: '' }, { instMetodo: '3' }] as Campos[]).reduce(comMudanca, novo({ instMetodo: '7' }));
    expect(valorInst('instTemperaturaAr', c)).toBe('65');
    expect(valorInst('instCircuitos', c)).toBe('');
    expect(Object.keys(avaliar(c).erros!).sort()).toEqual(['instCircuitos', 'instTemperaturaAr']);
  });

  test('a temperatura do ar não passa para o solo, nem a do solo para o ar', () => {
    let c = novo({ ...escolhaDoCabo(hepr), instMetodo: '3', instTemperaturaAr: '45' });
    c = comMudanca(c, { instMetodo: '61A' });
    expect(inst(c)).toMatchObject({ temperatura: 20, resistividadeSolo: 2.5 });
    c = comMudanca(comMudanca(c, { instTemperaturaSolo: '25' }), { instMetodo: '3' });
    expect(inst(c)!.temperatura).toBe(45);
    expect(inst(c)).not.toHaveProperty('resistividadeSolo');
  });

  test('campo escondido não entra na instalação', () => {
    let c = novo({ ...escolhaDoCabo(hepr), instMetodo: '61A' });
    c = ([{ instAgrupamento: 'eletrodutos-enterrados' }, { instDistancia: '0,5' }, { instResistividade: '3' },
      { instMetodo: '13' }, { instCarregados: '3' }, { instDisposicao: 'plano' }, { instMetodo: '7' }] as Campos[]).reduce(comMudanca, c);
    expect(Object.keys(inst(c)!).sort()).toEqual(
      ['agrupamento', 'circuitos', 'classe', 'condutoresCarregados', 'metodo', 'temperatura', 'tipoCabo']);
  });

  test('num estudo reaberto, os condutores carregados não diminuem sozinhos, por mais vezes que se reabra', () => {
    let c = novo({ ...escolhaDoCabo({ ...pvc, secao: 2.5 }), corrente: '22', instMetodo: '7' });
    c = comMudanca(comMudanca(c, { instCarregados: '3' }), { sistema: 'tri' });
    c = comMudanca(reabrir(c), { sistema: 'bi' });
    expect(avisoDe('instCarregados', c)).toMatch(/está em 3.*sugestão para o sistema escolhido é 2/);
    for (let i = 0; i < 3; i++) {
      expect(inst(c)!.condutoresCarregados).toBe(3);
      expect(avaliar(c).resultado).toMatchObject({ atende: false });
      expect(avaliar(c).resultado!.ampacidade!.iz).toBeCloseTo(21);
      c = reabrir(comMudanca(comMudanca(reabrir(c), { sistema: 'tri' }), { sistema: 'mono' }));
    }
    // Nem passando por "Não verificar". De volta ao trifásico, a nota perde o sentido.
    c = ([{ sistema: 'tri' }, { instMetodo: '' }, { sistema: 'bi' }, { instMetodo: '7' }] as Campos[]).reduce(comMudanca, c);
    expect(inst(c)!.condutoresCarregados).toBe(3);
    expect(avisoDe('instCarregados', comMudanca(c, { sistema: 'tri' }))).toBe('');
    expect(inst(comMudanca(c, { instCarregados: '2' }))!.condutoresCarregados).toBe(2);
  });

  test('o aviso de troca acompanha o valor que vale, ou sai', () => {
    const semClasse = cabo({ id: 's', origem: BWF, isolacao: 'XPTO' });
    let c = novo({ ...escolhaDoCabo(semClasse), instMetodo: '7', instClasse: '90' });
    c = comMudanca(c, escolhaDoCabo(pvc));
    expect(avisoDe('instClasse', c)).toMatch(/trocou 90 °C por 70 °C/);
    c = comMudanca(c, escolhaDoCabo(hepr));
    expect(inst(c)!.classe).toBe(90);
    expect(avisoDe('instClasse', c)).toBe('');

    c = ([{ instCarregados: '4' }, { instCarregados: '2' }, { sistema: 'tri' }, { sistema: 'bi' }] as Campos[]).reduce(comMudanca, novo({ instMetodo: '7' }));
    expect(inst(c)!.condutoresCarregados).toBe(2);
    expect(avisoDe('instCarregados', c)).toBe('');

    c = novo({ ...escolhaDoCabo(hepr), instMetodo: '13' });
    c = ([{ instAgrupamento: 'bandeja-perfurada' }, { instMetodo: '12' }, { instMetodo: '63' }] as Campos[]).reduce(comMudanca, c);
    expect(avisoDe('instAgrupamento', c)).toMatch(/trocou Camada única em bandeja perfurada por Diretamente enterrados/);
  });

  test('campo que não estava no arquivo: sem resultado até conferir ou digitar, por mais que se reabra', () => {
    let c = novo({ ...escolhaDoCabo({ ...hepr, secao: 2.5 }), corrente: '26', instMetodo: '3', instTemperaturaAr: '50' });
    expect(avaliar(c).resultado).toMatchObject({ atende: false });
    c = comMudanca(reabrir(comMudanca(c, { instMetodo: '61A' })), { instMetodo: '3' });
    for (let i = 0; i < 3; i++, c = reabrir(c)) {
      expect(avisoDe('instTemperaturaAr', c)).toMatch(/está em 30.*não está no arquivo/);
      expect(avaliar(c)).toMatchObject({ resultado: null, erros: { instTemperaturaAr: expect.stringMatching(/não está no arquivo.*Conferi/) } });
      expect(cenarioComCampos(cenario(entrada()), c).entrada).toBeNull();
    }
    for (const mudanca of [dispensarAviso('instTemperaturaAr'), { instTemperaturaAr: '30' }]) {
      const conferido = comMudanca(c, mudanca);
      expect(avisosDaInstalacao(conferido)).toEqual([]);
      expect(avaliar(conferido).resultado).toMatchObject({ atende: true });
    }
  });

  test('instalação que não estava no arquivo: um aviso só, que digitar os circuitos não dispensa', () => {
    let c = novo({ ...escolhaDoCabo({ ...pvc, secao: 2.5 }), corrente: '22', instMetodo: '7' });
    c = ([{ instCircuitos: '15' }, { instCarregados: '3' }, { instMetodo: '' }] as Campos[]).reduce(comMudanca, c);
    expect(avisosDaInstalacao(comMudanca(c, { instMetodo: '7' }))).toEqual([]); // na mesma sessão nada se perdeu
    c = reabrir(c);
    expect(avisosDaInstalacao(c)).toEqual([]);
    expect(avaliar(c).resultado).not.toBeNull();
    c = reabrir(comMudanca(c, { instMetodo: '7' }));
    expect(avisosDaInstalacao(c)).toEqual(['instCircuitos']);
    expect(avisoDe('instCircuitos', c)).toMatch(/está em 1\..*não está no arquivo.*condutores carregados, o agrupamento e a temperatura/);
    expect(avaliar(c).resultado).toBeNull();

    c = reabrir(comMudanca(c, { instCircuitos: '1' }));
    expect(avisoDe('instCircuitos', c)).toMatch(/^A instalação não está no arquivo.*condutores carregados, o agrupamento e a temperatura/);
    expect(avaliar(c)).toMatchObject({ resultado: null, erros: { instCircuitos: expect.stringMatching(/Conferi/) } });

    c = comMudanca(c, dispensarAviso('instCircuitos'));
    expect(avisosDaInstalacao(c)).toEqual([]);
    expect(avaliar(c).resultado).not.toBeNull();
    // Conferido no ar: os dados do solo ainda não foram vistos.
    c = comMudanca(c, { instMetodo: '61A' });
    expect(avisosDaInstalacao(c)).toEqual(['instTemperaturaSolo', 'instResistividade']);
    expect(avaliar(c).resultado).toBeNull();
  });

  test('no solo, o aviso da instalação que não estava no arquivo inclui a resistividade', () => {
    const c = comMudanca(reabrir(novo(escolhaDoCabo(hepr))), { instMetodo: '61A' });
    expect(avisosDaInstalacao(c)).toEqual(['instCircuitos']);
    expect(avisoDe('instCircuitos', c)).toMatch(/a temperatura e a resistividade do solo/);
    expect(avaliar(comMudanca(c, dispensarAviso('instCircuitos'))).resultado).not.toBeNull();
  });

  test('o motivo só é dito enquanto vale', () => {
    let c = ([{ instCircuitos: '3' }, { instMetodo: '18' }] as Campos[]).reduce(comMudanca, novo({ ...escolhaDoCabo(hepr), instMetodo: '15' }));
    expect(avisoDe('instCircuitos', c)).toMatch(/trocou 3 por 1\..*método G/);
    c = comMudanca(c, { instMetodo: '15' });
    expect(avisoDe('instCircuitos', c)).toBe('Circuitos agrupados: o app trocou 3 por 1. Confira antes de usar o resultado.');
    expect(avaliar(c).resultado).toBeNull();
    expect(avisoDe('instCircuitos', comMudanca(c, { instMetodo: '18' }))).toMatch(/método G/);

    c = comMudanca(novo({ ...escolhaDoCabo(hepr), instMetodo: '7', instTemperaturaAr: '65' }), escolhaDoCabo(pvc));
    expect(avisoDe('instTemperaturaAr', c)).toMatch(/trocou 65 por 30\..*60/);
    c = comMudanca(c, escolhaDoCabo(hepr));
    expect(avisoDe('instTemperaturaAr', c)).toBe('Temperatura ambiente: o app trocou 65 por 30. Confira antes de usar o resultado.');

    const xpto = escolhaDoCabo(cabo({ id: 's', origem: BWF, isolacao: 'XPTO' }));
    c = ([escolhaDoCabo(pvc), xpto] as Campos[]).reduce(comMudanca, novo({ ...xpto, instMetodo: '7', instClasse: '90' }));
    expect(avisoDe('instClasse', c)).toBe('Classe da isolação: o app desfez a escolha 90 °C. Confira antes de usar o resultado.');
  });

  test.each([undefined, 0])('resistividade gravada como %s no solo abre vazia, com o erro', (resistividadeSolo) => {
    const i = instalacao({ metodo: '61A', tipoCabo: 'unipolar', circuitos: 1, temperatura: 20, ...(resistividadeSolo === 0 && { resistividadeSolo }) });
    const c = abrir(comInstalacao({ instalacao: i }));
    expect(valorInst('instResistividade', c)).toBe('');
    expect(avaliar(c).erros).toHaveProperty('instResistividade');
  });

  test('sequências ao acaso: todo aviso que diz um valor diz o do cálculo, e nenhum resultado fica menos seguro que o último dado digitado', () => {
    let semente = 7;
    const sorteio = (n: number) => { semente = (semente * 48271) % 2147483647; return semente % n; };
    const um = <T,>(lista: T[]) => lista[sorteio(lista.length)];
    const xpto = cabo({ id: 's', origem: BWF, isolacao: 'XPTO' });
    const cabos = [pvc, hepr, tripolar, xpto].map(escolhaDoCabo);
    const valores: Record<CampoInst, string[]> = {
      instTipoCabo: ['isolado', 'unipolar', 'multipolar'], instClasse: ['70', '90'], instCarregados: ['2', '3', '4'],
      instAgrupamento: ['feixe', 'bandeja-perfurada', 'leito', 'eletrodutos-enterrados'],
      instDisposicao: ['trifolio', 'plano', 'horizontal', 'vertical'], instDistancia: ['nula', '0,5', '1,0'],
      instCircuitos: ['1', '3', '25', ''], instTemperaturaAr: ['30', '50', '70'], instTemperaturaSolo: ['20', '35'],
      instResistividade: ['1', '2,5', '3'],
    };
    const doCalculo = (campo: CampoInst, c: Campos): string => {
      const i = instalacaoDosCampos(c)!;
      return String({
        instTipoCabo: i.tipoCabo, instClasse: i.classe || '', instCarregados: i.condutoresCarregados,
        instAgrupamento: i.agrupamento, instDisposicao: i.disposicao ?? '', instDistancia: i.distancia ?? '',
        instCircuitos: i.circuitos, instTemperaturaAr: i.temperatura, instTemperaturaSolo: i.temperatura,
        instResistividade: String(i.resistividadeSolo).replace('.', ','),
      }[campo]);
    };
    // Em todos estes, o número menor dá mais capacidade.
    const numericos = ['instCircuitos', 'instTemperaturaAr', 'instTemperaturaSolo', 'instResistividade'] as const;
    const vigiados: CampoInst[] = [...numericos, 'instCarregados'];
    const numero = (texto: string) => Number(texto.replace(',', '.'));
    let vistos = 0;
    let conferidos = 0;
    let paralelos = 0;
    let resultados = 0;
    for (let rodada = 0; rodada < 220; rodada++) {
      let c = novo(um(cabos));
      let reaberto = false;
      const digitado: Partial<Record<CampoInst, string>> = {}; // o último que o usuário digitou ou confirmou
      for (let passo = 0; passo < 14; passo++) {
        const antes = c;
        const campo = um([...CAMPOS_INST]);
        const mudanca: Campos = um([
          { sistema: um(['tri', 'bi', 'mono', 'cc']) }, um(cabos), { instMetodo: um(['', '7', '8', '12', '13', '18', '61', '61A', '63']) },
          { [campo]: um(valores[campo]) }, { [campo]: um(valores[campo]) }, { condutores: um(['1', '2', '4']) },
          { condutores: '2', instCircuitos: '1' },
        ] as Campos[]);
        if (sorteio(8) === 0) {
          c = reabrir(c);
          reaberto ||= Boolean(c.instReaberta);
        } else if (sorteio(6) === 0 && avisosDaInstalacao(c).some((k) => podeConferir(k, c))) {
          const k = um(avisosDaInstalacao(c).filter((f) => podeConferir(f, c)));
          // O aviso da instalação toda pede para conferir os outros campos à vista.
          const lidos = /instalação não está no arquivo/.test(avisoDe(k, c)) ? vigiados.filter((f) => visivel(f, c)) : [k];
          for (const f of lidos) delete digitado[f];
          c = comMudanca(c, dispensarAviso(k));
          conferidos++;
        } else {
          c = comMudanca(c, mudanca);
          for (const f of CAMPOS_INST) if (f in mudanca) digitado[f] = mudanca[f];
        }
        if (reaberto && !('instCarregados' in mudanca)) {
          expect(Number(valorInst('instCarregados', c))).toBeGreaterThanOrEqual(Number(valorInst('instCarregados', antes)));
        }
        reaberto &&= Boolean(c.instMetodo);
        for (const k of avisosDaInstalacao(c)) {
          const dito = /(?:trocou .+? por|está em) (.+?)\. /.exec(avisoDe(k, c))?.[1];
          if (dito === undefined) expect(avisoDe(k, c)).toMatch(/desfez|^A instalação|condutores por fase/);
          if (dito !== undefined || /desfez/.test(avisoDe(k, c))) expect(dito ?? '').toBe(rotuloDe(k, doCalculo(k, c)));
          vistos++;
        }
        if (inst(c)) {
          resultados++;
          const menosSeguros = vigiados.filter((f) => digitado[f] && visivel(f, c) && numero(valorInst(f, c)) < numero(digitado[f]));
          expect(menosSeguros).toEqual([]);
          const i = inst(c)!;
          if (i.circuitos < Number(c.condutores)) {
            expect(i.paralelosConferidos).toBe(true);
            paralelos++;
          }
        }
      }
    }
    expect(Math.min(vistos, resultados)).toBeGreaterThan(200);
    expect(conferidos).toBeGreaterThan(50);
    expect(paralelos).toBeGreaterThan(5);
  });

  test('cabo trocado por um tipo que o método não prevê: erro, sem calcular com outra tabela', () => {
    const c = comMudanca(novo({ instMetodo: '7' }), escolhaDoCabo(tripolar));
    expect(c.instMetodo).toBe('7');
    expect(avaliar(c)).toMatchObject({ entrada: null, erros: { instTipoCabo: 'O método 7 não prevê cabo multipolar.' } });
  });

  test('tipo escolhido diferente do sugerido pelo cabo é avisado', () => {
    const c = comMudanca(comMudanca(novo({ instMetodo: '7' }), { instTipoCabo: 'isolado' }), escolhaDoCabo(tripolar));
    expect(inst(c)!.tipoCabo).toBe('isolado');
    expect(avisoDe('instTipoCabo', c)).toMatch(/sugestão.*Cabo multipolar/);
  });
});

test('sem cabo do catálogo, pede o cabo e não o tipo nem a classe', () => {
  const c = comMudanca({ ...PADROES, caboModo: 'catalogo' }, { instMetodo: '7' });
  const { erros } = avaliar(c, true);
  expect(erros).toHaveProperty('cabo');
  expect(erros).not.toHaveProperty('instTipoCabo');
  expect(erros).not.toHaveProperty('instClasse');
});

test('cabo à mão: tipo e classe são perguntados', () => {
  const manual = { ...camposDoCabo(cabo()), caboModo: 'manual', caboId: 'manual', origem: '', arranjo: '', isolacao: '' };
  const { erros } = avaliar(novo({ ...manual, instMetodo: '7' }));
  expect(erros).toEqual({ instTipoCabo: 'Escolha o tipo de cabo.', instClasse: 'Escolha a classe da isolação: 70 °C ou 90 °C.' });
});

test('número ilegível na instalação tem a mesma mensagem dos outros campos', () => {
  expect(avaliar(novo({ instMetodo: '7', instCircuitos: 'dois' })).erros!.instCircuitos).toMatch(/não é um número claro/);
});

describe('versão do arquivo de um rascunho', () => {
  const versao = (rascunho: Campos) => JSON.parse(exportarEstudo(estudo({
    emissoes: [], cenarios: [{ id: 'c', nome: '', entrada: null, rascunho }],
  } as Partial<EstudoQueda>))).versao;
  test('só uma escolha de método eleva para a versão 2', () => {
    expect(versao(PADROES)).toBe(1);
    expect(versao({ ...PADROES, instMetodo: '7' })).toBe(2);
    expect(versao(comMudanca(comMudanca(PADROES, { instMetodo: '7' }), { instMetodo: '' }))).toBe(1);
  });
});

test('trocar o sistema na tela leva junto a sugestão de carregados', () => {
  const c = novo({ instMetodo: '7' });
  expect(inst(comMudanca(c, trocaDeSistema(c, 'tri', [])))!.condutoresCarregados).toBe(3);
});

describe('circuitos agrupados e condutores em paralelo', () => {
  const tri = (mudanca: Campos = {}) => novo({ sistema: 'tri', tensao: '380', corrente: '100', instMetodo: '7', ...mudanca });
  const passos = (c: Campos, ...mudancas: Campos[]) => mudancas.reduce(comMudanca, c);
  const circuitos = (c: Campos) => valorInst('instCircuitos', c);

  test('a sugestão acompanha os condutores por fase até se digitar um número', () => {
    let c = passos(tri(), { condutores: '2' });
    expect(inst(c)!.circuitos).toBe(2);
    c = passos(c, { condutores: '' }, { condutores: '3' });
    expect(inst(c)!.circuitos).toBe(3);
    c = passos(c, { instCircuitos: '5' }, { condutores: '4' });
    expect(inst(c)!.circuitos).toBe(5);
    expect(avisosDaInstalacao(c)).toEqual([]);
  });

  test('o número menor digitado fica, e só vale depois de “Conferi”', () => {
    let c = passos(tri(), { condutores: '2' }, { instCircuitos: '1' });
    expect(circuitos(c)).toBe('1');
    expect(avisoDe('instCircuitos', c)).toMatch(/2 condutores por fase e 1 circuito.*separados.*Conferi/);
    expect(avaliar(c)).toMatchObject({ resultado: null, erros: { instCircuitos: expect.stringMatching(/Conferi/) } });
    c = reabrir(c); // sem conferir, volta igual
    expect(avaliar(c).resultado).toBeNull();
    c = comMudanca(c, dispensarAviso('instCircuitos'));
    expect(podeConferir('instCircuitos', c)).toBe(false);
    expect(avisoDe('instCircuitos', c)).toMatch(/2 condutores por fase e 1 circuito/); // o aviso continua à vista
    expect(inst(c)).toMatchObject({ circuitos: 1, paralelosConferidos: true });
    for (let i = 0; i < 3; i++) {
      c = comMudanca(reabrir(c), { comprimento: String(11 + i) });
      expect(inst(c)).toMatchObject({ circuitos: 1, paralelosConferidos: true });
    }
  });

  test('digitado antes dos paralelos também fica, sem ser trocado pelo app', () => {
    const c = passos(tri(), { instCircuitos: '1' }, { condutores: '2' });
    expect(circuitos(c)).toBe('1');
    expect(avisoDe('instCircuitos', c)).not.toMatch(/trocou/);
    expect(avaliar(c).resultado).toBeNull();
  });

  test.each<[string, Campos]>([
    ['os condutores', { condutores: '3' }], ['os circuitos', { instCircuitos: '2', condutores: '3' }], ['o método', { instMetodo: '3' }],
  ])('mudar %s pede para conferir de novo', (_, mudanca) => {
    const c = passos(tri(), { condutores: '2' }, { instCircuitos: '1' }, dispensarAviso('instCircuitos'));
    expect(avaliar(c).resultado).not.toBeNull();
    expect(avaliar(comMudanca(c, mudanca)).resultado).toBeNull();
    expect(avaliar(comMudanca(c, { comprimento: '12' })).resultado).not.toBeNull();
  });

  test('com circuitos bastantes, nada a conferir nem marca no arquivo', () => {
    const c = passos(tri(), { condutores: '2' }, { instCircuitos: '1' }, dispensarAviso('instCircuitos'), { instCircuitos: '2' });
    expect(inst(c)).not.toHaveProperty('paralelosConferidos');
    expect(avisosDaInstalacao(c)).toEqual([]);
  });

  const gravado = (i: Partial<Instalacao>, condutoresPorFase = 2) => abrir(comInstalacao({
    sistema: 'tri', tensao: 380, carga: { tipo: 'corrente', a: 20 }, condutoresPorFase,
    instalacao: instalacao({ condutoresCarregados: 3, ...i }),
  }));

  test('estudo gravado sem a marca: o número não muda e falta conferir', () => {
    const c = gravado({ circuitos: 1 });
    expect(circuitos(c)).toBe('1');
    expect(avaliar(c).erros).toHaveProperty('instCircuitos');
    expect(circuitos(comMudanca(c, { comprimento: '12' }))).toBe('1');
    expect(inst(comMudanca(c, dispensarAviso('instCircuitos')))).toMatchObject({ circuitos: 1, paralelosConferidos: true });
  });

  test('reaberto, diminuir os condutores por fase não diminui os circuitos do arquivo', () => {
    const c = passos(gravado({ circuitos: 2 }), { condutores: '' }, { condutores: '1' });
    expect(inst(c)!.circuitos).toBe(2);
    expect(avisoDe('instCircuitos', c)).toMatch(/está em 2\..*arquivo.*sugestão.*1/);
    expect(inst(comMudanca(c, { condutores: '3' }))!.circuitos).toBe(3);
    expect(avisosDaInstalacao(comMudanca(c, { instCircuitos: '1' }))).toEqual([]);
  });

  test('o método sem agrupamento nem paralelos continua com 1 circuito e a sua recusa', () => {
    const c = passos(tri({ ...escolhaDoCabo(hepr), instMetodo: '18', instDisposicao: 'horizontal' }), { condutores: '2' });
    expect(circuitos(c)).toBe('1');
    expect(Object.keys(avaliar(c).erros!)).toEqual(['condutores']);
    expect(avisosDaInstalacao(c)).toEqual([]);
  });
});

describe('classe da isolação', () => {
  test('cabo de 90 °C: o campo aparece em 90, pode baixar a 70 e assim fica ao reabrir', () => {
    let c = novo({ ...escolhaDoCabo(hepr), instMetodo: '7' });
    expect(visivel('instClasse', c)).toBe(true);
    expect(opcoesInst('instClasse', c).map(([v]) => v)).toEqual(['70', '90']);
    expect(inst(c)!.classe).toBe(90);
    c = reabrir(comMudanca(c, { instClasse: '70' }));
    expect(inst(c)!.classe).toBe(70);
  });
  test('cabo de 70 °C: sem campo, e 90 não vale', () => {
    const c = novo({ instMetodo: '7' });
    expect(visivel('instClasse', c)).toBe(false);
    expect(opcoesInst('instClasse', c).map(([v]) => v)).toEqual(['70']);
    expect(inst(comMudanca(c, { instClasse: '90' }))).toBeUndefined();
  });
});
