# Etapa 1, entrega 4, parte B (transformador para uma carga específica): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** um circuito pode ter um transformador antes da carga. O trecho do quadro ao transformador e o do transformador à carga têm tensão, cabo, disjuntor e queda próprios, e as perdas chegam aos quadros acima.

**Arquitetura:** `Circuito.trecho` continua sendo o que sai do quadro (trecho 1). O trecho 2 é um `Trecho` dentro de `Circuito.transformador`, com alvo próprio. Num transformador ideal os kVA são os mesmos nos dois lados: quem vê o circuito de cima continua usando `parcelaDoCircuito`, que passa a somar as perdas, nas fases do circuito.

**Tecnologias:** as já instaladas. Nenhuma dependência nova.

**Projeto de referência:** [projeto-etapa-1d.md](projeto-etapa-1d.md), parte B. A parte A está pronta (0.5.0, 1f4ee73).

## Regras gerais
- Caminhos a partir de `app-ferramentas/`. Interface e mensagens em português; números no formato brasileiro.
- **Projeto sem transformador em circuito: resultado idêntico ao da 0.5.0 (1f4ee73), campo a campo, inclusive textos.** Vale também com transformador entre quadros.
- Nunca "ATENDE" indevido. Dado que falta, incoerente ou por terminar deixa pendente o circuito e o que depende dele. Nada é suposto para impedância e perdas. Na dúvida, o lado seguro.
- Valor não calculado sai como "–", nunca 0, `NaN` ou o valor antigo.
- Nenhum nome de cliente, dado real de obra ou texto de norma no repositório (é público). Números de norma com o item citado.
- Teste antes do código. Cada tarefa termina com `npm test` e `npm run build` sem erros e um commit. Não enviar ao GitHub. O limite do pacote principal (650 kB) não sobe, e hoje ele tem 647,54 kB: o que for novo e grande entra nos arquivos já carregados sob demanda.
- Reaproveitar o que a parte A fez (contas, telas, símbolos, textos). Generalizar uma função existente em vez de copiá-la.

## Regras do transformador do circuito
- **Trifásico** (`triangulo-estrela` ou `estrela-estrela`; o autotransformador é sempre `estrela-estrela`): o circuito ocupa A, B e C, e a carga é trifásica equilibrada.
- **Monofásico** (`monofasico`, isolador ou autotransformador): o circuito ocupa uma fase e neutro, ou duas fases sem neutro. A carga recebe dois condutores, com uma só tensão.
- Fases que não combinam com a ligação, ou neutro onde não cabe: pendência que diz o que mudar. Neutro do trecho 1: no triângulo não há; no monofásico, há com uma fase e não há com duas; na estrela, é escolha do usuário. Neutro do trecho 2: escolha própria.
- No autotransformador, neutro no trecho 2 exige neutro no trecho 1: sem ele, pendência.
- **Potência:** a soma dos kVA das cargas ativas, sem fator de demanda. Acima da placa (`> S · (1 + TOLERANCIA)`): sobrecarregado, não atende.
- **Proteção:** o disjuntor do quadro protege o trecho 1; o do trecho 2, obrigatório, protege o trecho 2. Ib ≤ In ≤ Iz nos dois.
- **Queda (NBR 5410, 6.2.7.2):** trecho 1 + interna + trecho 2 ≤ 4%, e o total desde a origem ≤ 5% ou 7%. Recomeçar a contagem no secundário vale só para transformador de quadro: não reinicia nada aqui, e um projeto só com transformador de circuito não oferece a opção nem pede o motivo.
- **Seções automáticas:** o limite que sobra depois da queda interna é dividido entre os dois trechos. O que tem seção fixada é calculado antes, e o outro recebe o resto. Com os dois automáticos, o trecho 1 recebe a parte proporcional ao comprimento, e o 2, o que sobrar de fato; se não servir, o trecho 1 recebe o limite menos a menor queda possível do trecho 2. **Se há um par de seções que atende, o app não reprova.** A reprovação por queda é do conjunto, nunca da parte de um trecho.

## Pontos de atenção
1. Perdas de um transformador monofásico somadas como se fossem trifásicas: a fase dele fica subestimada (tarefa 1).
2. Reserva para crescimento do quadro: a carga maior aumenta as perdas com o quadrado da corrente (tarefa 1).
3. Circuito com transformador e só cargas de reserva: sem divisão por zero, sem "ATENDE", com as perdas em vazio nos quadros acima (tarefa 1).
4. Transformador desmarcado no circuito: volta ao que era, sem rascunho nem pendência do trecho 2 (tarefa 3).
5. App 0.5.0 recebe estudo com transformador em circuito: pede atualização, não descarta nem apaga (tarefa 2).

---

### Task 1: cálculo

**Arquivos:** `src/modulos/quadros/`: `transformador.ts`, `projeto.ts`, `rede.ts`, `calculo.ts`, `dependencias.ts`, `rascunhos.ts`, `eletrodutos.ts` e o que mais a conta pedir, com os testes ao lado.

**Produz:**
```ts
// projeto.ts
export type LigacaoDaCarga = Ligacao | 'monofasico';
export type TrafoDaCarga = Omit<Transformador, 'ligacao'> & {
  ligacao: LigacaoDaCarga; // monofasico: `tensaoLinha` é a tensão entre os dois condutores, e `tensaoFase` é null
  comNeutro: boolean; // do trecho 2
};
export type Circuito = { /* como hoje */ transformador?: TrafoDaCarga }; // `secundario` é o trecho 2, até a carga
// alvoDoTrafo(id), alvoDoSecundario(id) e alvosDoTrafo(id) passam a servir também ao id de um circuito.
export function tensaoDaCarga(p: Projeto, c: Circuito): Tensoes | null; // monofasico: { linha: V, fase: V }

// transformador.ts
export function correnteNominalDe(potencia: number, t: Tensoes, ligacao: LigacaoDaCarga): number; // monofasico: kVA·1000/V

// calculo.ts
export type ResultadoCircuito = ResultadoTrecho & {
  trafo?: ResultadoTrafo;
  secundario?: ResultadoTrecho;
  quedaTotalPct?: number; // trecho 1 + interna + trecho 2; só com os três calculados
};
// ResultadoProjeto.circuitos: Record<string, ResultadoCircuito>
```

**Contas:**
- Trecho 2: Ib pela tensão da carga. Trecho 1: Ib = |S∠φ + (P + jQ)| na tensão do quadro, com P e Q das perdas nesse carregamento. FP do trecho 1 já com as perdas.
- `parcelaDoCircuito` devolve o elemento do primário já com as perdas do carregamento que ela supõe (`fatores` e `vezes`), nas fases do circuito, em todas as opções de FP. Assim piso, casos "sozinho", demanda, soma carga a carga e transformadores acima as recebem sem regra nova. Não somar outra vez como carga trifásica.
- `perdasAbaixo`, `ResultadoProjeto.perdas` e a comparação em kVA de um transformador de quadro acima incluem as perdas dos transformadores de circuito. O FP do alimentador também.
- Queda interna: carregamento × (R% · cos φ + X% · sen φ), com a opção de FP mais desfavorável.
- Monofásico: R% e X% saem da placa pelas mesmas fórmulas; muda a corrente nominal.
- Queda acumulada: no trecho 1, depois dele; no transformador, na saída; no trecho 2, na carga.
- Eletrodutos, agrupamento, circuitos leves, esperas e rascunhos tratam o trecho 2 como mais um trecho, abaixo do circuito.

- [ ] **Passo 1: testes que falham.** Quadro em 380/220 V, com valores a `toBeCloseTo(…, 2)`:

| | Trifásico | Monofásico |
|---|---|---|
| Carga | 10.000 W, FP 0,92, ABC | 2.000 W, FP 1, fases A e B sem neutro |
| Transformador | 15 kVA, 4%, 100 W e 450 W, triângulo-estrela, 220/127 V | 3 kVA, 4%, 30 W e 120 W, 220 V |
| Corrente nominal, primário e secundário | 22,79 A e 39,36 A | 7,89 A e 13,64 A |
| Carregamento | 72,46% | 66,67% |
| Ib do trecho 2 | 28,53 A | 9,09 A |
| Perdas | 0,2838 kW e 0,2559 kvar | 0,0700 kW e 0,0353 kvar |
| Ib do trecho 1 | 17,06 A | 5,45 A |
| Queda interna | 2,48% | 2,00% |

  E mais: monofásico em A-B só aumenta as linhas A e B do quadro; transformador de mesma tensão, sem perdas, impedância zero e trecho 2 de queda desprezível dá no trecho 1 e nos quadros acima o mesmo que o circuito sem ele; sobrecarga por 1% reprova; cada pendência das regras acima; só reservas; dado da placa faltando deixa pendentes o circuito e os quadros acima; tensão do secundário faltando; circuito com transformador abaixo de um quadro com transformador; os dois trechos no mesmo eletroduto; seções: um caso em que a divisão proporcional falha e outro par atende, um trecho fixado, os dois fixados com soma acima de 4%.
- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3: implementar.** Sem transformador em circuito, o caminho é o de hoje.
- [ ] **Passo 4: conferência larga, no scratchpad, fora do commit, em cerca de um minuto:** (a) 1.000 projetos sorteados sem transformador em circuito, iguais aos da 1f4ee73 campo a campo; (b) 2.000 com ele: as correntes de linha e a queda dos quadros acima não ficam abaixo das de uma conta independente com números complexos, e nenhum "ATENDE" com trecho 1 + interna + trecho 2 acima de 4% ou total acima do limite; (c) em 300 casos com seções automáticas reprovados por queda, a busca em todos os pares de seções não acha um que atenda. Números no relatório.
- [ ] **Passo 5:** `npm test`, `npm run build`, commit `Transformador para uma carga específica no cálculo`.

---

### Task 2: gravação, troca de arquivos e revisões emitidas

**Arquivos:** `src/estudos/` (`validacao.ts`, `arquivo.ts`, `modulos.ts`, `emissaoQuadros.ts`, `trafoEmitido.ts`, `unifilarEmitido.ts`, `diferencas.ts`, `tipos.ts`) e `src/modulos/quadros/` (`sanear.ts`, `onde.ts`), com testes.

**Consome:** `Circuito.transformador` e `ResultadoCircuito`, da tarefa 1. **Produz:** o estudo com transformador em circuito vai e volta inteiro; o arquivo usa a **versão 8** só quando há um, no projeto ou numa revisão emitida.

- [ ] **Passo 1: testes que falham:** gravar, ler, exportar, importar e backup mantêm `Circuito.transformador` byte a byte; versão 8 só com ele, e 7 ou menos nos demais, como hoje; campo inválido recusado com o circuito e o campo ditos em português; dado danificado saneado sem perder o resto do circuito; revisão emitida guarda, por circuito, o transformador e o trecho 2; trocar o transformador, uma seção ou um dado de carga depois de emitir acusa a mudança com o texto certo, inclusive sem "Passou a atender" quando a queda reprova.
- [ ] **Passo 2:** implementar, reaproveitando o leitor e a emissão do transformador de quadro.
- [ ] **Passo 3: prova com a 0.5.0 de verdade** (código de 1f4ee73, extraído com `git archive` no scratchpad): ela se recusa a abrir, por arquivo e por registro já gravado no banco, e o registro fica byte a byte igual. Se o registro gravado não for recusado, mudar a forma de gravar até ser.
- [ ] **Passo 4:** `npm test`, `npm run build`, commit `Grava e troca estudos com transformador em circuito`.

---

### Task 3: telas

**Arquivos:** `src/telas/quadros/` (`DetalheTrecho.tsx`, `DadosDoTransformador.tsx`, `TabelaCircuitos.tsx`, `Quadros.tsx`, `Consulta.tsx`, `Demanda.tsx`, `Pendencias.tsx`, `edicao.ts`), com testes, e um teste em `e2e/`.

**Consome:** o que as tarefas 1 e 2 produzem.

- [ ] **Passo 1: testes que falham.** No detalhe do circuito, a caixa **"Transformador antes da carga"**. Ao marcar:
  - nome TR seguinte ao maior do projeto, contando os dos quadros; isolador; triângulo-estrela com três fases, monofásico com uma ou duas; tensão, placa e comprimento do trecho 2 vazios; cabo e instalação do trecho 2 copiados do trecho 1; com duas fases, o neutro do circuito sai, e a tela diz isso;
  - os mesmos campos do transformador de quadro, com a tensão única no monofásico, e dois blocos, "Do quadro ao transformador" e "Do transformador à carga", cada um com a tensão, a corrente, a seção, o disjuntor e a queda;
  - o resumo do circuito: trecho 1, interna, trecho 2, total contra 4% e acumulada até a carga;
  - mudar as fases acerta a ligação quando ela deixa de servir, com aviso na tela.
  Desmarcar pede confirmação só se há dado da placa preenchido, e não deixa rascunho nem pendência. Copiar ou excluir o circuito leva ou apaga o transformador.
- [ ] **Passo 2: tabela e celular.** A linha do circuito mostra o trecho 1, com "via TR1, 15 kVA, 380 V para 220 V", e a situação do circuito inteiro, a pior entre trechos, transformador e total. A queda acumulada da linha é a da carga. No celular, o cartão mostra os dois trechos, com a tensão de cada um. Campo por terminar: "–" em tudo o que depende dele, também nos quadros acima.
- [ ] **Passo 3:** e2e com o exemplo trifásico da tarefa 1, 20 m e 3 m, em 1366x768 e 390x844, sem rolagem horizontal da página, com os números da tabela e capturas em `scratchpad\telas-trafo-carga`.
- [ ] **Passo 4:** `npm test`, `npm run build`, o e2e dos quadros, commit `Telas do transformador para uma carga específica`.

---

### Task 4: unifilar, relatório Word e versão 0.6.0

**Arquivos:** `src/modulos/quadros/unifilar/{folhas,desenho,tabela,simbolos}.ts`, `src/modulos/quadros/relatorio.ts`, `src/modulos/quadros/resumo.ts`, `package.json` e `package-lock.json`, com testes.

**Consome:** `ResultadoCircuito`, a emissão da tarefa 2 e os símbolos e textos da parte A.

- [ ] **Passo 1: testes que falham:**
  - folha: na linha do circuito, disjuntor, trecho 1, símbolo do transformador (isolador ou autotransformador), disjuntor e trecho 2, e a carga; nome, potência, tensões, ligação e impedância; sem sobreposição com 1, 2 e 3 fases, observação longa e circuito vizinho sem transformador; a tabela da folha mostra a potência da carga, e o "Soma total" não muda de regra;
  - Word: o transformador entra na tabela de transformadores com o circuito que alimenta; os dois trechos nas tabelas de circuitos, com a tensão de cada um; memória com correntes nominais, carregamento, perdas, queda interna e a soma contra 4%; situação e conclusão levam em conta o circuito inteiro; os avisos do equipamento;
  - projeto sem transformador em circuito: folha e Word idênticos aos da 0.5.0;
  - versão 0.6.0.
- [ ] **Passo 2:** implementar. Capturas das folhas e um `exemplo.docx`, gerado pelo app no Chrome, em `scratchpad\unifilar-trafo-carga`.
- [ ] **Passo 3:** `npm test`, `npm run build`, os e2e de unifilar e relatório, commit `Unifilar e Word com transformador em circuito; versão 0.6.0`.
