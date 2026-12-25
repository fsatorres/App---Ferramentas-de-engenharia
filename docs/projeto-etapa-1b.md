# Projeto da etapa 1, entrega 2: quadros e demanda

Situação: **aprovado em 24/12/2026**. Itens marcados com (P) são propostas minhas.

## Objetivo
Montar o projeto elétrico de uma edificação em um só estudo: cargas, demanda, quadros e circuitos, com seção, disjuntor e queda acumulada calculados. Substitui a planilha de relação de carga e quadros.

**Pronto quando:** você cadastra um QDG com quadros abaixo dele, lança os circuitos e recebe a demanda, a tabela de cada quadro e o relatório Word, sem repetir nenhum dado.

## Caminhos considerados
| Caminho | Avaliação |
|---|---|
| **Módulo próprio, com o circuito como fonte única** (P) | A relação de carga e os totais saem dos circuitos, então não divergem. Usa os cálculos de queda e ampacidade já prontos |
| Relação de carga e quadros digitados separadamente, como na planilha | Mais familiar, mas exige conferir à mão se as duas partes batem |
| Ampliar o estudo de queda de tensão atual | Menos telas novas, mas mistura simulação rápida com projeto completo |

## Telas
```
Projeto > Cargas e demanda | Quadros | Verificações | Relatório

Quadros
  QDG            42 kVA   disjuntor 125 A   queda 0,8%   ATENDE
   └ QDS1        28 kVA   disjuntor  80 A   queda 1,5%   ATENDE
      └ QDS2     11 kVA   disjuntor  40 A   queda 2,1%   1 pendência

Circuito 1.34 (QDS1)
  Cargas        4.000 W, FP 0,92     Ib 19,76 A
  Eletroduto    E3 (15 circuitos)    Método 7, B1
  Seção         [ automática v ]     10 mm²   neutro -   terra 10 mm²
  Disjuntor     [ automático v ]     20 A     19,76 <= 20 <= 25,65   ATENDE
  Queda         trecho 0,7%          acumulada 2,2%
```
(Números da árvore ilustrativos.)

- **Notebook:** edição em tabela, com duplicar circuito e **colar linhas do Excel** (P), porque um projeto passa facilmente de 80 circuitos.
- **Celular:** consulta de quadros, circuitos e pendências, sem edição (P).
- **Seção e disjuntor:** automáticos ou fixados por você. Se o valor fixado não atender, o app mostra o motivo e a opção que atende.

## Cargas e demanda
Cada circuito tem uma ou mais cargas: descrição, quantidade, potência, FP e tipo. A relação de carga é a soma delas. Cargas ainda sem circuito ficam numa lista "a distribuir" e já contam na demanda (P).

| Tipo de carga | Fator inicial (NDU 001, versão 7.0) |
|---|---|
| Iluminação e tomadas de uso geral | Tabela 5, pela atividade e pela carga |
| Aquecimento de água | Tabela 6, pelo número de aparelhos |
| Secadora, lava-louça, micro-ondas e hidromassagem | Tabela 7 |
| Fogão e forno elétrico | Tabela 8 |
| Ar-condicionado de janela ou split | Tabela 10 (residencial) ou 11 |
| Central de ar-condicionado | 100% (seção 9, nota I) |
| Motores | Tabelas 12 e 13: kVA por motor x cos φ |
| Solda e raios X | Tabela 14 |
| Equipamento específico e outros | 100%, porque a NDU não traz fator (P) |

- **Todo fator é editável.** O app guarda o valor da tabela, o seu e o motivo, e o relatório mostra os três. "Voltar ao da tabela" desfaz.
- O fator alterado em Cargas e demanda vale só para a demanda total da instalação. Cada quadro tem os seus, por parcela, na aba Quadros. O de uma carga específica é dela e vale onde ela é contada.
- Se a quantidade mudar depois, o seu fator permanece e o app avisa que o da tabela mudou.
- Demanda total: D (kVA) = soma das demandas (kW) / 0,92.
- **Aparelho reserva** é marcado e não entra na demanda (nota VI).
- Motor fora das tabelas: o app pede a demanda; a NDU manda consultar a concessionária.

## Corrente de projeto
- **Circuito terminal:** potência cheia, sem fator de demanda. A planilha aplica 0,82 também aqui; o app não.
- **Alimentador de quadro:** as mesmas regras de demanda, aplicadas às cargas ligadas abaixo dele (P). Os fatores partem da tabela para as cargas daquele quadro. Podem ser alterados por parcela, ou por um fator único que substitui todos, sempre com motivo; não passam para os quadros acima nem abaixo. O alimentador de cima continua nunca menor que o de baixo.
- **Fases desiguais:** o alimentador usa a fase mais carregada, e não a média (P).
- O alimentador nunca fica abaixo da corrente do maior circuito que ele alimenta.
- **Reserva para crescimento:** percentual opcional por quadro, inicialmente 0%.

## Dimensionamento do circuito
A seção é a menor que atende a todos os critérios, e o app informa qual mandou:

1. **Seção mínima** (Tabela 47): 1,5 mm² em iluminação e 2,5 mm² em força e tomadas, em cobre; 16 mm² em alumínio.
2. **Ampacidade:** Ib <= Iz, com o cálculo da entrega 1.
3. **Disjuntor:** Ib <= In <= Iz. O app escolhe o menor In comercial que atende a Ib e aumenta a seção se faltar Iz. Com I2 de até 1,45 In, a condição I2 <= 1,45 Iz também fica atendida (5.3.4.1), desde que a sobrecarga não passe de 100 h em 12 meses nem de 500 h na vida do cabo.
4. **Queda de tensão:** até 4% no circuito terminal e, no total, 5% ou 7%, conforme a origem (6.2.7).

- **Neutro:** igual à fase. A redução da Tabela 48 só aparece em circuito trifásico acima de 25 mm², se você confirmar as três condições de 6.2.6.2.6.
- **Terra** (Tabela 58): S até 16 mm²; 16 mm² para 25 e 35 mm²; metade da fase acima disso. A norma aceita a seção padronizada mais próxima; o app usa a igual ou maior (P).
- **Disjuntores:** lista comercial inicial editável, com polos, curva e tipo. A curva é registrada, não verificada.

### Eletrodutos e agrupamento
Cada circuito recebe o nome do eletroduto (E1, E2...). O app conta quantos circuitos há em cada um e aplica o fator, em vez de você digitar o número. Informar só o número continua possível.

**Circuitos pouco carregados:** o item 6.2.5.5.2 permite não contar, para os demais, os circuitos com corrente de até 30% da própria capacidade corrigida. Fica como opção **desligada** (P), porque deixa de valer se a carga desses circuitos crescer.

O app avisa quando há no mesmo eletroduto seções fora de três tamanhos consecutivos ou isolações de temperaturas diferentes, casos em que o fator da tabela não se aplica diretamente.

## Queda acumulada e fases
- A queda soma os trechos em percentual, da origem ao circuito: QDG, QDS e carga. Alimentadores usam a corrente de demanda; terminais, a corrente cheia.
- A origem define o limite: 5% a partir do ponto de entrega em baixa tensão; 7% a partir de transformador ou gerador próprio. Aceita uma queda inicial, se houver trecho anterior.
- **Balanceamento:** o app soma a corrente em cada fase e mostra o desequilíbrio. O botão "Sugerir fases" distribui os circuitos, e você aceita ou não. Nenhuma fase muda sozinha.

## Relatório Word
Capa e estrutura já aprovadas. O miolo passa a ter: relação de carga, demanda por grupo com fatores e motivos, árvore de quadros, tabela por quadro em página deitada, balanceamento, quedas acumuladas e pendências. A memória passo a passo traz os alimentadores e um circuito de cada tipo; a completa é opcional (P), porque 80 circuitos dariam centenas de páginas.

## O que não muda
- Estudos de queda existentes abrem como antes. O projeto de quadros é um novo tipo de estudo, com o mesmo salvamento, revisões, troca por arquivo e backup.
- Uma versão antiga do app não abre o novo tipo e pede atualização.

## Fora desta entrega
Avisado na tela e no relatório: curto-circuito, capacidade de interrupção, seletividade, partida de motores, proteção contra choques e escolha de DR, dimensionamento do eletroduto, harmônicas e categoria de atendimento da concessionária. Curto-circuito básico e transformadores continuam na etapa 1, em entrega própria.

## Casos de conferência
| Caso | Conta | Resultado |
|---|---|---|
| 4.000 W, FP 0,92, 220 V, PVC, B1, 15 circuitos | 19,76 <= 20 <= 57 x 0,45 | 10 mm², 20 A |
| Iluminação 1.000 W, FP 0,92, 127 V, PVC, B1, 4 circuitos | 8,56 <= 10 <= 17,5 x 0,65 | 1,5 mm², 10 A |
| Alimentador trifásico equilibrado, 25 kW, FP 0,92, 220 V, HEPR, B1, 3 carregados | 71,31 <= 80 <= 88 | 16 mm², 80 A |
| 15 circuitos de 2,5 mm² no eletroduto, 11 deles com até 3,24 A, opção dos 30% ligada | 24 x 0,65 nos outros 4 | 15,60 A |
| Escola: 23,431 kW de iluminação e tomadas | 12 x 0,86 + 11,431 x 0,50 | 16,04 kW |
| 2 motores trifásicos de 10 cv | 2 x 8,61 x 0,90 | 15,50 kW |
| Escola acima + 14 splits (20 kW) + 2 chuveiros (14,4 kW) | (16,04 + 18,00 + 10,80) / 0,92 | 48,73 kVA |

## Fontes
- NBR 5410:2004, Tabelas 33 e 36 a 48 e itens 6.2.5 a 6.2.7: conferidos na cópia recebida.
- Disjuntor (5.3.4.1) e terra (6.4.3.1.3, Tabela 58): conferidos nas páginas recebidas em 24/12/2026.
- Demanda: NDU 001, versão 7.0, novembro/2024, seção 9 e Tabelas 5 a 14.

## Decisões depois da aprovação
- **Atividade inicial:** escritório (86% até 20 kW e 70% no que exceder), à vista e editável em cada projeto.
- **Diagrama de blocos e unifilar:** entram na entrega 3, com projeto próprio, porque usam os quadros desta entrega. Aqui, quadros e circuitos já nascem com identificação fixa para o diagrama se ligar a eles.
- **Motores em W ou VA:** a potência é a do eixo; motor sem o cv pede o rendimento (1 se a potência já é a elétrica absorvida); sem ele o circuito fica pendente.
- **Meta de queda do alimentador** (sua escolha, 0.3.1): só avisa. A seção automática sai da capacidade e da proteção. O aviso traz a queda, a meta e a seção que a cumpriria.
  - A queda só aumenta o alimentador quando, sem isso, a acumulada chegaria ao total de 5% ou 7%.
  - O circuito terminal continua com 4%, ou com o que sobrar do total. Se ele crescer ou deixar de atender por causa dos alimentadores, o aviso diz qual aumentar.
  - Falta o comprimento de um alimentador: os de cima não esperam por ele; só a comparação com a meta fica para depois.
- **Fatores alterados são individuais** (sua escolha, 0.3.1): os da instalação valem só para o total; cada quadro tem os seus, com motivo. Reduzindo a corrente do alimentador, o aviso traz a corrente com e sem eles.
  - Estudo da 0.3.0 com fator alterado na instalação: os alimentadores voltam aos fatores da tabela, e o app avisa até você dispensar. As revisões emitidas não mudam.
- **Duas fases com neutro:** a queda é verificada também entre fase e neutro, com metade da carga em cada fase; a corrente é a da carga entre fases. Nos trifásicos, a carga é suposta equilibrada.
- **Situação:** uma só regra na tela e no relatório. Queda acumulada acima do total é NÃO ATENDE.
- **Duas janelas no mesmo estudo:** a segunda gravação não apaga a primeira; o app pergunta qual versão fica, ou guarda uma cópia.
- **Trecho sem seção no eletroduto:** enquanto falta a seção de um, por dado ausente ou porque nenhuma serviu, os outros do mesmo eletroduto, em qualquer quadro, esperam, e também o que depende deles.
