# Projeto da etapa 1, entrega 4: transformador entre quadros

Situação: **aprovado em 25/12/2026**. Itens com (P) eram propostas e foram aprovados com o projeto.

## Objetivo
Ter tensões diferentes no mesmo projeto. Exemplo: um QDG em 380/220 V que alimenta, por um transformador, um quadro em 220/127 V. Tudo o que fica abaixo do transformador passa a ser calculado na tensão nova.

Entregue em duas partes, testadas uma de cada vez:

| Parte | Entrega |
|---|---|
| A | Transformador entre dois quadros |
| B | Transformador para uma carga específica, dentro de um circuito (P) |

A parte B estava com o diagrama de blocos, que agora fica por último. Proponho trazê-la para cá porque é o seu caso mais comum e usa o mesmo cálculo. O transformador da geração solar continua com o diagrama de blocos.

## Como fica na tela
No quadro a jusante, em "Alimentador", uma opção: **"Transformador antes deste quadro"**. Ao marcar, o alimentador passa a ter dois trechos:

```
QDG 380/220 V                                              QD2 220/127 V
  |                                                          |
  +--[disj. 80 A]---- trecho 1 ----( TR1 )---- trecho 2 ----[geral 160 A]--
                      3x25 mm²    75 kVA       3x70 mm²
                      30 m        380/220 V    5 m
```

| Dado do transformador | Observação |
|---|---|
| Nome | TR1, TR2... |
| Tipo | Isolador ou autotransformador |
| Potência, kVA | A da placa |
| Tensão do secundário | 220/127, 380/220, 440/254 V ou outra. A do primário vem do quadro a montante |
| Ligação | Isolador: triângulo-estrela (padrão, P) ou estrela-estrela. Autotransformador: estrela |
| Impedância, % | Da placa |
| Perdas em vazio e perdas totais, W | Da placa ou do catálogo |

Sem impedância ou perdas, o quadro fica **pendente**. O app não supõe valores, porque eles mudam a queda.

Cada trecho tem cabo, método de instalação, comprimento e agrupamento próprios. A lista de quadros mostra a tensão de cada um. Um quadro abaixo do transformador herda a tensão nova, e pode haver outro transformador mais adiante.

## Cálculo
1. **Secundário (trecho 2):** corrente da fase mais carregada, na tensão do secundário, como já é hoje em qualquer quadro.
2. **Potência:** a demanda, com a reserva para crescimento, é comparada com a placa. A fase mais carregada também é comparada com a corrente nominal do secundário. Passando de uma delas, **não atende**.
3. **Primário (trecho 1):** potência do secundário mais as perdas, na tensão do primário. As perdas também entram na demanda dos quadros acima.
4. **Desequilíbrio no triângulo-estrela:** a corrente do primário é calculada circuito a circuito:

| Circuito no secundário | Corrente no primário (a = tensão do primário ÷ do secundário) |
|---|---|
| Trifásico | I ÷ a, nas três linhas |
| Fase e neutro | I ÷ (√3 a), em duas linhas |
| Fase e fase | 2 I ÷ (√3 a) numa linha e metade disso nas outras duas |

   As parcelas são somadas em cada linha. O resultado nunca fica abaixo do real, e pode ficar até cerca de 15% acima quando só há cargas monofásicas bem distribuídas. Conferi a regra com 200 mil combinações sorteadas de cargas, calculadas com ângulos. Na ligação estrela-estrela e no autotransformador, a corrente passa fase a fase, dividida por a.
5. **Proteção:** o disjuntor do quadro a montante protege o trecho 1. O disjuntor geral do quadro a jusante protege o trecho 2, seguindo Ib ≤ In ≤ Iz. Por isso, **nesse quadro o disjuntor geral não pode ser retirado** (P).
6. **Neutro e terra:** no triângulo-estrela, o trecho 1 tem três fases e terra, sem neutro. O trecho 2 tem neutro e terra. O condutor de terra de cada trecho sai da seção de fase dele.

## Queda de tensão
A queda é somada em %, cada trecho sobre a sua tensão nominal:

inicial + alimentadores acima + trecho 1 + **queda interna do transformador** + trecho 2 + circuitos

Queda interna = carregamento × (R% × cos φ + X% × sen φ), com R% tirado das perdas e X% da impedância. Essa conta vale para carga equilibrada. Com cargas entre fase e neutro ou entre duas fases, o app soma o efeito de cada circuito, com os ângulos, e usa a tensão mais prejudicada. Um circuito único entre duas fases pode dar até cerca de 1,5 ponto a mais que a conta equilibrada.

**O que a NBR 5410 diz.** O item 6.2.7.1 conta os 7% a partir do transformador de média para baixa tensão ou do gerador, e os 5% a partir do ponto de entrega. Ele não trata de transformador de baixa para baixa tensão no meio da instalação.

**Decisão do usuário (25/12/2026): escolher por projeto.**
- **Padrão, somar tudo:** o transformador não reinicia a contagem nem aumenta o limite, seja isolador ou autotransformador.
- **Opção, recomeçar no secundário:** a contagem volta a zero na saída de cada transformador, supondo que o tap compense a queda até ali, inclusive a interna. O app pede o motivo, que sai no relatório. A queda até o primário continua sujeita ao limite total, e o limite não aumenta.

Na parte B, o limite de 4% do circuito terminal inclui os dois trechos e a queda interna (P).

## Exemplo
QDG em 380/220 V. QD2 em 220/127 V com demanda equilibrada de 50 kVA e FP 0,92. Transformador de 75 kVA, Z = 4%, 400 W em vazio e 1.800 W no total. Cabo Corfitox em trifólio, método B1, 30 °C, 1 circuito. Dados fictícios.

| | Trecho 1, 380 V | Transformador | Trecho 2, 220 V |
|---|---|---|---|
| Potência | 51,41 kVA | 67% de carga | 50 kVA |
| Corrente | 78,11 A | – | 131,22 A |
| Disjuntor | 80 A | – | 160 A |
| Cabo | 25 mm² (89 A) | – | 70 mm² (171 A) |
| Comprimento | 30 m | – | 5 m |
| Queda | 0,95% | 2,07% | 0,17% |

Até o QD2, a queda soma **3,20%**. Com limite total de 5%, sobra 1,80% para os circuitos dele; com 7%, sobram 3,80%. Se a contagem recomeçasse no secundário, os circuitos teriam os 4% inteiros.

## Unifilar e relatório
- O transformador aparece na folha do quadro a jusante, entre os dois trechos, com potência, tensões, ligação e impedância. Isolador e autotransformador têm símbolos diferentes da IEC 60617.
- Na folha do quadro a montante, a saída indica "via TR1, 75 kVA, 380/220 V".
- O Word ganha uma tabela de transformadores e a memória de cálculo: potência, correntes, perdas e queda interna.

## Avisos do app
- Corrente de energização: pode exigir curva D ou ajuste no disjuntor do primário. O app avisa, mas não verifica.
- Isolador: o neutro do secundário precisa de aterramento definido em projeto. O app lembra, mas não verifica.
- Autotransformador: não isola os dois lados, e o neutro é comum.
- Curto-circuito continua não verificado. A impedância informada aqui já servirá para a próxima entrega, o curto-circuito básico.

## Fora desta entrega
Média tensão, transformador monofásico entre quadros, transformadores em paralelo, tap, harmônicas e fator K, partida de motores e geração solar. Na parte B, o transformador da carga pode ser monofásico ou trifásico (P).

## Dados
Projetos sem transformador não mudam em nada. Projetos com transformador pedem a versão nova do app para abrir.

## Critérios de aceite
- Projetos sem transformador dão resultados idênticos aos da 0.4.2, conferidos com projetos sorteados.
- O exemplo acima dá os mesmos valores no app.
- Um transformador de mesma tensão, sem perdas e com impedância zero, em estrela-estrela, com trecho 2 de queda desprezível, dá o mesmo resultado que não ter transformador.
- A corrente do primário nunca fica abaixo da calculada com ângulos.
- Transformador sobrecarregado, sem dados de placa ou com tensão incoerente nunca aparece como "ATENDE".
- Unifilar, Word, backup e troca de arquivos levam o transformador.
