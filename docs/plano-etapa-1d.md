# Etapa 1, entrega 4, parte A (transformador entre quadros): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** um quadro pode ter um transformador antes dele; tudo o que fica abaixo é calculado na tensão do secundário, e a corrente, as perdas e a queda passam corretamente para os quadros acima.

**Arquitetura:** `src/modulos/quadros/transformador.ts` tem só as contas do equipamento, puras. `calculo.ts` deixa de usar uma tensão única e pergunta a tensão de cada quadro. O alimentador do quadro é o trecho 1 (primário); o trecho 2 (secundário) é um segundo `Trecho`, com alvo próprio.

**Tecnologias:** as já instaladas. Nenhuma dependência nova.

**Projeto de referência:** [projeto-etapa-1d.md](projeto-etapa-1d.md), parte A. A parte B (carga específica) terá plano próprio.

## Regras gerais
- Caminhos a partir de `app-ferramentas/`. Interface e mensagens em português; números no formato brasileiro.
- **Projeto sem transformador: resultado idêntico ao da 0.4.2 (fae2fec), campo a campo, inclusive textos.**
- **Exceção decidida pelo usuário em 25/12/2026:** a queda dos alimentadores com neutro é corrigida em todos os projetos (versão 0.4.3), porque a 0.4.2 a dava menor que a real com cargas entre fases e na terceira fase. Usa-se a maior entre a conta de antes e a soma dos elementos.
- Nunca "ATENDE" indevido. Dado que falta, incoerente ou por terminar deixa pendente o quadro e o que depende dele. Nada é suposto para impedância e perdas. Na dúvida, o lado seguro.
- Valor não calculado sai como "–", nunca 0, `NaN` ou o valor antigo.
- Nenhum nome de cliente, dado real de obra ou texto de norma no repositório (é público). Números de norma com o item citado.
- Teste antes do código. Cada tarefa termina com `npm test` e `npm run build` sem erros e um commit. Não enviar ao GitHub. O limite do pacote principal (650 kB) não sobe; se faltar espaço, carregar sob demanda.

## Pontos de atenção
1. Dois transformadores em série, e dois quadros com transformador sob o mesmo pai: tensões, perdas e quedas certas em todos (tarefa 2).
2. Secundário muito desequilibrado, com uma só carga monofásica: primário e transformador não ficam subestimados (tarefas 1 e 2).
3. Quadro com transformador e só cargas de reserva, ou sem circuitos: sem divisão por zero, sem "ATENDE" (tarefa 2).
4. Transformador desmarcado: o alimentador volta ao que era e não sobra rascunho nem pendência do trecho 2 (tarefa 4).
5. App 0.4.2 recebe estudo com transformador: pede atualização, não descarta (tarefa 3).

---

### Task 1: contas do transformador

**Arquivos:** criar `src/modulos/quadros/transformador.ts` e o teste ao lado.

**Produz:**
```ts
export type Tensoes = { linha: number; fase: number }; // V
export type Ligacao = 'triangulo-estrela' | 'estrela-estrela';
export type Placa = { potencia: number; impedancia: number; perdasVazio: number; perdasTotais: number }; // kVA, %, W, W
export type PorFase = Record<Fase, number>; // A

// Corrente do primário de um conjunto de correntes de UM circuito no secundário. `fases`: as do circuito.
export function noPrimario(correnteA: number, fases: Fase[], ligacao: Ligacao, primario: Tensoes, secundario: Tensoes): PorFase;
export function correnteNominal(potencia: number, t: Tensoes): number; // kVA*1000/(√3·linha)
export function resistenciaEReatancia(placa: Placa): { r: number; x: number }; // %
// `corrente`: a da fase mais carregada do secundário, em A.
export function perdas(placa: Placa, corrente: number, secundario: Tensoes): { kw: number; kvar: number; carregamento: number };
// Uma carga vista por um trecho ou transformador: a corrente de linha, em A, as fases dela e o ângulo de atraso em relação à
// tensão entre elas, em rad (acos do FP; pode sair negativo depois de um triângulo-estrela).
export type Elemento = { corrente: number; fases: Fase[]; atraso: number };
export function quedaInterna(placa: Placa, elementos: Elemento[], secundario: Tensoes): number; // %
// O mesmo elemento visto do primário, para transformadores em série e para os alimentadores acima.
export function elementosNoPrimario(e: Elemento, ligacao: Ligacao, primario: Tensoes, secundario: Tensoes): Elemento[];
// O fator pelo qual as correntes do primário aumentam por causa das perdas, e o FP resultante.
export function comPerdas(kva: number, fp: number, p: { kw: number; kvar: number }): { fator: number; fp: number };
export function errosDaPlaca(x: { potencia: number | null; impedancia: number | null; perdasVazio: number | null; perdasTotais: number | null }): { campo: string; mensagem: string }[];
```

**Contas:** a = linha do primário ÷ linha do secundário.
- Triângulo-estrela: trifásico, I ÷ a nas três; fase e neutro, I ÷ (√3·a) em duas linhas; fase e fase, 2·I ÷ (√3·a) em uma e a metade nas outras duas. Convenção fixa: carga na fase A do secundário → linhas A e B; B → B e C; C → C e A. Fase e fase: AB → B com a dupla; BC → C; CA → A. O sentido real depende do grupo da ligação; documentar em um comentário.
- Estrela-estrela (e autotransformador): fase a fase, I ÷ a.
- r% = (perdas totais − perdas em vazio) em kW ÷ kVA × 100; x% = √(Z² − r²). k = corrente ÷ corrente nominal do secundário. Perdas: kW = vazio + carga·k²; kvar = x%/100·kVA·k². Queda interna: para cada uma das seis tensões do secundário (três de fase e três de linha), somar as parcelas **positivas** de cada elemento, com fasores (Re(I·z·conj(u)), u unitário da tensão, em % dela); a queda é a maior das seis. Equilibrada, dá k·(r·cos φ + x·sen φ). Só com positivas, cobre também parte das cargas desligada.
- `elementosNoPrimario`: trifásico → um trifásico de I ÷ a. Triângulo-estrela: fase e neutro → um elemento entre as duas linhas, I ÷ (√3·a); fase e fase → dois, um por enrolamento, cada um de I ÷ (√3·a). Estrela-estrela: o mesmo elemento, I ÷ a. O ângulo é o exato de cada enrolamento: em fase e neutro não muda; entre duas fases, um enrolamento fica com 30° a mais e o outro com 30° a menos.
- `comPerdas`: P e Q somados como vetores; fator = S1 ÷ S; kva 0 → fator 1.

**Erros da placa:** potência > 0; impedância ≥ 0 e < 100; perdas em vazio ≥ 0; totais ≥ em vazio; r% ≤ Z%. A potência mínima é 0,1 kVA. Cada campo vazio com mensagem própria, sem mensagem dupla.

- [ ] **Teste (valores do exemplo do projeto):** placa 75 kVA, 4%, 400 W, 1.800 W; 50 kVA, FP 0,92, 380/220 V: r 1,8667%; x 3,5377%; k 0,66667; queda interna 2,0692%; S1 51,4072 kVA; FP1 0,91470; corrente do primário 78,105 A; do secundário 131,216 A.
- [ ] **Teste da passagem pelo triângulo:** 10 A em fase e neutro a 127 V → 3,3426 A em duas linhas; 10 A em fase e fase a 220 V → 6,6851 A em uma e 3,3426 A em duas. Com sorteio de semente fixa (ao menos 5.000 combinações de 1 a 6 circuitos, FP de 0,6 a 1), a soma por linha nunca fica abaixo do valor calculado com fasores no próprio teste.
- [ ] **Teste da queda interna:** a placa do exemplo com um só circuito entre A e B na corrente nominal dá 3,39% (FP 1), 3,95% (0,92), 4,18% (0,80) e 4,56% (0,60), que é a conta linear, igual ou acima da exata em módulo; três circuitos iguais, um por fase, dão o mesmo que um trifásico; com sorteio de semente fixa, e com parte das cargas desligada, nunca abaixo de fasores calculados no próprio teste.
- [ ] **Teste neutro:** mesma tensão, Z = 0, perdas 0, estrela-estrela → correntes iguais, queda 0, fator 1.
- [ ] **Teste dos erros da placa**, um por regra, e placa sem carga (corrente 0) sem `NaN`.
- [ ] Implementar, rodar tudo e gravar: `Contas do transformador entre quadros`.

### Task 2: transformador no cálculo do projeto

**Arquivos:** modificar `src/modulos/quadros/{projeto,calculo,sanear,dependencias,eletrodutos,onde,rascunhos,resumo}.ts` só no necessário; testes ao lado.

**Produz:**
```ts
// projeto.ts
export type Transformador = {
  nome: string; tipo: 'isolador' | 'auto'; ligacao: Ligacao; // auto: sempre 'estrela-estrela'
  tensaoLinha: number | null; tensaoFase: number | null;      // do secundário
  potencia: number | null; impedancia: number | null; perdasVazio: number | null; perdasTotais: number | null;
  secundario: Trecho;                                          // trecho 2; `alimentador` é o trecho 1
};
Quadro.transformador?: Transformador;
Projeto.recomecarNoTransformador?: { motivo: string }; // ausente: soma tudo
export const alvoDoSecundario = (quadroId: string) => `${quadroId}:secundario`; // em pendências, rascunhos e textos
export const alvoDoTrafo = (quadroId: string) => `${quadroId}:trafo`;
export function tensoesDoQuadro(p: Projeto, quadroId: string): Tensoes | null;   // do barramento dele
export function tensoesDaEntrada(p: Projeto, quadroId: string): Tensoes | null;  // de onde sai o alimentador
// calculo.ts
export type ResultadoTrafo = {
  carregamentoPct: number; correnteNominalPrimario: number; correnteNominalSecundario: number;
  perdas: { kw: number; kvar: number }; quedaPct: number; quedaAcumuladaPct: number;
  passos: Passo[]; pendencias: string[]; avisos: string[];
};
ResultadoQuadro.trafo?: ResultadoTrafo;
ResultadoQuadro.secundario?: ResultadoTrecho;
ResultadoQuadro.perdasAbaixo?: { kw: number; kvar: number }; // dos transformadores abaixo; ausente sem eles
ResultadoProjeto.perdas?: { kw: number; kvar: number };      // de todos; ausente sem eles
```
O alvo do transformador e o do secundário entram na verificação de identificações repetidas e em `nomeDoAlvo`.

**Regras do cálculo:**
1. Todo uso de `p.tensaoLinha`/`p.tensaoFase` no cálculo passa a ser a tensão do quadro do circuito ou do alimentador, inclusive a regra que depende de a tensão de fase passar de 200 V. A tensão do secundário segue a mesma verificação de √3 (1%) e o máximo de 1000 V.
2. `correntePorFase`, `ib` e desequilíbrio do quadro com transformador são os do **secundário**. O trecho 2 usa esses valores, com neutro. O trecho 1 usa a passagem para o primário, circuito a circuito, com as perdas (`comPerdas`), na tensão da entrada. O piso (maior circuito ou quadro abaixo) também passa pelo transformador.
3. Trecho 1: sem neutro em triângulo-estrela; com neutro em estrela-estrela e no autotransformador. Sem neutro, a queda do trecho sai dos elementos, com as **seis** tensões: `max(fase·√3, linha) ÷ tensão de linha`, de `maioresQuedas`. Só as três de linha não bastam acima de um triângulo-estrela (100 A entre A e B em 220 V, FP 1, 0,05 Ω no lado de 380 V: 1,52%, e não 1,14%). Equilibrada, dá o valor de hoje.
4. Quadros acima: as correntes de cada circuito que fica abaixo de um transformador entram já passadas para o lado de cima, com os fatores de demanda do quadro que está sendo calculado; os casos de carga também. Alimentador com neutro, em qualquer projeto: a queda é a maior entre a conta de hoje e a dos elementos, com `semNeutro`. Circuito de duas fases com neutro entra como dois elementos de uma fase quando isso der mais. As perdas dos transformadores abaixo somam-se em cada fase como carga trifásica equilibrada, sem fator de demanda nem reserva. A demanda da NDU não muda; as perdas ficam em `perdasAbaixo` e `perdas`.
5. Transformador: carregamento e queda interna pela fase mais carregada do secundário, com a reserva para crescimento e o piso; a queda interna usa os elementos (circuitos) abaixo com os fatores de demanda e a reserva, e é comparada com a de cada circuito sozinho, sem fator; vale a maior. Com outro triângulo-estrela abaixo, passar `trianguloAbaixo` como verdadeiro. Demanda em kVA acima da placa, ou fase acima da corrente nominal do secundário: **pendência**. Disjuntor do trecho 2 maior que a corrente nominal do secundário: aviso de que ele não protege o transformador contra sobrecarga.
6. Queda acumulada: inicial + trechos acima + trecho 1 + interna + trecho 2 + circuito, cada um em % da sua tensão. `quedaAcumuladaPct` do trecho 1 é a do primário; a do transformador e a do trecho 2 incluem o que vem antes. Com `recomecarNoTrafo`, zera na saída do transformador, inclusive a interna e a inicial; o primário continua sujeito ao total, e o limite não aumenta. Sem motivo escrito: pendência do projeto.
7. Meta do alimentador: o caminho inclui os dois trechos; o que há a repartir desconta a maior soma de quedas internas do caminho; com recomeço, a repartição é separada antes e depois do transformador.
8. O trecho 2 entra nos eletrodutos, nas esperas e nos rascunhos como qualquer trecho. `geral` não vale no quadro com transformador: `geralDoQuadro` devolve null, e a proteção é o disjuntor do trecho 2.
9. Avisos fixos do transformador: energização (disjuntor do primário não verificado); isolador, aterramento do neutro do secundário; autotransformador, sem isolação e com neutro comum; a corrente de magnetização não entra na conta, porque não está entre os dados da placa pedidos. Sem impedância ou perdas: pendência.

- [ ] **Teste de não regressão:** gerar, com o código de fae2fec, os resultados de 300 projetos sorteados sem transformador (semente fixa) e comparar com os novos, idênticos. A comparação roda fora do repositório; no repositório ficam os testes atuais, sem alteração de valores esperados.
- [ ] **Teste do exemplo do projeto:** 380/220 V; QD2 em 220/127 V com 50 kVA equilibrados, FP 0,92, sem reserva; Corfitox em trifólio, B1, 30 °C, 1 circuito; trechos de 30 m e 5 m; série padrão de disjuntores. Trecho 1: 78,11 A, 80 A, 25 mm², 0,95%. Interna 2,07%. Trecho 2: 131,22 A, 160 A, 70 mm², 0,17%. Acumulada 3,20%. Com recomeço: 0,17%.
- [ ] **Teste neutro:** transformador de mesma tensão, sem perdas, Z = 0, estrela-estrela, trecho 2 curtíssimo → Ib, seção, disjuntor e queda dos circuitos e dos quadros acima iguais aos do projeto sem ele (tolerância só para a queda do trecho 2).
- [ ] **Teste com fasores:** projetos sorteados com 0 a 2 transformadores em série e cargas desequilibradas; as correntes por linha e a queda de cada trecho nunca ficam abaixo do cálculo fasorial independente do teste.
- [ ] **Testes dos pontos de atenção 1 a 3, da sobrecarga por potência e por fase, da tensão incoerente e do motivo vazio.**
- [ ] Implementar, rodar tudo e gravar: `Transformador entre quadros no cálculo do projeto`.

### Task 3: gravação, troca de arquivos e revisões emitidas

**Arquivos:** modificar `src/estudos/{tipos,validacao,modulos,arquivo,emissao,unifilarEmitido}.ts`; testes ao lado.

- Versão de formato **7** quando houver `transformador` em algum quadro ou `recomecarNoTransformador`; caso contrário, a de hoje.
- Validação estrita dos campos novos: `tipo`, `ligacao` (auto só com estrela-estrela), números ou nulos, trecho 2 com o mesmo leitor do alimentador. Mensagens dizem o quadro e o campo.
- Revisão emitida guarda e compara os dados e resultados do transformador e do trecho 2; mudar a placa, a ligação ou a opção de recomeço acusa divergência. Revisões emitidas antes continuam sem falsa divergência.

- [ ] **Testes:** ida e volta por arquivo e backup com transformador completo, incompleto e com rascunhos; estudo sem transformador grava a versão de antes; leitor limitado à versão 6 pede atualização; valores inválidos recusados antes de gravar; divergência para cada dado novo.
- [ ] Implementar, rodar tudo e gravar: `Transformador na gravação e na troca de arquivos`.

### Task 4: telas

**Arquivos:** criar `src/telas/quadros/DadosDoTransformador.tsx`; modificar `src/telas/quadros/{edicao.ts,Quadros.tsx,DetalheTrecho.tsx,Demanda.tsx}` e o que mostrar tensões; testes ao lado; `e2e/`.

- Em cada quadro, na seção do alimentador, a caixa **"Transformador antes deste quadro"**. Marcar cria: nome `TR` + próximo número livre, isolador, triângulo-estrela, secundário 220/127 V se a entrada for outra, senão 380/220 V, placa vazia, trecho 2 igual ao trecho criado para um quadro novo. Desmarcar pede confirmação se houver dado preenchido e limpa os rascunhos dos dois alvos.
- Campos: nome, tipo, potência, tensão do secundário (220/127, 380/220, 440/254 ou outra), ligação (fixa em estrela no autotransformador), impedância, perdas em vazio e perdas totais. Resultado ao lado: carregamento, correntes nominais, perdas, queda interna, pendências e avisos.
- Dois blocos de cabo com títulos **"Antes do transformador (380 V)"** e **"Depois do transformador (220 V)"**, com a tensão real. O controle do disjuntor geral some e dá lugar ao disjuntor do trecho 2.
- A tensão aparece ao lado do nome do quadro na árvore, na lista e no seletor quando o projeto tiver mais de uma. "Demanda por quadro" ganha a coluna de perdas só quando houver transformador; a demanda do projeto mostra a linha de perdas à parte.
- Em "Cargas e demanda", quando houver transformador: escolha **"Queda de tensão depois do transformador"**: "Somar desde a origem (padrão)" ou "Recomeçar no secundário", com o campo de motivo.
- Celular: só leitura, com os mesmos dados.

- [ ] **Testes de `edicao`:** marcar, desmarcar (ponto de atenção 4), trocar para autotransformador ajusta a ligação, duplicação e exclusão de quadros.
- [ ] **e2e:** montar o exemplo do projeto pela tela e conferir 78,11 A, 131,22 A, 2,07% e 3,20%; recomeçar com motivo e ver 0,17%; largura de celular sem rolagem lateral.
- [ ] Implementar, rodar tudo, incluindo e2e, e gravar: `Telas do transformador entre quadros`.

### Task 5: unifilar, relatório Word e versão 0.5.0

**Arquivos:** modificar `src/modulos/quadros/unifilar/{folhas,desenho,tabela}.ts`, `src/modulos/quadros/relatorio.ts`, `package.json` e a trava; testes ao lado.

- Folha do quadro com transformador: entrada com trecho 1, símbolo do transformador e trecho 2, com nome, kVA, tensões, ligação e Z%. Isolador: dois círculos que se cruzam. Autotransformador: o símbolo próprio da IEC 60617. Conferir os dois na base pública da IEC e citar o número da ficha no comentário; sem conseguir conferir, dizer no relatório da tarefa.
- Na folha de cima, a saída mostra "via TR1, 75 kVA, 380/220 V". A tensão no resumo da folha é a do quadro.
- Tabela de cima: a corrente do quadro abaixo é a do trecho 1, já com perdas. A "Soma total" em W continua a das cargas; as perdas aparecem em linha própria.
- Word: tabela de transformadores, memória (potência, correntes, perdas, queda interna, acumulada), a escolha da contagem de queda com o motivo, e os avisos. Texto do pendente igual ao da tela.
- Versão 0.5.0.

- [ ] **Testes:** folha e Word do exemplo com os valores do projeto; projeto sem transformador gera SVG e Word idênticos aos de antes; transformador pendente sai marcado; nomes longos não se sobrepõem.
- [ ] Implementar, rodar tudo, incluindo e2e, e gravar: `Transformador no unifilar e no Word; versão 0.5.0`.
