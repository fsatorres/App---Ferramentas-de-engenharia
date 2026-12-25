# Projeto da etapa 1, entrega 1: ampacidade, cabos carregados e botão do Word

Situação: **aprovado em 24/12/2026**. Itens marcados com (P) são propostas minhas.

## Objetivo
O cálculo atual só verifica a queda de tensão, então a seção que ele indica pode ser insuficiente para a corrente. Esta entrega faz o app verificar os dois critérios e mostrar qual deles definiu a seção.

**Pronto quando:** você escolhe a linha da Tabela 33, lê a descrição, informa os circuitos no eletroduto e recebe a seção mínima com a memória de cálculo no Word, sem importar cabos antes.

**Fica para a entrega 2:** quadros, demanda, disjuntores, neutro, terra, trechos em série e balanceamento de fases.

## Caminhos considerados
| Caminho | Avaliação |
|---|---|
| **Ampacidade dentro do cálculo atual** (P) | Mesmos dados, um só resultado e um só relatório. A entrega 2 reaproveita o cálculo |
| Módulo separado de ampacidade | Obrigaria a digitar tudo duas vezes e a comparar as seções à mão |
| Só no módulo de quadros | Deixaria a simulação rápida do celular sem ampacidade |

## O que muda na tela
```
Instalação
  Tipo de cabo         [ Condutor isolado        v ]
  Método (Tabela 33)   [ 7 - Eletroduto embutido em alvenaria v ]
     Descrição do método ............ Referência: B1
  Condutores carregados [ 2 v ]
  Agrupamento          [ Mesmo eletroduto ou feixe v ]
  Circuitos agrupados  [ 15 ]   (conte este circuito)
  Temperatura ambiente [ 30 ] °C

Resultado
  Corrente de projeto   19,76 A
  Capacidade corrigida  10,80 A    NÃO ATENDE
  Queda de tensão       ...        ATENDE
  Seção mínima          10 mm²     definida pela ampacidade
```
- Os campos do solo (temperatura, resistividade e distância entre dutos ou cabos) só aparecem no método D.
- No celular, a parte "Instalação" fica recolhida, com um resumo visível.
- Num cabo de 90 °C, a classe aparece em 90 °C e pode ser baixada para 70 °C, quando houver circuitos de 70 °C no mesmo grupo. Um cabo de 70 °C não passa a 90 °C.
- **Estudos antigos** abrem sem mudança. Sem método escolhido, vale só a queda de tensão, com o aviso atual.

## Cálculo
Iz = Itabela × f temperatura × f agrupamento × f solo × f 4 condutores × condutores por fase. Atende quando a corrente de projeto não passa de Iz.

- **Tabela de capacidade:** 70 °C para PVC e LSHF/A; 90 °C para EPR, HEPR e XLPE. Isolação não reconhecida: o app pede a classe.
- **Tipo de cabo:** isolado, unipolar ou multipolar. O app sugere pelo cabo; você pode trocar. Combinações que a tabela não prevê são recusadas, com o motivo.
- **Condutores carregados:** 2 em CC, monofásico e duas fases sem neutro; 3 em duas fases com neutro e em trifásico (Tabela 46). Pode ser alterado. Com 4, usa a coluna de 3 com fator 0,86.
- **Circuitos agrupados:** todos os do mesmo eletroduto, incluindo este. Cada conjunto em paralelo conta como um circuito: a sugestão acompanha os condutores por fase até você digitar um número. Um número menor fica, mas só vale depois de "Conferi", que o arquivo guarda; o aviso sai ao lado da situação da ampacidade no Word.
- **Mais de um circuito:** a tela e o relatório dizem que se supõe a mesma temperatura máxima no grupo e seções numa faixa de três tamanhos padronizados consecutivos (6.2.5.5.1 e 6.2.5.5.5).
- **V e De** (métodos 21, 22, 24, 26 e 41): definidos conforme o método e o tipo de cabo. Nos métodos 21 e 26, De é o do cabo multipolar, ou 2,2 vezes (trifólio) ou 3 vezes (mesmo plano) o do cabo ou condutor; nos demais, o do conduto.
- **Método D:** o app pergunta se os circuitos estão no mesmo eletroduto (Tabela 42), em eletrodutos separados (Tabela 45) ou diretamente enterrados (Tabela 44), porque os fatores são diferentes.
- **Valores entre linhas da tabela:** usa sempre o lado mais seguro, sem interpolar (P). Fora da faixa da tabela, recusa.
- **Seção mínima:** a menor da família do cabo que atende aos dois critérios. Com elevação de tensão, o critério é dito "limite de queda ou elevação".
- **Temperatura do condutor na queda:** continua como está, informada por você.

Limites desta entrega, avisados na tela e no relatório: não verifica proteção, curto-circuito nem seção mínima por tipo de circuito; não calcula grupos de seções muito diferentes nem harmônicas; agrupamento em mais de uma camada fica fora (P).

## Tabelas
| Dado | NBR 5410:2004 | Conferência com o guia Prysmian BT Rev. 9 |
|---|---|---|
| Métodos e referência | Tabela 33 | A fazer, linha a linha, com a p. 7 |
| Capacidade de condução | Tabelas 36 a 39 | As 162 linhas de valores comparadas são iguais (p. 9 a 13) |
| Temperatura | Tabela 40 | A fazer (p. 14) |
| Resistividade do solo | Tabela 41 | A fazer (p. 15) |
| Agrupamento | Tabelas 42, 44 e 45 | Iguais até onde a norma vai (p. 15 a 18) |

- A fonte é a sua cópia da NBR 5410:2004. O relatório cita a tabela da norma.
- **Linhas enterradas:** nas Tabelas 44 e 45, a norma vai só até 6 circuitos. De 7 a 20, uso os valores do guia, que cita a IEC 60364-5-52:2009, com aviso na tela e no relatório (P).
- Cada tabela é transcrita e conferida com a imagem da página; onde a Corfio (p. 25 e 26) traz o mesmo dado, os dois são comparados.
- **Divergência resolvida:** camada única no teto, 7 circuitos: a norma traz 0,63. O 0,64 da Corfio está diferente da norma.
- **Descrição dos métodos:** será a da norma, como você pediu. O texto vem da sua cópia da Tabela 33, importado por arquivo e incluído no backup (P). Até lá aparece a descrição curta do guia. Assim o texto da ABNT não fica no código.

## Cabos já carregados
- R, X e temperatura de referência vêm do cabo escolhido, sem digitação. Informar à mão continua possível, só para cabos fora do catálogo.
- Vale em qualquer navegador, porque os cabos vêm com o app.
- O app abre com os cabos da Corfio e da Prysmian (P). **Um estudo novo começa com Corfio Corfitox Flexível 750 V** (até a 0.4.1, com o BWF Flexível 750 V).
- Entram uma única vez, também em quem já usa o app. Não alteram nem duplicam cabos que você importou ou editou.
- Se você excluir um cabo, ele não volta sozinho. Em "Cabos" haverá "Restaurar cabos de fábrica".

## Atualização do app
- Ao atualizar numa janela, as outras também passam para a versão nova, com o que se digitou já guardado. Um formulário de cabo começado e não salvo em outra janela se perde.
- Um estudo gravado por uma versão mais nova, com dados que esta não conhece, não é aberto nem regravado.

## Botão "Gerar Word"
- No notebook, o relatório aparece em qualquer largura de janela.
- No celular, continua sem Word, como aprovado na etapa 0, mas com um aviso no lugar: "O Word é gerado no notebook".

## Relatório
Entram os dados da instalação, a descrição do método, um passo para cada fator, a comparação entre corrente e capacidade e o critério que definiu a seção. O aviso final passa a ser "Verifique a proteção" quando houver ampacidade.

## Direitos autorais
Muda a decisão da etapa 0: cabos e tabelas numéricas passam a vir no app e no repositório privado. **Antes de publicar em endereço acessível ou abrir a terceiros, isso precisa ser revisto.**

## Casos de conferência
| Caso | Conta | Iz |
|---|---|---|
| 2,5 mm² PVC, B1, 2 carregados, 15 circuitos | 24 × 0,45 | 10,80 A |
| 16 mm² PVC, B1, 3 carregados, 35 °C, 3 circuitos | 68 × 0,94 × 0,70 | 44,74 A |
| 35 mm² HEPR, D, 3 carregados, 3 dutos encostados, unipolar | 122 × 0,70 | 85,40 A |
| 70 mm² HEPR, B1, 4 carregados | 222 × 0,86 | 190,92 A |

Seção mínima por ampacidade no circuito 1.34 da sua planilha (4.000 W, FP 0,92, 220 V, 15 circuitos): 6 mm² dá 18,45 A e não atende; **10 mm² dá 25,65 A e atende**.

## Preciso de você
Nada pendente para construir. Recebidos: Tabelas 33 e 36 a 48 da NBR 5410:2004 e a NDU 001 da Energisa, versão 7.0, novembro/2024 (entrega 2).

A cópia da NBR traz a marca de uso exclusivo do SENAI. O texto dela não vai para o GitHub nem para o app publicado.
