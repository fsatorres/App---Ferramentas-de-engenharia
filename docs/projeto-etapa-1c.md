# Projeto da etapa 1, entrega 3: diagrama de blocos e unifilar

Situação: **parte 1 aprovada em 25/12/2026**, em construção ([plano](plano-etapa-1c.md)); partes 2 e 3 ainda não construídas. Itens com (P) são propostas minhas, não pedidos seus.

## Ordem de construção
| Parte | Entrega | Mexe no cálculo? |
|---|---|---|
| 1 | Unifilar, a partir dos quadros que já existem | Não |
| 2 | Diagrama de blocos, com transformador para carga específica e para geração solar, geradores, baterias e DPS | Sim, nos circuitos com transformador ou inversor |
| 3 | Transformador entre quadros | Sim, em tudo o que fica abaixo dele |

Cada parte é revisada e testada por você antes da seguinte. O unifilar ganha os blocos novos na parte 2.

## Suas respostas (25/12/2026)
- Unifilar primeiro.
- Símbolos da IEC 60617.
- Transformador entre quadros pode acontecer, mas o comum é para uma carga específica ou, na geração solar, para adequar a tensão da rede à dos inversores.

## Objetivo
Desenhar a instalação da fonte até as cargas, conferir se as tensões batem e gerar o unifilar sem redigitar o que já está nos quadros.

## O que você pediu
- Blocos: fonte, medidor, quadro, transformador, cargas (resistivas, capacitivas e indutivas), geração distribuída (painel e inversor), gerador, bateria e DPS.
- Parâmetros ao adicionar o bloco ou com duplo clique.
- Conferência de tensões, com aviso para colocar transformador.
- Ligação com o quadro de cargas.
- Unifilar feito a partir dos quadros e do diagrama de blocos.

## Como funciona
O projeto de quadros ganha duas abas: **Diagrama** e **Unifilar** (P). Não é um estudo separado, para que um quadro nunca tenha dados diferentes em dois lugares.

```
Projeto: Edificação fictícia        [Demanda] [Quadros] [Diagrama] [Unifilar] [Relatório]
┌ Adicionar ─────┐ ┌─────────────────────────────────────────────────────────────────┐
│ Fonte          │ │   ┌───────┐    ┌─────────┐    ┌──────────────┐                  │
│ Medidor        │ │   │ Fonte │────│ Medidor │────│ QDG          │                  │
│ Transformador  │ │   │ 380 V │    └─────────┘    │ 380/220 V    │                  │
│ Quadro         │ │   └───────┘                   │ 24 circuitos │                  │
│ Carga          │ │                               └─┬─────┬────┬─┘                  │
│ Painel solar   │ │                     ┌───────────┘     │    └──────────┐         │
│ Inversor       │ │                ┌────┴────┐      ┌─────┴────┐     ┌────┴─────┐   │
│ Gerador        │ │                │ QDS1    │      │ Inversor │     │ Motor    │   │
│ Transferência  │ │                │ 380/220 │      │ 380 V    │     │ 440 V  ! │   │
│ Bateria        │ │                └─────────┘      └─────┬────┘     └──────────┘   │
│ DPS            │ │                                 ┌─────┴────┐                    │
│                │ │                                 │ Painéis  │                    │
└────────────────┘ └─────────────────────────────────┴──────────┴────────────────────┘
 ! Motor: 440 V ligado a um quadro de 380 V.   [Inserir transformador 380/440 V]
```

- Arrastar move o bloco; puxar da borda de um bloco até outro cria a ligação. Duplo clique abre os parâmetros.
- Botão "Organizar" alinha tudo. Desfazer e refazer valem para o diagrama (P).
- No celular, o diagrama é só para consulta, como os quadros (P).

## Ligação com os quadros

| No diagrama | Nos quadros |
|---|---|
| Os quadros existentes já aparecem, com a ligação entre eles | É o mesmo quadro: nome, alimentador e demanda são os da aba Quadros |
| Bloco de quadro novo | Cria um quadro vazio |
| Ligar um quadro abaixo de outro | Muda de onde ele é alimentado, com confirmação |
| Bloco de carga ligado a um quadro | Cria um circuito, com a mesma carga |
| Circuitos comuns (iluminação, tomadas) | Aparecem resumidos no quadro, por exemplo "24 circuitos"; você escolhe quais mostrar como bloco (P) |

Apagar um bloco de quadro ou carga pede confirmação e diz o que sai junto.

## Parâmetros dos blocos

| Bloco | Parâmetros |
|---|---|
| Fonte | Concessionária, tensão, ligação, frequência; potência de curto opcional, guardada para o módulo de curto-circuito |
| Medidor | Número, tipo de medição, disjuntor geral |
| Transformador | Tipo (isolador ou autotransformador), potência, tensões, ligação, impedância, rendimento |
| Quadro | Os da aba Quadros |
| Carga | Tipo (resistiva, indutiva ou capacitiva), tensão, ligação, potência, FP, rendimento |
| Painel solar | Potência e quantidade de módulos, tensão e corrente do arranjo |
| Inversor | Potência, tensão, ligação, FP, rendimento, com ou sem bateria |
| Gerador | Potência, tensão, ligação, FP, reserva ou contínuo |
| Transferência (P) | Manual ou automática; fonte normal e fonte de reserva |
| Bateria | Tensão, capacidade, potência |
| DPS | Classe, tensão máxima de operação, corrente nominal, onde está instalado |

A **transferência** não estava na sua lista. Proponho incluí-la porque, sem ela, o gerador ficaria desenhado em paralelo com a rede.

## O que o app confere
1. **Tensão:** diferença maior que 1% entre blocos ligados gera aviso, com o botão para inserir o transformador já preenchido. Carga monofásica é comparada com a tensão de fase, e bifásica com a de linha.
2. **Ligação:** carga trifásica em ponto monofásico; painel ou bateria ligados sem inversor.
3. **Fonte:** bloco solto, duas fontes em paralelo sem transferência ou inversor, ligação em círculo.
4. **Potência:** demanda acima da potência do transformador ou do gerador.
5. **Geração:** relação entre a potência dos painéis e a do inversor, e corrente do inversor somada à da rede no barramento do quadro.

A conferência avisa; não impede de desenhar.

## Transformador
> Desde 25/12/2026, o transformador entre quadros e o de carga específica estão no [projeto da entrega 4](projeto-etapa-1d.md), que vale sobre o texto abaixo. O da geração solar continua aqui.

**Para uma carga específica (parte 2).** O circuito passa a ter dois trechos: do quadro ao transformador, na tensão do quadro, e do transformador à carga, na tensão do secundário. Cada trecho tem cabo, disjuntor e queda próprios. O quadro recebe a potência da carga mais as perdas do transformador.

**Para a geração solar (parte 2).** O mesmo, no outro sentido: do inversor ao transformador na tensão do inversor, e do transformador ao quadro na tensão da rede. Os dois trechos usam a corrente nominal do inversor.

**Entre quadros (parte 3).** Os quadros abaixo passam a usar a tensão do secundário na corrente, no disjuntor e na queda. Até essa parte ficar pronta, um quadro com tensão diferente da do quadro que o alimenta fica **pendente**, nunca "ATENDE".

**Isolador ou autotransformador** (pedido de 25/12/2026). Você escolhe o tipo em cada transformador:
- Nos dois tipos, a corrente de cada lado sai da potência e da tensão daquele lado. Cabos e disjuntores usam essa corrente.
- A potência pedida é a que passa pelo equipamento, a da placa. O app não usa a potência própria do autotransformador, que é menor, para não confundir as duas.
- O autotransformador não isola os dois lados: o neutro é comum. O app mostra isso no bloco e no relatório, e não trata a saída dele como uma instalação com transformador próprio ao verificar o limite de queda (P).
- Cada tipo tem o seu símbolo da IEC 60617 no diagrama e no unifilar.
- Ao inserir um transformador na geração solar, o app sugere o autotransformador, e você pode trocar (P). Se o inversor aceita essa ligação, quem confirma é o manual dele; o app lembra disso.

Para os três casos:
- A queda interna do transformador é mostrada à parte. Como contar a queda antes e depois dele será conferido na sua cópia da NBR 5410 antes de construir a parte 2.
- O lado de média tensão é só desenhado. O dimensionamento de cabos de MT continua fora.
- Projetos sem transformador não mudam em nada; a comparação automática com os resultados atuais faz parte da entrega.

## Geração e baterias
O alimentador continua dimensionado para a demanda cheia, **sem descontar a geração**, porque ela pode faltar. O circuito do inversor é dimensionado pela corrente nominal dele. Dimensionar arranjo, bateria e retorno financeiro fica para a etapa 3.

## Unifilar
Layout refeito a partir do unifilar que você enviou em 25/12/2026. Símbolos da IEC 60617, inclusive os traços de fase, neutro e terra. Esboço: `esboco-unifilar.svg`, na pasta `exemplos` do Drive.

Uma folha por quadro (P), com:
- **Entrada à esquerda:** de onde vem, cabo, disjuntor geral, DPS e barra de terra.
- **Quadro em tracejado**, com o resumo no canto: potência aparente total, FP, fator de demanda, potência demandada e corrente.
- **Barramento na vertical e circuitos empilhados à direita:** fases, disjuntor, número, cabo e destino.
- **Espaços de reserva** no fim da lista.
- **Tabela do quadro embaixo**, com as colunas da sua: potência, FP, corrente, seções, isolação, agrupamento, método, disjuntor, comprimento, queda e balanceamento de fases.
- **Carimbo** com obra, local, conteúdo, autor, data, revisões e número da folha.

O desenho e a tabela saem dos mesmos dados. **Não se edita o desenho:** muda-se o dado e ele se refaz. O que estiver pendente ou não atender sai marcado, também na impressão.

Dados novos, opcionais, que não mudam o cálculo:

| Onde | Dado |
|---|---|
| Quadro | Corrente do barramento, com aviso se for menor que o disjuntor geral (P) |
| Quadro | DPS: quantidade, tensão, classe e corrente nominal |
| Quadro | Espaços de reserva: o app sugere o mínimo da Tabela 59 da NBR 5410 e você pode mudar |
| Circuito e alimentador | Observação no desenho, por exemplo "comando por temporizador" ou o tipo do eletroduto |

- O medidor aparece na entrada do primeiro quadro, e você pode ocultá-lo (P).
- Na parte 2 entra a folha geral, com fonte, medição, transformador e geração.
- Quadro com muitos circuitos continua em outra folha, com a indicação da continuação (P).
- Saídas: folha A3 ou A1 para imprimir ou salvar em PDF pelo navegador (P), arquivo SVG e imagem no relatório Word. DXF para CAD fica para depois, se você precisar.
- Ficam de fora o layout físico do quadro, a vista frontal, a lista de materiais e os diagramas de comando.

## Formas de construir
1. **Desenho próprio em SVG, sem biblioteca nova (escolhida, P).** O mesmo código desenha a tela, o unifilar e a imagem do Word, e funciona sem internet. Dá mais trabalho em arrastar e ligar.
2. **Biblioteca pronta de diagramas.** Arrastar e ligar vem pronto, mas aumenta o app, cria dependência externa e não serve para o unifilar.

A ordem das partes não muda a escolha: o unifilar já nasce com o desenho próprio, e o diagrama de blocos usa a mesma base.

## Fora desta entrega
Curto-circuito, seletividade, escolha de DPS e de DR, cabos de média tensão, diagrama multifilar, planta baixa e DXF.

## Critérios de aceite
Parte 1:
- Um projeto de quadros já existente mostra o unifilar sem digitar nada, e os resultados continuam idênticos.
- Mudar a seção na aba Quadros muda o desenho e a tabela.
- Os dados novos entram no backup e na troca de arquivos, e estudos antigos abrem sem eles.
- Pendência e "não atende" aparecem marcados na tela, no SVG e no Word.
- Um projeto de 5 quadros e 86 circuitos abre sem travar, e nenhum texto fica por cima de outro.

Parte 2:
- O projeto de quadros abre no diagrama sem digitar nada, e os resultados continuam idênticos.
- Um motor de 440 V num quadro de 380 V gera o aviso, e inserir o transformador resolve.
- Diagrama entra no backup e na troca de arquivos entre aparelhos.
- Um projeto de 5 quadros e 86 circuitos abre e arrasta sem travar.
