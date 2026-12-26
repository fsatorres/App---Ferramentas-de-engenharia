// Quem depende de quem num projeto: a árvore dos quadros e os eletrodutos com nome.
import { chaveDoEletroduto } from './eletrodutos';
import {
  alvoDaChegada, alvoDoSecundario, nomeDaChegada, nomeDoAlvo, nomeDoQuadro, ordemDosQuadros, type Projeto, type Trecho,
} from './projeto';

export function dependencias(p: Projeto) {
  const ordem = ordemDosQuadros(p) ?? [];
  const paiDe = new Map(ordem.map((q) => [q.id, q.paiId]));
  // O que chega ao barramento de cada quadro: o alimentador ou, com transformador, o trecho 2, que está abaixo dele.
  const chegada = new Map(ordem.map((q) => [q.id, alvoDaChegada(q)]));
  const abaixoDe = new Map<string, string[]>([
    ...ordem.flatMap((q) => [q.id, chegada.get(q.id)!]), ...p.circuitos.filter((c) => c.transformador).map((c) => c.id),
  ].map((id) => [id, []]));
  // Os dois trechos de um circuito dividem o mesmo limite de queda: a seção do primeiro também depende do segundo.
  const parDe = new Map<string, string>();
  const comCarga = new Set<string>();
  const grupoDe = new Map<string, string>();
  const doGrupo = new Map<string, string[]>();
  const donoDe = new Map<string, string | null>();
  const incluir = (id: string, acima: string | null, { eletroduto }: Trecho) => {
    donoDe.set(id, acima);
    if (acima !== null) abaixoDe.get(acima)!.push(id);
    const grupo = chaveDoEletroduto(eletroduto);
    if (!grupo) return;
    grupoDe.set(id, grupo);
    doGrupo.set(grupo, [...(doGrupo.get(grupo) ?? []), id]);
  };
  for (const q of ordem) {
    incluir(q.id, q.paiId === null ? null : chegada.get(q.paiId)!, q.alimentador);
    if (q.transformador) incluir(alvoDoSecundario(q.id), q.id, q.transformador.secundario);
  }
  for (const c of p.circuitos) {
    if (!paiDe.has(c.quadroId)) continue;
    incluir(c.id, chegada.get(c.quadroId)!, c.trecho);
    const segundo = c.transformador && alvoDoSecundario(c.id);
    if (segundo) {
      incluir(segundo, c.id, c.transformador!.secundario);
      parDe.set(segundo, c.id);
    }
    if (c.cargas.every((x) => x.reserva)) continue;
    comCarga.add(c.id);
    if (segundo) comCarga.add(segundo);
    for (let id: string | null = c.quadroId; id; id = paiDe.get(id)!) comCarga.add(id).add(chegada.get(id)!);
  }
  const vizinhos = (id: string) => doGrupo.get(grupoDe.get(id) ?? '') ?? [];

  return {
    comCarga: (id: string) => comCarga.has(id),
    vizinhos,
    parDe: (id: string) => parDe.get(id),
    logoAbaixo: (id: string) => abaixoDe.get(id) ?? [],
    acimaDe(id: string): string[] {
      const acima: string[] = [];
      for (let x = donoDe.get(id); x; x = donoDe.get(x)) acima.push(x);
      return acima;
    },
    // O mais alto dos alimentadores que levam a este quadro: a espera dele alcança os do caminho.
    topo(quadroId: string): string {
      let id = quadroId;
      while (paiDe.get(id)) id = paiDe.get(id)!;
      return id;
    },
    espalhar(primeiros: string[]): string[] {
      const alcancados = new Set<string>();
      const fila = [...primeiros];
      for (let id = fila.pop(); id !== undefined; id = fila.pop()) {
        if (alcancados.has(id)) continue;
        alcancados.add(id);
        fila.push(...(abaixoDe.get(id) ?? []), ...(comCarga.has(id) ? vizinhos(id) : []), ...(parDe.has(id) ? [parDe.get(id)!] : []));
      }
      return [...alcancados].filter((id) => comCarga.has(id));
    },
  };
}

// Um trecho já calculado, como a espera o vê.
export type Calculado = {
  temSecao: boolean;
  temCorrente: boolean;
  soReserva: boolean; // não é dimensionado
  contaIncerta: boolean; // falta-lhe o que muda a conta dos vizinhos mesmo sem ser dimensionado: condutores ou classe
};
export type Esperas = {
  mensagens: Map<string, string>;
  semSecao: Set<string>; // pelo eletroduto: a própria capacidade pode mudar
  semAcumulada: Set<string>; // abaixo de um alimentador que pode mudar
};

// O que não vale enquanto há trecho sem seção, por falta de dado ou porque nenhuma serviu. A espera se espalha como a de
// um campo por terminar: abaixo de um alimentador, pela queda; no eletroduto, em qualquer quadro, pela seção.
// Para cima só passa o que muda a corrente: trecho sem corrente. O comprimento de um alimentador muda só a meta de queda
// dos de cima, que não define seção nem situação.
export function esperasDe(p: Projeto, calculados: ReadonlyMap<string, Calculado>): Esperas {
  const saida: Esperas = { mensagens: new Map(), semSecao: new Set(), semAcumulada: new Set() };
  const origens = [...calculados].filter(([, x]) => (x.soReserva ? x.contaIncerta : !x.temSecao)).map(([id]) => id);
  if (!origens.length) return saida;

  const { vizinhos, logoAbaixo, acimaDe, parDe } = dependencias(p);
  const quadros = new Map(p.quadros.map((q) => [q.id, q]));
  const trechoDe = new Map([...p.quadros.map((q) => [q.id, q.alimentador] as const), ...p.circuitos.map((c) => [c.id, c.trecho] as const)]);
  const chegadas = new Map<string, string>();
  for (const q of p.quadros) {
    if (!q.transformador) continue;
    trechoDe.set(alvoDoSecundario(q.id), q.transformador.secundario);
    chegadas.set(alvoDoSecundario(q.id), `o alimentador de ${nomeDaChegada(q)}`);
  }
  for (const c of p.circuitos) if (c.transformador) trechoDe.set(alvoDoSecundario(c.id), c.transformador.secundario);
  const temSecao = (id: string) => calculados.get(id)!.temSecao;
  const nome = (id: string) => (quadros.has(id) ? `o alimentador de ${nomeDoQuadro(quadros.get(id)!)}` : chegadas.get(id) ?? nomeDoAlvo(p, id));
  const fila = [...origens];
  const alcancados = new Set(origens);
  // Tudo o que está abaixo entra antes dos eletrodutos: ali a seção fica à vista, só a queda acumulada é que falta.
  const alcancar = (id: string, passaAdiante = temSecao(id)) => {
    if (!alcancados.has(id)) {
      alcancados.add(id);
      if (passaAdiante) fila.push(id);
    }
    for (const x of logoAbaixo(id)) {
      if (saida.semAcumulada.has(x)) continue;
      saida.semAcumulada.add(x);
      alcancar(x);
    }
    const par = parDe(id);
    if (par === undefined || alcancados.has(par) || !temSecao(par)) return;
    saida.mensagens.set(par, 'Espera o trecho depois do transformador, com que divide a queda de tensão do circuito.');
    alcancar(par);
  };
  for (const id of origens) {
    const { soReserva, temCorrente } = calculados.get(id)!;
    if (soReserva) continue;
    for (const acima of temCorrente ? [] : acimaDe(id)) {
      if (!alcancados.has(acima) && temSecao(acima)) {
        saida.mensagens.set(acima, `Espera ${nome(id)}, que ainda não tem a corrente calculada.`);
      }
      alcancar(acima, true); // um quadro só com reservas ganha seção com a carga que falta
    }
  }
  for (const id of origens) if (!calculados.get(id)!.soReserva) alcancar(id);
  for (const id of fila) { // cresce enquanto se percorre
    const falta = calculados.get(id)!.soReserva && origens.includes(id) ? 'em que falta o número de condutores por fase ou a classe da isolação'
      : temSecao(id) && !saida.semSecao.has(id) ? 'cuja seção ainda pode mudar' : 'que ainda não tem seção';
    for (const x of vizinhos(id)) {
      if (alcancados.has(x) || !temSecao(x)) continue;
      saida.mensagens.set(x, `Espera ${nome(id)}, no mesmo eletroduto ${trechoDe.get(x)!.eletroduto.trim()}, ${falta}.`);
      saida.semSecao.add(x);
      alcancar(x);
    }
  }
  return saida;
}
