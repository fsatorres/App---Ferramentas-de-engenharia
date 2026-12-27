# Etapa 1, entrega 5b (curto-circuito simplificado, 0.7.1): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** a aba de curto-circuito responde a uma pergunta: qual a corrente de curto neste ponto e qual disjuntor escolher. O disjuntor de cada circuito se escolhe em uma lista na própria tabela.

**Arquitetura:** `curto.ts` continua sendo uma conta à parte. Muda **quem** é analisado e **quais** verificações entram; as impedâncias e as correntes não mudam. O I²t deixa de ser verificado: o app calcula o máximo que o cabo suporta e o mostra na especificação de compra.

**Tecnologias:** as já instaladas. Nenhuma dependência nova.

**Projeto de referência:** as decisões do usuário de 26/12/2026, abaixo. Substituem, em [projeto-etapa-1f.md](projeto-etapa-1f.md), a regra "sem o I²t fica pendente" e a verificação de todos os circuitos. As regras de cálculo de [plano-etapa-1f.md](plano-etapa-1f.md) valem no que não for dito aqui.

## Decisões do usuário
1. Circuitos simples (iluminação, tomadas) escolhem só a curva, em geral B ou C: sem análise de curto e **sem pendência** por ela.
2. São analisados os disjuntores principais dos quadros e as cargas que o usuário marcar.
3. A corrente no ponto aparece com clareza, para escolher o disjuntor; o app diz se o kA escolhido é suficiente.
4. Um aviso por quadro sobre os disjuntores dos circuitos: **só na tela**, nunca no Word nem na folha.
5. O relatório **não lista verificações não feitas** do curto-circuito.
6. O I²t não se preenche nem se verifica: sem valor padrão, sem campo obrigatório, sem pendência e sem reprovação. O app mostra o **I²t máximo admissível pelo cabo** como referência de compra, em um texto de especificação pronto.
7. Disjuntor do circuito em lista suspensa na tabela.
8. A mesma especificação irá para uma lista de materiais, última entrega do projeto: fora da 0.7.1.

## Regras gerais
- Caminhos a partir de `app-ferramentas/`. Interface e mensagens em português simples; números no formato brasileiro.
- **Projeto sem `curto`, ou com ele desligado: resultado, arquivo, folha e Word idênticos aos da 0.7.0 (5dc0472), campo a campo.** Única exceção: a lista de disjuntores na tabela da tela.
- **As correntes de curto (Ik em cada ponto) não mudam em relação à 0.7.0.**
- Nunca "ATENDE" indevido: linha analisada sem kA fica pendente; o que não é analisado não recebe veredito de curto.
- O curto não muda seção, curva nem disjuntor.
- Nenhum nome de cliente, dado real de obra ou texto de norma no repositório (é público). Números de catálogo com a fonte citada. Os PDFs não entram no repositório.
- Teste antes do código. Cada tarefa termina com `npm test` e `npm run build` sem erros e um commit. Não enviar ao GitHub.
- Pacote principal até 650 kB; telas e textos do curto nos arquivos carregados sob demanda.

## Regras do curto simplificado
1. **Quem é analisado,** com o cálculo ligado:
   - o disjuntor geral de cada quadro (`alvoDoGeral`), no barramento dele;
   - o disjuntor de cada alimentador, no início dele (origem ou quadro de cima), e o do trecho 2 de um quadro com transformador;
   - os circuitos com `particulares[id].analisar === true`; com transformador no circuito, os dois trechos.
   Os demais circuitos não têm entrada em `ResultadoCurto.linhas`, nem pendência, reprovação ou aviso de curto.
2. **Verificação sempre feita:** interrupção. O kA vem, nesta ordem: do escolhido para o disjuntor (`capacidade`), da linha de catálogo escolhida ou da primeira que serve. Sem nenhum: pendente, "Escolha o kA do disjuntor: o curto aqui é de X kA; use Y kA ou mais.".
3. **kA mínimo sugerido:** o menor da série `3; 4,5; 5; 6; 10; 15; 16; 18; 20; 25; 35; 36; 50; 65; 70; 85; 100` que seja ≥ Ik máxima no ponto. Acima de 100 kA: a própria Ik arredondada para cima, em kA inteiros. O arredondamento do texto nunca faz um kA insuficiente parecer suficiente.
4. **Disparo no fim da linha** (`curto.verificarDisparo === true`; ausente = desligado): a verificação do disparo instantâneo da 0.7.0, só nas linhas analisadas. Desligado: não é calculado, não aparece e não deixa nada pendente, inclusive a mínima da fonte que falte.
5. **Cabo e I²t: nenhum veredito.** Saem do cálculo a verificação do aquecimento, a comparação com o I²t do disjuntor e a conferência no catálogo. Em cada alimentador e circuito analisado, `i2tMaximo` = k²·S², S a de um só condutor, a menor entre fase e neutro, com o k da Tabela 30 como na 0.7.0 (6 mm², cobre, PVC: 476.100 A²s). Isolação fora da tabela ou trecho sem seção: null, e a especificação sai sem o I²t. O geral de um quadro e o do trecho 2 de um quadro com transformador, que estão no barramento, não têm I²t.
6. **Especificação**, em cada linha analisada com disjuntor e Ik conhecidos: "Disjuntor 3P 32 A, curva C, mínimo 10 kA em 380 V, I²t máximo de 476.100 A²s no curto de 6,55 kA". Sem curva acima de 125 A ou em linha de catálogo sem curva. Sem I²t, o texto termina na tensão: "Disjuntor 3P 50 A, curva C, mínimo 10 kA em 380 V". Polos como na folha. kA mínimo da regra 3; a tensão é a entre fases do ponto; em disjuntor de 1 polo, o par fase-neutro/entre fases, como nos catálogos ("em 220/380 V", "em 127/220 V"), ou um só valor se as duas forem iguais. O curto citado é a corrente no cabo, a maior entre a de fase e a do neutro, como a regra 11 de 1f. O I²t é arredondado para baixo, a inteiro. **"ATENDE" não significa I²t conferido**: a ajuda da tela diz que o I²t é um limite máximo, para comparar com o catálogo na compra.
7. **Aviso por quadro, só na tela:** `ResultadoCurto.avisosDosQuadros[quadroId]` = "Curto neste quadro: X kA. Os disjuntores dos circuitos também precisam suportar esse valor, ou ter a proteção do disjuntor a montante confirmada pelo fabricante." Só em quadro com algum circuito não analisado. Não entra em `avisos`, no Word, na folha nem na emissão.
8. **Situação do projeto:** ATENDE não depende do que não é analisado.
9. **Projetos da 0.7.0:** abrem sem perda. `verificarDisparo` e `analisar` vêm ausentes; nada do que foi digitado se perde. Circuito com algum valor próprio (`particulares[id]` com `capacidade`, `disparo`, `energia`, `conferido` ou `linhaId`) passa a `analisar: true` na leitura. `energia` e `conferido` ficam no arquivo como vieram, sem uso.
10. **Arquivo:** a versão sobe para 10 só quando houver `verificarDisparo` ou `analisar`; senão, continua a de hoje.

## Pontos de atenção
- Revisão emitida na 0.7.0: o que deixou de ser verificado aparece como "verificação retirada", sem travar a leitura.
- Quadro sem disjuntor geral: o alimentador dele responde pela linha.
- Projeto só com a origem e nenhum quadro calculado: nada de "undefined" nem NaN na tela.
- Trocar a tensão do quadro depois de escolher o kA: o kA vale para a tensão em que foi escolhido, como hoje; a mensagem pede para escolher de novo.
- Lista de disjuntores com correntes fora da série do projeto ou curva D: o valor atual sempre aparece na lista.

---

### Task 1: cálculo, especificação e gravação

**Arquivos:** `src/modulos/quadros/{projeto,curto,resumo,sanear,rascunhos}.ts`, `src/estudos/*` (validação, arquivo, `curtoEmitido.ts`), e os testes deles.

**Produz:**
- `Curto.verificarDisparo?: true`; `DisjuntorParticular.analisar?: true`
- `kaMinimo(ikEmA: number): number` e `SERIE_DE_KA: readonly number[]` em `curto.ts`
- `CurtoNaLinha.kaMinimo: number | null`; `ResultadoCurto.avisosDosQuadros: Record<string, string>`
- `CurtoNaLinha.i2tMaximo: number | null` (A²s) e `CurtoNaLinha.especificacao: string | null`; saem `cabo`, `conferido` e `aConferir`

- [ ] Testes: o texto exato da regra 6 para 6 mm² PVC, 3P 32 A C, 6,55 kA e 380 V; EPR/HEPR com k 143; neutro reduzido manda; geral sem I²t; acima de 125 A sem curva.
- [ ] Testes: a tabela da regra 3 (6.550 A dá 10; 4.390 dá 4,5; 1.200 dá 3; 6.000 dá 6; 6.001 dá 10; 100.500 dá 101).
- [ ] Testes: regras 1, 2, 4, 5, 6, 7, 8, 9 e 10. O projeto de referência da 0.7.0 (transformador de 150 kVA) mantém 6,99 kA na origem e 6,55 kA no QDG; o circuito de tomadas sai do resultado; com 10 kA no geral e no alimentador, o projeto atende.
- [ ] Propriedade: em projetos sorteados, as Ik de `origem`, `quadros` e das linhas analisadas são iguais às da 0.7.0; com `verificarDisparo` e todos os circuitos marcados, os vereditos de interrupção (com o mesmo kA) e de disparo são os da 0.7.0.
- [ ] Implementar, `npm test`, `npm run build`, commit "Curto-circuito: só os principais e os marcados; especificação do disjuntor".

### Task 2: telas

**Arquivos:** `src/telas/quadros/{Curto,CurtoDaLinha,TabelaCircuitos,edicao}.ts*`, o detalhe do circuito, `estilos.css`, testes e `e2e/`.

- [ ] **Aba "Curto-circuito"**, nesta ordem: ligar; fonte; **"Corrente em cada ponto"**, uma linha por quadro na ordem da instalação, com o nome, a Ik em destaque e "Disjuntor de Y kA ou mais"; dentro de cada quadro, os disjuntores analisados: nome, corrente e curva, curto no ponto dele, kA em lista suspensa, situação e, abaixo, a especificação de compra, com "Copiar". O aviso do quadro (regra 7) logo abaixo das linhas dele.
- [ ] **Lista de kA:** "Escolha…", a série da regra 3 com "(mínimo)" no valor sugerido, e o valor atual se estiver fora dela. Escolher grava `capacidade: { ka, tensao }` com a tensão entre fases do ponto. Se o kA vem de uma linha de catálogo, a lista mostra "Do catálogo: 6 kA".
- [ ] **"Analisar outro circuito":** lista suspensa com os circuitos ainda não analisados; escolher acrescenta a linha; a linha de circuito tem "Retirar da análise". No detalhe do circuito, na aba "Quadros", a marca "Analisar curto-circuito".
- [ ] **Recolhidos, fechados por padrão:** "Verificar o disparo no fim da linha" (a marca, a ajuda em uma frase e, ligada, a mínima e a situação por linha) e "Catálogos de disjuntores" (o editor de linhas que já existe, sem os campos de I²t nem "Dividir por In"). Abrem sozinhos se têm erro ou campo por terminar. Somem os campos de I²t próprio e a conferência no catálogo.
- [ ] **Tabela de circuitos, coluna "Disjuntor":** uma única lista. Primeiro "Automático, curva B", "Automático, curva C" e "Automático, curva D", o atual com o resultado entre parênteses, por exemplo "Automático (C16)"; depois os grupos (`optgroup`) "Curva B", "Curva C" e "Curva D" com as correntes, "B10", "C16". Acima de 125 A a curva não aparece: grupo "Acima de 125 A", "160 A", que mantém a curva guardada. Uma escolha muda corrente e curva em um só passo de desfazer. O mesmo controle no detalhe do circuito e no alimentador, no lugar dos dois campos.
- [ ] Teclado: Tab, Enter e Shift+Enter seguem como nas outras colunas. No celular, a aba de curto continua de consulta e legível em 390 px.
- [ ] Testes de tela e um e2e: ligar, informar a fonte, ver a corrente, escolher o kA até atender, marcar um circuito, escolher "B10" na tabela.
- [ ] `npm test`, `npm run build`, e2e completo, commit "Curto-circuito em uma tela só e disjuntor em lista na tabela".

### Task 3: folha, Word e versão 0.7.1

**Arquivos:** `src/modulos/quadros/{relatorio,relatorioCurto}.ts`, `src/modulos/quadros/unifilar/folhas.ts`, `package.json`, testes.

- [ ] **Word:** fonte; tabela "Corrente de curto-circuito em cada ponto" (ponto, Ik máxima, kA mínimo do disjuntor); tabela "Disjuntores analisados" (local, disjuntor, curto no ponto, kA, situação); mais a especificação de cada um; coluna de disparo só com `verificarDisparo`. Linhas de catálogo só se usadas, sem I²t. Nenhuma tabela de conferências. Memória só das verificações feitas.
- [ ] **Sem listas do que não foi verificado no curto:** saem da seção, das premissas, da conclusão e da folha as frases do curto que dizem o que não se verifica (seletividade, retaguarda, choques, motores, geradores, polo neutro, barramento e DPS, condutor de proteção). O escopo é dito pelo que foi feito: "Curto-circuito: capacidade de interrupção dos disjuntores analisados." mais "disparo no fim da linha" quando ligado. O aviso por quadro não aparece. Ficam as premissas do cálculo (tensões, KT, temperaturas, rede infinita, fontes secundárias) e a ressalva da linha entre transformador e quadro, que é um achado do projeto. O que o Word já dizia fora do curto não muda.
- [ ] **I²t:** a especificação diz "I²t máximo"; uma nota curta explica que é o que o cabo suporta (k²·S², NBR 5410, Tabela 30), para comparar com o catálogo do disjuntor na compra. Não é dito como verificação.
- [ ] **Folha:** Ik no barramento e a capacidade só nos disjuntores analisados; circuito não analisado sai como no desenho sem curto.
- [ ] Testes que leem o Word e a folha gerados e provam a ausência das frases e do aviso da tela.
- [ ] Versão 0.7.1. `npm test`, `npm run build`, commit "Word e unifilar do curto simplificado; versão 0.7.1".
