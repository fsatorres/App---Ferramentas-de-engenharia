# Projeto da etapa 1, entrega 3: diagrama de blocos e unifilar

Situação: **aguardando aprovação** (25/12/2026). Nada foi construído. Itens com (P) são propostas minhas, não pedidos seus.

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
| Transformador | Potência, tensões, ligação, impedância, rendimento |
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

## Transformador entre quadros: muda o cálculo
Hoje, o projeto inteiro tem uma só tensão. Com um transformador no meio, os quadros abaixo dele passam a usar a tensão do secundário na corrente, no disjuntor e na queda.

- A queda acumulada recomeça no secundário do transformador, e o limite total passa a ser o de instalação com transformador próprio (P). A queda interna do transformador é mostrada à parte.
- O lado de média tensão é só desenhado. O dimensionamento de cabos de MT continua fora.
- Projetos sem transformador não mudam em nada; a comparação automática com os resultados atuais faz parte da entrega.

É a parte de maior risco, por isso seria construída e revisada primeiro.

## Geração e baterias
O alimentador continua dimensionado para a demanda cheia, **sem descontar a geração**, porque ela pode faltar. O circuito do inversor é dimensionado pela corrente nominal dele. Dimensionar arranjo, bateria e retorno financeiro fica para a etapa 3.

## Unifilar
Gerado automaticamente, com uma folha de entrada (fonte, medição, transformador, geração) e uma por quadro (P):

```
 Fonte 380/220 V
   │
  [Medidor]
   │
   ✕ 3P 160 A C
   │  3×70 + N 35 + T 35 mm² · 30 m
 ══╪══════════ QDG ═══════════════════════════
   │        │          │           │
   ✕ 10 A   ✕ 16 A     ✕ 32 A 3P   ✕ 63 A 3P
   │ 1,5    │ 2,5      │ 6         │ 16
   1 Ilum.  2 Tomadas  3 Motor     QDS1
   A        B          ABC         ABC
```

- Cada circuito mostra número, nome, fases, disjuntor, seção, eletroduto e potência.
- **Não se edita o desenho:** muda-se o dado e ele se refaz. Assim o unifilar nunca discorda do cálculo.
- O que estiver pendente ou não atender sai marcado, também na impressão.
- Saídas: página do relatório Word, em imagem, e arquivo SVG para abrir em programas de desenho (P). DXF para CAD fica para depois, se você precisar.

## Formas de construir
1. **Desenho próprio em SVG, sem biblioteca nova (escolhida, P).** O mesmo código desenha a tela, o unifilar e a imagem do Word, e funciona sem internet. Dá mais trabalho em arrastar e ligar.
2. **Biblioteca pronta de diagramas.** Arrastar e ligar vem pronto, mas aumenta o app, cria dependência externa e não serve para o unifilar.
3. **Unifilar primeiro, blocos depois.** Entrega valor mais cedo e sem mexer no cálculo, mas deixa transformador e geração para uma segunda parte. Boa opção se o unifilar for o mais urgente para você.

## Fora desta entrega
Curto-circuito, seletividade, escolha de DPS e de DR, cabos de média tensão, diagrama multifilar, planta baixa e DXF.

## Critérios de aceite
- O projeto de quadros abre no diagrama sem digitar nada, e os resultados continuam idênticos.
- Um motor de 440 V num quadro de 380 V gera o aviso, e inserir o transformador resolve.
- Mudar a seção na aba Quadros muda o unifilar.
- Diagrama e unifilar entram no backup e na troca de arquivos entre aparelhos.
- Um projeto de 5 quadros e 86 circuitos abre e arrasta sem travar.

## Preciso de você
1. **O que vem primeiro:** blocos com transformador e geração, ou o unifilar?
2. **Símbolos do unifilar:** os da NBR 5444, cancelada mas ainda comum em projetos, ou os da IEC 60617? Se tiver um unifilar seu como modelo, ele resolve essa dúvida.
3. **Transformador entre quadros:** é comum nos seus projetos? Se não for, ele pode ser só desenhado nesta entrega, e o risco cai bastante.
