# Etapa 1, entrega 5b (curto-circuito simplificado, 0.7.1): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** a aba de curto-circuito responde a uma pergunta: qual a corrente de curto neste ponto e qual disjuntor escolher. O disjuntor de cada circuito se escolhe em uma lista na própria tabela.

**Arquitetura:** `curto.ts` continua sendo uma conta à parte. Muda **quem** é analisado e **quais** verificações entram; as impedâncias e as correntes não mudam. O I²t ganha uma tabela de referência, usada só quando não há dado melhor.

**Tecnologias:** as já instaladas. Nenhuma dependência nova.

**Projeto de referência:** as decisões do usuário de 26/12/2026, abaixo. Substituem, em [projeto-etapa-1f.md](projeto-etapa-1f.md), a regra "sem o I²t fica pendente" e a verificação de todos os circuitos. As regras de cálculo de [plano-etapa-1f.md](plano-etapa-1f.md) valem no que não for dito aqui.

## Decisões do usuário
1. Circuitos simples (iluminação, tomadas) escolhem só a curva, em geral B ou C: sem análise de curto e **sem pendência** por ela.
2. São analisados os disjuntores principais dos quadros e as cargas que o usuário marcar.
3. A corrente no ponto aparece com clareza, para escolher o disjuntor; o app diz se o kA escolhido é suficiente.
4. Um aviso por quadro sobre os disjuntores dos circuitos: **só na tela**, nunca no Word nem na folha.
5. O relatório **não lista verificações não feitas** do curto-circuito.
6. O I²t é difícil de achar: ter valor padrão.
7. Disjuntor do circuito em lista suspensa na tabela.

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
4. **Verificação completa do cabo** (`curto.verificarCabo === true`; ausente = desligada): disparo e aquecimento, como na 0.7.0, só nas linhas analisadas. Desligada: não são calculados, não aparecem e não deixam nada pendente, inclusive a mínima da fonte que falte.
5. **I²t, na verificação completa:** próprio do disjuntor; da linha de catálogo; **da referência** (regra 6); conferência no catálogo. A referência só entra quando os dois primeiros faltam ou não cobrem a corrente. O resultado diz de onde veio.
6. **I²t de referência:** minidisjuntores WEG MDWP, MDWS e MDWH, "Limite de energia I²t – 230/400 V", curvas B e C (WEG, Soluções Integradas para Instalações Elétricas, p. 10, 12 e 21). Para cada faixa de In (até 6; até 16; até 40; até 63; até 125 A) e cada Ik (1; 1,5; 2; 3; 4,5; 6; 10 kA), o **maior** valor entre as linhas que chegam àquela Ik e as faixas menores, com 3% de folga e arredondado para cima em 2 algarismos significativos. Os pontos não diminuem com a Ik nem com a faixa: onde uma linha termina (MDWP em 3 kA, MDWS em 6 kA), o valor dela continua valendo como piso. Vale para curvas B e C, até 125 A, até 400 V entre fases e até 10 kA; de 63 a 125 A, só a partir de 1,5 kA. Abaixo do primeiro ponto vale o primeiro. Fora disso, não há referência.
   O texto diz: "I²t de referência (minidisjuntores WEG); confirme com o do disjuntor comprado".
7. **Aviso por quadro, só na tela:** `ResultadoCurto.avisosDosQuadros[quadroId]` = "Curto neste quadro: X kA. Os disjuntores dos circuitos também precisam suportar esse valor, ou ter a proteção do disjuntor a montante confirmada pelo fabricante." Só em quadro com algum circuito não analisado. Não entra em `avisos`, no Word, na folha nem na emissão.
8. **Situação do projeto:** ATENDE não depende do que não é analisado.
9. **Projetos da 0.7.0:** abrem sem perda. `verificarCabo` e `analisar` vêm ausentes; kA, disparo, I²t, linhas de catálogo e conferências ficam guardados. Circuito com algum valor próprio (`particulares[id]` com `capacidade`, `disparo`, `energia`, `conferido` ou `linhaId`) passa a `analisar: true` na leitura.
10. **Arquivo:** a versão sobe para 10 só quando houver `verificarCabo` ou `analisar`; senão, continua a de hoje.

## Pontos de atenção
- Revisão emitida na 0.7.0: o que deixou de ser verificado aparece como "verificação retirada", sem travar a leitura.
- Quadro sem disjuntor geral: o alimentador dele responde pela linha.
- Projeto só com a origem e nenhum quadro calculado: nada de "undefined" nem NaN na tela.
- Trocar a tensão do quadro depois de escolher o kA: o kA vale para a tensão em que foi escolhido, como hoje; a mensagem pede para escolher de novo.
- Lista de disjuntores com correntes fora da série do projeto ou curva D: o valor atual sempre aparece na lista.

---

### Task 1: cálculo, I²t de referência e gravação

**Arquivos:** `src/modulos/quadros/{projeto,curto,resumo,sanear,rascunhos}.ts`, novo `src/modulos/quadros/i2tDeReferencia.ts`, `src/estudos/*` (validação, arquivo, `curtoEmitido.ts`), e os testes deles.

**Produz:**
- `Curto.verificarCabo?: true`; `DisjuntorParticular.analisar?: true`
- `kaMinimo(ikEmA: number): number` e `SERIE_DE_KA: readonly number[]` em `curto.ts`
- `CurtoNaLinha.kaMinimo: number | null`; `ResultadoCurto.avisosDosQuadros: Record<string, string>`
- `i2tDeReferencia(d: { in: number; curva: 'B' | 'C' | 'D'; tensao: number }, ik: number): PontoDeEnergia | null` (ik em A; devolve o ponto usado) e `FONTE_DO_I2T_DE_REFERENCIA: string`

- [ ] Medir as curvas da WEG no PDF (o caminho vem no despacho): p. 7 do arquivo é vetorial (MDWS); p. 5 (MDWP) e p. 16 (MDWH) são imagem. Anotar no relatório os valores lidos de cada linha e a calibração dos eixos. Valores de conferência, lidos a olho: MDWS 230/400 V em 6 kA: 16, 31, 45 e 60 mil A²s; MDWP em 3 kA: 25, 35, 52 e 65 mil; MDWH C16, C40, C63 e C125 em 10 kA: 33, 45, 61 e 360 mil.
- [ ] Testes: C16 em 380 V com 3 kA dá pelo menos 35.000 e no máximo 40.000 A²s; monotonia em Ik e em In; D, 126 A, 401 V ou 10,1 kA dão null; 0,5 kA dá o de 1 kA.
- [ ] Testes: a tabela da regra 3 (6.550 A dá 10; 4.390 dá 4,5; 1.200 dá 3; 6.000 dá 6; 6.001 dá 10; 100.500 dá 101).
- [ ] Testes: regras 1, 2, 4, 5, 7, 8, 9 e 10. O projeto de referência da 0.7.0 (transformador de 150 kVA) mantém 6,99 kA na origem e 6,55 kA no QDG; o circuito de tomadas sai do resultado; com 10 kA no geral e no alimentador, o projeto atende.
- [ ] Propriedade: em projetos sorteados, as Ik de `origem`, `quadros` e das linhas analisadas são iguais às da 0.7.0; com `verificarCabo` e todos os circuitos marcados, os vereditos são os da 0.7.0, salvo onde a referência respondeu ao que estava pendente.
- [ ] Implementar, `npm test`, `npm run build`, commit "Curto-circuito: só os principais e os marcados; I²t de referência".

### Task 2: telas

**Arquivos:** `src/telas/quadros/{Curto,CurtoDaLinha,TabelaCircuitos,edicao}.ts*`, o detalhe do circuito, `estilos.css`, testes e `e2e/`.

- [ ] **Aba "Curto-circuito"**, nesta ordem: ligar; fonte; **"Corrente em cada ponto"**, uma linha por quadro na ordem da instalação, com o nome, a Ik em destaque e "Disjuntor de Y kA ou mais"; dentro de cada quadro, os disjuntores analisados: nome, corrente e curva, curto no ponto dele, kA em lista suspensa, situação. O aviso do quadro (regra 7) logo abaixo das linhas dele.
- [ ] **Lista de kA:** "Escolha…", a série da regra 3 com "(mínimo)" no valor sugerido, e o valor atual se estiver fora dela. Escolher grava `capacidade: { ka, tensao }` com a tensão entre fases do ponto. Se o kA vem de uma linha de catálogo, a lista mostra "Do catálogo: 6 kA".
- [ ] **"Analisar outro circuito":** lista suspensa com os circuitos ainda não analisados; escolher acrescenta a linha; a linha de circuito tem "Retirar da análise". No detalhe do circuito, na aba "Quadros", a marca "Analisar curto-circuito".
- [ ] **Recolhidos, fechados por padrão:** "Verificação completa do cabo" (a marca, a ajuda em uma frase e, ligada, disparo e cabo por linha, com a origem do I²t) e "Catálogos de disjuntores" (o editor de linhas que já existe). Abrem sozinhos se têm erro ou campo por terminar.
- [ ] **Tabela de circuitos, coluna "Disjuntor":** uma única lista. Primeiro "Automático, curva B", "Automático, curva C" e "Automático, curva D", o atual com o resultado entre parênteses, por exemplo "Automático (C16)"; depois os grupos (`optgroup`) "Curva B", "Curva C" e "Curva D" com as correntes, "B10", "C16". Acima de 125 A a curva não aparece: grupo "Acima de 125 A", "160 A", que mantém a curva guardada. Uma escolha muda corrente e curva em um só passo de desfazer. O mesmo controle no detalhe do circuito e no alimentador, no lugar dos dois campos.
- [ ] Teclado: Tab, Enter e Shift+Enter seguem como nas outras colunas. No celular, a aba de curto continua de consulta e legível em 390 px.
- [ ] Testes de tela e um e2e: ligar, informar a fonte, ver a corrente, escolher o kA até atender, marcar um circuito, escolher "B10" na tabela.
- [ ] `npm test`, `npm run build`, e2e completo, commit "Curto-circuito em uma tela só e disjuntor em lista na tabela".

### Task 3: folha, Word e versão 0.7.1

**Arquivos:** `src/modulos/quadros/{relatorio,relatorioCurto}.ts`, `src/modulos/quadros/unifilar/folhas.ts`, `package.json`, testes.

- [ ] **Word:** fonte; tabela "Corrente de curto-circuito em cada ponto" (ponto, Ik máxima, kA mínimo do disjuntor); tabela "Disjuntores analisados" (local, disjuntor, curto no ponto, kA, situação); colunas de disparo e cabo só com `verificarCabo`. Linhas de catálogo e conferências só se usadas. Memória só das verificações feitas.
- [ ] **Sem listas do que não foi verificado no curto:** saem da seção, das premissas, da conclusão e da folha as frases do curto que dizem o que não se verifica (seletividade, retaguarda, choques, motores, geradores, polo neutro, barramento e DPS, condutor de proteção). O escopo é dito pelo que foi feito: "Curto-circuito: capacidade de interrupção dos disjuntores analisados." mais "disparo e aquecimento do cabo" quando ligados. O aviso por quadro não aparece. Ficam as premissas do cálculo (tensões, KT, temperaturas, rede infinita, fontes secundárias) e a ressalva da linha entre transformador e quadro, que é um achado do projeto. O que o Word já dizia fora do curto não muda.
- [ ] **I²t de referência:** se usado, o Word diz a fonte e "confirme com o do disjuntor comprado".
- [ ] **Folha:** Ik no barramento e a capacidade só nos disjuntores analisados; circuito não analisado sai como no desenho sem curto.
- [ ] Testes que leem o Word e a folha gerados e provam a ausência das frases e do aviso da tela.
- [ ] Versão 0.7.1. `npm test`, `npm run build`, commit "Word e unifilar do curto simplificado; versão 0.7.1".
