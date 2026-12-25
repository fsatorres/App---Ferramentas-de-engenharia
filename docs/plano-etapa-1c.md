# Etapa 1, entrega 3, parte 1 (unifilar): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** cada quadro de um projeto gera sozinho uma folha com o unifilar, a tabela do quadro e o carimbo, na tela, na impressão, em SVG e no Word.

**Arquitetura:** `src/modulos/quadros/unifilar/folhas.ts` transforma `Projeto` + resultado em folhas (dados puros, já com os textos). `desenho.ts` transforma cada folha em texto SVG, sem DOM. Tela, impressão, arquivo e Word usam o mesmo SVG. Nenhuma conta de dimensionamento é feita aqui.

**Tecnologias:** as já instaladas. Nenhuma dependência nova.

**Projeto de referência:** [projeto-etapa-1c.md](projeto-etapa-1c.md), seção "Unifilar" e critérios de aceite da parte 1. Esboço aprovado: `../esboco-unifilar.svg` (fora do repositório).

## Regras gerais
- Caminhos a partir de `app-ferramentas/`. Interface e mensagens em português; números no formato brasileiro.
- Nenhum resultado de cálculo muda: com ou sem os dados novos, `calcularProjeto` devolve o mesmo.
- O desenho nunca mostra como bom o que não está: trecho pendente ou reprovado sai marcado, com texto e não só cor, e a folha diz a situação do quadro. Valor não calculado sai como "–", nunca 0, `NaN` ou o valor antigo.
- Nenhum nome de cliente ou dado real de obra. Nenhum texto da norma. Números de norma com a tabela citada.
- Símbolos conferidos em 25/12/2026 na base da IEC 60617: condutores S00449 (um traço inclinado por fase; neutro, traço com ponto cheio na ponta de **cima**; proteção, traço com barra horizontal na ponta de cima), disjuntor S00287 (× no contato fixo e lâmina aberta), medidor S00934 (retângulo com seta para a direita na faixa de cima e "Wh" embaixo), DPS S00373 (retângulo com seta cheia no sentido da terra).
- Teste antes do código. Cada tarefa termina com `npm test` e `npm run build` sem erros e um commit. Não enviar ao GitHub.

## Pontos de atenção
1. Nome com `<`, `&`, aspas ou emoji: SVG válido e texto igual ao digitado (tarefa 2).
2. Nome de circuito ou de quadro muito longo: cortado com reticências no desenho, sem passar por cima de nada; inteiro na tabela, em até duas linhas (tarefa 2).
3. Quadro vazio, circuito sem carga, sem número ou sem fases: folha legível (tarefa 2).
4. App 0.3.1 recebe um estudo com os dados novos: pede atualização e não os descarta (tarefa 1).
5. Campo do desenho por terminar: não vira pendência de cálculo nem segura resultado (tarefa 1).

---

### Task 1: dados do desenho

**Arquivos:** modificar `src/modulos/quadros/projeto.ts`, `sanear.ts`, `onde.ts`, `rascunhos.ts`, `src/estudos/{tipos,validacao,modulos,arquivo}.ts`, `src/telas/quadros/{edicao.ts,Quadros.tsx,DetalheTrecho.tsx}`; criar `src/telas/quadros/DadosDoUnifilar.tsx`; testes ao lado.

**Produz:**
```ts
// projeto.ts — tudo opcional; ausente em estudos antigos
type Dps = { quantidade: number | null; tensao: number | null; classe: 'I' | 'II' | 'I+II' | 'III'; corrente: number | null }; // V e kA
type DadosDoUnifilar = {
  barramento: number | null;  // A
  dps: Dps | null;            // null: sem DPS
  reservas: number | null;    // espaços; null: o mínimo da Tabela 59
  entrada: string;            // observação do alimentador
};
Quadro.unifilar?: DadosDoUnifilar;
Circuito.observacao?: string;
Projeto.semMedidor?: true;
export function reservasMinimas(circuitos: number): number; // NBR 5410, Tabela 59
export const circuitosDoQuadro: (p: Projeto, quadroId: string) => number; // circuitos e quadros ligados direto nele
```

- [ ] **Testes de `reservasMinimas`:** 0→2, 1→2, 6→2, 7→3, 12→3, 13→4, 30→4, 31→5 (0,15 N para cima), 100→15.
- [ ] **Testes de gravação:** ida e volta (banco, arquivo, backup, edição pendente) com todos os campos; estudo sem eles volta idêntico e na mesma versão de antes. Com qualquer um deles, inclusive só rascunho, `versaoMinima` é 5. O app lê de 1 a 5. Confirmar contra o código de 0f4abf1..1bed821 (0.3.1, por exemplo `git show 44ffa62:src/...` em pasta temporária) que ele recusa a versão 5.
- [ ] **Teste de neutralidade:** em projetos sorteados, `calcularComRascunhos` com e sem os dados novos, e com rascunhos deles, devolve igual (`toEqual`), inclusive as pendências.
- [ ] **Aviso:** barramento menor que o disjuntor do alimentador dimensionado dá um aviso, junto do campo e em `avisosDo`: "Barramento de 63 A menor que o disjuntor geral de 100 A." Não é pendência e não impede ATENDE. Fica fora de `calcularProjeto`.
- [ ] **Tela, aba Quadros:** em "Dados para o unifilar" (`details`, fechado): "Corrente do barramento" (A), marca "Tem DPS" que abre quantidade, tensão (V), classe e corrente nominal (kA), "Espaços de reserva" com o mínimo como sugestão visível, "Observação na entrada". No detalhe do circuito, "Observação no unifilar" (até 60 caracteres). Reserva abaixo do mínimo mostra ajuda, sem bloquear: "A Tabela 59 da NBR 5410 pede ao menos 3." Ao lado, uma linha lembra que a capacidade de reserva entra no alimentador pelo campo "Reserva para crescimento".
- [ ] Excluir quadro ou circuito limpa os rascunhos novos; duplicar circuito copia a observação; colar do Excel não a copia do circuito modelo.
- [ ] Commit: `Guarda os dados do unifilar no projeto de quadros`

### Task 2: folhas e desenho

**Arquivos:** criar `src/modulos/quadros/unifilar/folhas.ts`, `desenho.ts`, `simbolos.ts` e testes.

**Consome:** tarefa 1; `calcularComRascunhos`, `situacaoDoTrecho`, `situacaoDoQuadro`, `relacaoDeCarga`, `potenciaDoCircuito`, `ordemDosQuadros`.

**Produz:**
```ts
// folhas.ts
export type Folha = { quadroId: string; titulo: string; numero: number; total: number; continua: boolean; /* e os textos do desenho, da tabela e do carimbo */ };
export function montarFolhas(e: EstudoQuadros, resultado: ResultadoProjeto, quando: Date): Folha[];
// desenho.ts
export function desenharFolha(f: Folha): string;      // folha inteira, viewBox "0 0 420 297" (A3 deitada, em mm)
export function desenharDiagrama(f: Folha): string;   // só o diagrama, sem tabela nem carimbo, para o Word
```

**Conteúdo de cada folha** (layout do esboço aprovado):
- Entrada: na raiz, "Rede", tensões e medidor (salvo `semMedidor`); nos demais, "Vem de <quadro>". Cabo como `3×70 (35) + T 35 mm²`, ou `2×[3×70 (35) + T 35] mm²` com condutores em paralelo; isolação, comprimento, queda do trecho e observação. Disjuntor geral com polos, corrente e curva.
- Quadro tracejado com nome, local e resumo: potência aparente instalada (soma vetorial), FP, demanda em kVA, fator de demanda resultante (demanda ÷ instalada), corrente do alimentador e situação.
- DPS só quando informado; barra de terra sempre. Corrente do barramento só quando informada.
- Uma saída por circuito e por quadro ligado abaixo, na ordem da aba Quadros, circuitos antes: fases, disjuntor, traços dos condutores, número, cabo, eletroduto, observação e destino. No fim, os espaços de reserva.
- Tabela com as colunas: Circ., Descrição, Pot. (W), FP, Fases, Tensão (V), Ib (A), Fase, Neutro, Terra (mm²), Isol., Circ. no eletr., Mét., Disj. (A), Comp. (m), ΔV acum. (%), A, B, C. Última linha: totais, com a soma das correntes por fase dos circuitos e a corrente demandada do quadro em linhas distintas e nomeadas.
- Carimbo: nome do projeto, cliente, local, "Diagrama unifilar" e o quadro, responsável, registro, ART, data, revisão, folha n/total, "Símbolos: IEC 60617" e a situação do projeto.
- Mais saídas que o que cabe: outra folha do mesmo quadro, com "continua na folha n" e "continuação da folha n". Letra nunca menor que 1,8 mm na folha A3. A quantidade por folha é constante e testada.

- [ ] **Teste do roteiro** (dados fictícios: 380/220 V, escritório, QDG a 15 m com 1 circuito agrupado; circuitos: iluminação 10×100 W FP 0,92 A E1 20 m; tomadas 10×200 W FP 0,92 C E1 25 m; chuveiro 5500 W FP 1 AB E2 18 m; ar-condicionado 2000 W FP 0,92 C E3 22 m; motor trifásico 3680 W FP 0,85 η 0,85 ABC E4 30 m): instalada 15,59 kVA; alimentador 26,46 A, 3P 32 A, 6 mm²; quedas acumuladas 2,08, 2,74, 2,24, 2,50 e 1,62%; 2 reservas.
- [ ] **Testes de verdade do desenho:** seção, disjuntor, corrente e queda de cada saída iguais aos do resultado, em projetos sorteados; polos iguais ao número de fases; número de traços igual a fases + neutro + terra. Trecho pendente sai com "PENDENTE" e "–"; reprovado, com "NÃO ATENDE".
- [ ] **Teste de sobreposição:** com larguras de letra estimadas por excesso, nenhum texto cruza outro texto, símbolo ou borda, para nomes curtos e longos, 0, 1, 18 e 40 saídas.
- [ ] **Testes dos pontos de atenção 1 a 3**, lendo o SVG com `DOMParser`. O SVG não tem script, link externo nem `foreignObject`, e usa fonte genérica.
- [ ] **Desempenho:** 5 quadros e 86 circuitos em menos de 200 ms, fora o cálculo.
- [ ] Gerar exemplos em PNG no scratchpad e olhar cada um antes de concluir.
- [ ] Commit: `Desenha o unifilar de cada quadro`

### Task 3: aba Unifilar, impressão e SVG

**Arquivos:** criar `src/telas/quadros/Unifilar.tsx` e teste; modificar `Projeto.tsx`, `src/telas/estilo.css` (ou o CSS existente) e `e2e/quadros.spec.ts`.

- [ ] Aba "Unifilar" entre "Quadros" e "Verificações", também no celular (só consulta). Escolha do quadro igual à da aba Quadros e mantida entre as abas; folhas do quadro escolhido, com o SVG acessível (`role="img"` e nome).
- [ ] Zoom: ajustar à largura (padrão) e tamanho real com rolagem. Um clique ou Enter numa saída leva ao circuito na aba Quadros (só no notebook).
- [ ] Marca "Mostrar o medidor na entrada".
- [ ] "Imprimir ou salvar em PDF": escolha de A3 ou A1 e de "este quadro" ou "todos"; imprime só as folhas, uma por página, deitadas, sem cortar nem página em branco.
- [ ] "Baixar SVG": um arquivo por folha do quadro escolhido, com nome seguro no Windows (`unifilar-QDG-1.svg`), usando a entrega de arquivo que o app já tem.
- [ ] Com pendência ou reprovação, um aviso acima do desenho com o caminho para Verificações.
- [ ] e2e: abrir a aba no projeto de teste, mudar a seção em Quadros e ver o desenho mudar; imprimir em PDF pelo Playwright (`page.pdf`, Chromium sem janela) e conferir a quantidade e o tamanho das páginas.
- [ ] Commit: `Mostra, imprime e exporta o unifilar`

### Task 4: unifilar no Word

**Arquivos:** modificar `src/relatorio/modelo.ts`, `src/modulos/quadros/relatorio.ts`, `src/telas/gerarRelatorio.ts`, `src/telas/quadros/RelatorioQuadros.tsx`; testes e `e2e/relatorio-quadros.spec.ts`.

- [ ] Novo bloco `{ imagem: { bytes: Uint8Array; nome: string } }` em `Bloco`, com texto alternativo e sem distorção.
- [ ] Seção "Diagrama unifilar", em página deitada, depois de "Árvore de quadros": uma imagem por folha, de `desenharDiagrama`, pelo `svgParaPng` existente, com pelo menos 200 dpi no tamanho impresso. Sem tabela nem carimbo, que o relatório já tem.
- [ ] Marca "Incluir o diagrama unifilar", ligada por padrão. Desligada, o Word sai igual ao de hoje.
- [ ] Se o desenho falhar, o relatório não sai incompleto em silêncio: a mensagem diz o que falhou e a emissão não é registrada.
- [ ] Versão 0.4.0 em `package.json` e no lock.
- [ ] Commit: `Inclui o unifilar no relatório Word`
