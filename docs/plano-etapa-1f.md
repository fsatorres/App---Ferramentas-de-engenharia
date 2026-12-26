# Etapa 1, entrega 5 (curto-circuito básico): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** calcular a corrente de curto em cada quadro e no fim de cada linha e verificar interrupção, disparo instantâneo e aquecimento do cabo.

**Arquitetura:** `curto.ts` é uma conta à parte, feita depois do dimensionamento e sem o alterar. Recebe o projeto e o `ResultadoProjeto` e devolve `ResultadoCurto`; `calcularProjeto` só o anexa e soma as pendências e reprovações dele. As impedâncias são de sequência (Z1 e Z0 com o retorno pelo neutro), acumuladas da fonte até cada ponto.

**Tecnologias:** as já instaladas. Nenhuma dependência nova.

**Projeto de referência:** [projeto-etapa-1f.md](projeto-etapa-1f.md), aprovado.

## Regras gerais
- Caminhos a partir de `app-ferramentas/`. Interface e mensagens em português; números no formato brasileiro.
- **Projeto sem `curto`, ou com ele desligado: resultado idêntico ao da 0.6.0 (48201a9), campo a campo, inclusive folha e Word.**
- Nunca "ATENDE" indevido. Com o cálculo ligado, dado que falta deixa pendente, e valor não calculado sai como "–". **Sem o I²t do catálogo ou a conferência, o circuito fica pendente.**
- O curto não muda seção, curva nem disjuntor: reprova e diz o que resolveria.
- Nenhum nome de cliente, dado real de obra ou texto de norma no repositório (é público). Números de norma e de catálogo com a fonte citada.
- Teste antes do código. Cada tarefa termina com `npm test` e `npm run build` sem erros e um commit. Não enviar ao GitHub.
- Pacote principal: a tarefa 1 o reduz; depois dela, cada tarefa mantém as telas e os textos novos nos arquivos carregados sob demanda, e o limite de 650 kB não sobe.

## Regras do cálculo
1. **Tensão:** 1,05 na Ik máxima e 0,95 na mínima, sobre a tensão nominal do trecho.
2. **Z1 e Z0.** Cabo: Z1 = R + jX da fase; Z0 = Z1 + 3 Zn, com Zn a do neutro na seção dele; sem neutro, não há caminho fase-neutro. Condutores em paralelo dividem a impedância.
3. **Correntes:** Ik3 = cUf/|Z1|; Ik2 = √3·cUf/|2 Z1|; Ik1 = 3cUf/|2 Z1 + Z0|.
4. **Transformador:** Z = R + jX da placa, com R das perdas em carga (totais menos em vazio), referida ao secundário. Z1 passa por ele com a relação de tensões ao quadrado, mais Z. Z0: no triângulo-estrela só a Z do transformador; na estrela-estrela e no autotransformador, a Z0 de cima, referida, mais Z, e exige neutro no trecho de cima. Sem esse neutro, a corrente fase-neutro fica pendente. Monofásico: o laço do primário (2 Z1 entre fases; (2 Z1 + Z0)/3 fase-neutro), referido ao secundário, mais Z.
5. **Temperatura dos cabos.** R corrigida pelo coeficiente do material (cobre 0,00393 e alumínio 0,00403, a 20 °C) a partir da temperatura do catálogo. Máxima: 20 °C. Mínima: no trecho verificado, a final de curto (160 °C; 140 °C em PVC acima de 300 mm²; 250 °C em EPR, HEPR e XLPE); nos de cima, a de serviço.
6. **Ik máxima de um ponto:** a maior das que podem ocorrer nele. **Ik mínima no fim da linha:** a menor das possíveis com os condutores dela (com neutro, a fase-neutro também; duas ou mais fases, a fase-fase).
7. **Fonte.** *Transformador:* placa, triângulo-estrela, com um cabo opcional até a origem e potência de curto da média tensão opcional (Zq = 1,1·U²/Sk, R = 0,1 X); sem ela, rede infinita, com aviso de que a mínima pode ser menor. *Corrente:* Ik máxima e mínima na origem, Z1 = Z0 = cUf/Ik. Sem ângulo: a impedância de um ponto é `w·e^(jθ) + B`, com w real; na máxima vale o menor módulo entre θ = 0° e θ = 90°; na mínima, w + |B|. Só a máxima: disparo pendente. Mínima maior que a máxima: erro.
8. **Onde cada disjuntor é verificado.** Circuito: no quadro. Alimentador: no início dele, isto é, no quadro de cima ou na origem. Disjuntor geral de um quadro: no barramento dele, só interrupção. Trecho 2 de um circuito com transformador: na saída do transformador. Trecho 2 de um quadro com transformador: o disjuntor fica no fim da linha; só interrupção, com o aviso de que a linha entre o transformador e o quadro depende da condição do item 5.3.5.3 a) da NBR 5410.
9. **Interrupção:** capacidade ≥ Ik máxima no ponto do disjuntor.
10. **Disparo:** Ik mínima no fim ≥ múltiplo × In: 5 (B), 10 (C), 20 (D), ou o ajuste informado. Reprovado, dizer o comprimento máximo e, se houver, a curva e a menor seção que resolvem.
11. **Cabo:** k da Tabela 30: cobre 115, 103 (PVC acima de 300 mm²) e 143 (EPR, HEPR, XLPE); alumínio 76, 68 e 94. LSHF/A como PVC, com aviso (guia da Prysmian). S é a de um só condutor, a menor entre fase e neutro. I é a Ik máxima no início da linha.
    - I²·0,1 ≤ k²S² **e disparo aprovado**: atende, sem catálogo.
    - Senão, com I²t informado que valha até a Ik daquele ponto: atende se I²t ≤ k²S²; acima, não atende.
    - Senão, com conferência válida: atende, com a referência citada. Senão, pendente.
    - Aviso, uma vez no projeto, de que o k abaixo de 10 mm² não está normalizado.
12. **Conferência:** guarda Ik, seção, neutro, In e curva da hora. Deixa de valer, e volta a pendente dizendo por quê, se a Ik subir, a seção de fase ou neutro diminuir, ou o cabo, o In ou a curva mudarem.
13. **Tabela de disjuntores:** a linha vale para In entre `de` e `ate`, na curva e com tensão de linha até `tensao`. Duas linhas que servem: erro que diz quais. Nenhuma: pendente. O valor particular de um disjuntor prevalece.

**Linhas prontas, do catálogo Easy9 da Schneider** (p. 8 a 10; sem I²t, que ele não traz):

| Linha | In | Curva | Até 230 V entre fases | Até 400 V |
|---|---|---|---|---|
| Easy9 3 kA | 6 a 63 A | B e C | 5 kA | 3 kA |
| Easy9 6 kA | 6 a 63 A | C | 10 kA | 6 kA |
| Easy9 70 a 125 A | 70 a 125 A | C | 4,5 kA | 4,5 kA |

## Pontos de atenção
1. Transformador triângulo-estrela: a fase-neutro no secundário passa da trifásica; usar só a trifásica subestima a interrupção (tarefa 2).
2. I²t digitado vale até certa Ik; a rede muda, a Ik sobe, e o valor deixa de servir (tarefa 2).
3. Disjuntor de tensão menor que a do quadro (440/254 V com linha até 400 V): pendente, não aprovado (tarefa 2).
4. Quadro só com reservas, sem dimensionamento ou com campo por terminar: "–" e pendente nele e no que depende dele, sem `NaN` (tarefa 2).
5. App 0.6.0 recebe estudo com curto: pede atualização, sem apagar nem alterar (tarefa 3).

---

### Task 1: pacote menor e duas pendências

**Arquivos:** `src/telas/App.tsx`, `src/telas/quadros/AbasSobDemanda.tsx`, `src/telas/quadros/Projeto.tsx`, `src/telas/ListaEstudos.tsx`, `src/estudos/emissaoQuadros.ts`, `src/telas/quadros/RelatorioQuadros.tsx`, com testes.

- [ ] **Passo 1:** separar do pacote principal o que só o projeto de quadros usa, com o `sobDemanda` que já existe. Meta: principal **abaixo de 560 kB**. Sem piscar a tela ao trocar de estudo, sem perder edição por salvar, e tudo disponível sem internet (`e2e/offline.spec.ts`). Falha ao carregar: a mensagem que já existe.
- [ ] **Passo 2: nome após "Novo estudo".** Teste que falha: o que se digita logo depois do clique (até a tela mudar) não renomeia o estudo anterior. Reprodução: `scratchpad\rev-1e-final\s\renome.mjs`. Corrigir na causa.
- [ ] **Passo 3: motivo da queda que mudou.** Testes: revisão de até 0.4.2 em que a queda de um alimentador mudou mostra a nota da 0.4.3; em que só mudou a de um circuito de duas fases com neutro, a nota "A queda dos circuitos de duas fases com neutro e cargas de fatores de potência diferentes foi corrigida na versão 0.6.0"; revisão da 0.4.3 à 0.5.0, a mesma nota; as duas quando ocorrem as duas; nenhuma em revisão da 0.6.0.
- [ ] **Passo 4:** `npm test`, `npm run build`, a suíte e2e inteira, commit `Divide o pacote principal e corrige duas pendências`.

---

### Task 2: cálculo

**Arquivos:** criar `src/modulos/quadros/impedancia.ts` (números complexos, cabos, transformadores e fonte) e `src/modulos/quadros/curto.ts` (percurso e verificações); mudar `projeto.ts`, `calculo.ts`, `resumo.ts`, `onde.ts` e o que a conta pedir, com testes.

**Produz:**
```ts
// projeto.ts
export type FonteDeCurto =
  | { modo: 'transformador'; potencia: number | null; impedancia: number | null; perdasVazio: number | null; perdasTotais: number | null;
      potenciaDeCurto: number | null; // MVA, na média tensão; null: rede infinita
      cabo: { origemCabo: string; arranjo: string | null; secao: number | null; neutro: number | null; condutoresPorFase: number; comprimento: number | null } | null }
  | { modo: 'corrente'; maxima: number | null; minima: number | null }; // kA
export type LinhaDeDisjuntor = {
  id: string; nome: string; de: number; ate: number; curva: 'B' | 'C' | 'D' | null; // null: qualquer
  tensao: number; capacidade: number | null; // V entre fases; kA
  i2t: number | null; i2tAte: number | null; // A²s, e a Ik, em kA, até a qual ele vale
  ajuste: number | null; // múltiplo de In do disparo instantâneo; null: o da curva
};
export type DisjuntorParticular = Partial<Pick<LinhaDeDisjuntor, 'capacidade' | 'i2t' | 'i2tAte' | 'ajuste'>> & {
  conferido?: { referencia: string; ik: number; secao: number; neutro: number | null; origemCabo: string; in: number; curva: string };
};
export type Curto = {
  ligado: boolean; fonte: FonteDeCurto; disjuntores: LinhaDeDisjuntor[];
  particulares: Record<string, DisjuntorParticular>; // pelo alvo do trecho; o geral de um quadro, `alvoDoGeral(id)`
};
export type Projeto = { /* como hoje */ curto?: Curto };
export const LINHAS_PRONTAS: { nome: string; fonte: string; linhas: Omit<LinhaDeDisjuntor, 'id'>[] }[];

// curto.ts
export type Verificacao = { classe: 'atende' | 'nao-atende' | 'pendente'; texto: string; passos: Passo[] };
export type CurtoNoPonto = { maxima: number | null; tipo: 'trifásica' | 'fase-fase' | 'fase-neutro' | null }; // A
export type CurtoNaLinha = {
  noInicio: CurtoNoPonto; minimaNoFim: number | null; tipoDaMinima: CurtoNoPonto['tipo'];
  interrupcao: Verificacao; disparo?: Verificacao; cabo?: Verificacao; // ausentes quando não se aplicam (regra 8)
  comprimentoMaximo?: number; sugestoes: string[]; avisos: string[];
};
export type ResultadoCurto = {
  origem: CurtoNoPonto; quadros: Record<string, CurtoNoPonto>;
  linhas: Record<string, CurtoNaLinha>; // pelo alvo, como em `particulares`
  pendencias: { alvoId: string | null; mensagem: string }[]; avisos: string[];
};
export function calcularCurto(p: Projeto, r: ResultadoProjeto, porTerminar?: PorTerminar): ResultadoCurto;
// calculo.ts: ResultadoProjeto.curto?: ResultadoCurto; `pendencias` e `atende` já com ele
// resumo.ts: as situações de trecho, circuito, quadro e projeto consideram as verificações
```

- [ ] **Passo 1: testes que falham**, cabo Corfitox em trifólio, `toBeCloseTo` em A com tolerância de 0,5. Fonte: 150 kVA, 3,5%, 1.850 W em carga, 380/220 V, rede infinita. Alimentador do QDG: 15 m, 70 mm², neutro 70 mm².

| Ponto | Ik máxima | Ik mínima |
|---|---|---|
| Origem | 6.837,0 A, trifásica | |
| QDG | 6.304,9 A, trifásica (fase-neutro: 5.810,5) | |
| Fim do circuito F-N de 2,5 mm², 25 m | | 324,9 A |
| O mesmo com 60 m | | 138,3 A |
| TR1, 75 kVA, 4%, 1.400 W em carga, trecho 1 de 25 mm² e 30 m sem neutro | | 2.821,3 A, fase-fase, no fim do trecho 1 |
| QD2 a 220/127 V, trecho 2 de 70 mm² e 5 m | 3.375,7 A, fase-neutro (trifásica: 3.019,5) | |
| Fonte de 10 kA e 6 kA, QDG | 9.323,4 A | 314,3 A no fim do circuito de 25 m |
| Origem com 100 MVA na média tensão | 6.538,7 A | |

  C16, 2,5 mm²: disparo atende com 25 m e não com 60 m; comprimento máximo 51,7 m; B16, 104,3 m ± 0,2; 4 mm² com C16, 83,3 m ± 0,2; k²S² = 82.656 A²s. Linha de 6 kA no QDG: não atende. E cada regra de 7 a 13, com os cinco pontos de atenção.
- [ ] **Passo 2:** rodar e ver falhar. **Passo 3:** implementar.
- [ ] **Passo 4: conferência larga, no scratchpad, fora do commit, em cerca de um minuto:** (a) 1.000 projetos sorteados sem curto, e os mesmos com ele desligado, iguais aos da 48201a9; (b) 2.000 com curto, com transformadores de quadro e de circuito, contra uma solução nodal independente em números complexos, fase a fase, com as mesmas hipóteses: máxima nunca abaixo, mínima nunca acima, diferença típica abaixo de 0,1% quando o ângulo da fonte é conhecido; (c) ligar o curto não muda seção, disjuntor nem queda; (d) apagar um dado qualquer do curto nunca leva a "ATENDE".
- [ ] **Passo 5:** `npm test`, `npm run build`, commit `Curto-circuito básico no cálculo`.

---

### Task 3: gravação, troca de arquivos e revisões emitidas

**Arquivos:** `src/estudos/` (`validacao.ts`, `arquivo.ts`, `modulos.ts`, `emissaoQuadros.ts`, `unifilarEmitido.ts`, `tipos.ts`, criar `curtoEmitido.ts`) e `src/modulos/quadros/sanear.ts`, com testes.

**Consome:** `Curto` e `ResultadoCurto`. **Produz:** versão **9** do arquivo só quando há `curto`, no projeto ou numa revisão emitida.

- [ ] **Passo 1: testes que falham:** gravar, ler, exportar, importar e backup mantêm `curto` byte a byte; versão 9 só com ele; campo inválido recusado com o lugar dito em português; `particulares` de alvo que não existe mais saem ao sanear, sem perder o resto; excluir ou copiar circuito e quadro apaga ou não leva a conferência; a revisão emitida guarda a fonte, a Ik dos quadros e, por linha, Ik, capacidade e as três situações; mudar fonte, tabela ou conferência depois de emitir acusa a mudança.
- [ ] **Passo 2:** implementar.
- [ ] **Passo 3: prova com a 0.6.0 de verdade** (48201a9, por `git archive` no scratchpad): recusa por arquivo e por registro no banco, que fica byte a byte igual.
- [ ] **Passo 4:** `npm test`, `npm run build`, commit `Grava e troca estudos com curto-circuito`.

---

### Task 4: telas

**Arquivos:** criar `src/telas/quadros/Curto.tsx`; mudar `Projeto.tsx`, `AbasSobDemanda.tsx`, `DetalheTrecho.tsx`, `TabelaCircuitos.tsx`, `Consulta.tsx`, `Pendencias.tsx`, `edicao.ts`, `estilos.css`, com testes e um e2e.

- [ ] **Passo 1: testes que falham.** Aba **"Curto-circuito"**, entre "Quadros" e "Unifilar", sob demanda:
  - caixa "Verificar curto-circuito", desligada; desligar guarda os dados;
  - fonte nos dois modos, com os campos do projeto de referência e o que cada um significa em uma linha;
  - tabela de disjuntores com incluir, excluir e **"Preencher com"** as linhas prontas, que não duplica nem apaga o que o usuário digitou; diz que o I²t precisa vir do fabricante;
  - resultado: por quadro, Ik máxima e tipo; por linha, Ik máxima, Ik mínima e as três verificações, com o motivo e as sugestões; clique abre o circuito;
  - em cada linha pendente pelo I²t, o valor particular ou "Conferido no catálogo", que só aceita com a referência escrita; conferência vencida diz por quê.
- [ ] **Passo 2:** no detalhe do trecho, um bloco com as três verificações e a memória; na tabela de circuitos, a situação já as inclui, sem coluna nova; em "Verificações", os itens levam à aba certa. No celular, a consulta mostra as Ik e as verificações, sem editar.
- [ ] **Passo 3:** e2e com o exemplo do projeto de referência, em 1366x768 e 390x844, sem rolagem horizontal da página, capturas em `scratchpad\telas-curto`.
- [ ] **Passo 4:** `npm test`, `npm run build`, os e2e dos quadros, commit `Telas do curto-circuito`.

---

### Task 5: unifilar, relatório Word e versão 0.7.0

**Arquivos:** `src/modulos/quadros/unifilar/{folhas,desenho,tabela}.ts`, `src/modulos/quadros/relatorio.ts`, `resumo.ts`, `dimensionamento.ts` (avisos), `package.json` e `package-lock.json`, com testes.

- [ ] **Passo 1: testes que falham:**
  - folha: Ik máxima no barramento e capacidade de interrupção junto de cada disjuntor, só com o curto ligado, sem sobreposição;
  - Word: seção de curto-circuito com a fonte, as hipóteses (fatores de tensão da IEC 60909, temperaturas, rede infinita, sem o fator KT e sem a contribuição de motores), correntes por quadro, as três verificações por linha, os disjuntores com a fonte dos dados, as conferências com a referência, a memória e os avisos (motores, DPS e barramento, k abaixo de 10 mm²);
  - os textos "não verifica curto-circuito, capacidade de interrupção" mudam só com o curto ligado: continuam fora a seletividade, a coordenação de retaguarda e a proteção contra choques;
  - conclusão e situação consideram o curto; desligado, folha e Word idênticos aos da 0.6.0;
  - versão 0.7.0.
- [ ] **Passo 2:** implementar. Capturas das folhas e um `exemplo.docx`, gerado pelo app no Chrome, em `scratchpad\unifilar-curto`.
- [ ] **Passo 3:** `npm test`, `npm run build`, os e2e de unifilar e relatório, commit `Unifilar e Word com curto-circuito; versão 0.7.0`.
