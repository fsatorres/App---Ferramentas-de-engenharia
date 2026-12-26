# Projeto da etapa 1, entrega 5: curto-circuito básico

Situação: **aprovado em 26/12/2026**. Itens com (P) eram propostas e foram aprovados com o projeto. Decisão do usuário: sem o I²t do catálogo ou a marca de "conferido no catálogo", o circuito fica **pendente**, nunca "ATENDE".

> **Simplificado na 0.7.1, a pedido do usuário (26/12/2026):** só os disjuntores principais e as cargas marcadas são analisados, e o "ATENDE" não depende mais do I²t. Vale o que diz o [plano da etapa 1g](plano-etapa-1g.md).

## Objetivo
Calcular a corrente de curto-circuito em cada quadro e no fim de cada circuito, e responder a três perguntas:

| Pergunta | Regra | Corrente usada |
|---|---|---|
| O disjuntor consegue interromper o curto? | Capacidade de interrupção ≥ Ik máxima no quadro (NBR 5410, 5.3.5.5.1) | A maior, no ponto do disjuntor |
| O disjuntor desarma rápido com o menor curto? | Ik mínima ≥ corrente que garante o disparo instantâneo (6.3.4.3.2) | A menor, no fim da linha |
| O cabo aguenta até o disjuntor abrir? | I²t que o disjuntor deixa passar ≤ k²S² (5.3.5.5.2, Tabela 30) | A máxima no início da linha |

Seletividade, curvas tempo x corrente e estudo por barra continuam na etapa 4.

## Como fica na tela
O cálculo vem **desligado** (P). Projetos existentes não mudam até você ligá-lo em "Curto-circuito", uma aba nova do projeto.

**1. Fonte, na origem da instalação**, de um destes modos:
- **Transformador:** kVA, impedância e perdas da placa, com o cabo até o ponto de origem. A potência de curto da média tensão é opcional; sem ela, a rede é considerada infinita.
- **Corrente conhecida:** Ik máxima e Ik mínima em kA, informadas pela concessionária ou medidas. Sem a mínima, a verificação do disparo fica pendente.

O app não supõe valores. A NDU 001 pede disjuntor de entrada com pelo menos 5 kA, mas não informa a corrente de curto no ponto de entrega.

**2. Disjuntores do projeto:** uma tabela curta, por faixa de corrente e curva, com a capacidade de interrupção (kA) e o I²t do catálogo (A²s). Você preenche uma vez e ela vale para todos; dá para mudar em um disjuntor específico.

O app já traz, para acrescentar com um clique, linhas dos catálogos da Schneider enviados em 26/12/2026:
- **Easy9:** capacidade de interrupção; o catálogo não traz o I²t.
- **ComPacT NSXm e NSX, de 16 a 630 A:** capacidade de interrupção, disparo magnético e I²t, lido das curvas e arredondado para cima.

Se mais de uma linha serve a um disjuntor, vale a primeira da sua lista, e você pode trocar em cada um.

**3. Resultado:** uma linha por quadro e por circuito, com Ik máxima, Ik mínima e as três verificações.

## Cálculo
1. **Impedâncias somadas em R e X** da fonte até o ponto: transformador, cabos e transformadores internos, com os dados já lançados.
2. **Ik máxima:** cabos a 20 °C, tensão x 1,05 e a impedância de cada transformador multiplicada pelo fator KT da IEC 60909, um pouco menor que 1 (0,978 no exemplo). O KT só entra na máxima, que sobe cerca de 2%. É a maior entre a trifásica, a fase-neutro e a de duas fases ao neutro. A fase-neutro pode passar da trifásica depois de um transformador triângulo-estrela, e a de duas fases ao neutro, em qualquer quadro com neutro. Esta última entrou em 26/12/2026, na revisão do cálculo.
3. **Ik mínima:** no fim da linha, tensão x 0,95. O cabo da linha verificada fica na temperatura final de curto (160 °C para PVC e LSHF/A, 250 °C para EPR/XLPE/HEPR); os anteriores, na de serviço. Usa a falta fase-neutro se a linha tem neutro e a fase-fase se não tem.
4. **Fonte informada só em kA:** sem o ângulo, o app usa o caso mais desfavorável em cada verificação.
5. **Transformadores internos:** a corrente de falta passa de um lado para o outro conforme a ligação. No autotransformador e na estrela-estrela, o caminho do neutro segue até a fonte.

Os fatores 1,05 e 0,95 são os da IEC 60909 para baixa tensão com tolerância de 6%. Eles e o KT foram conferidos em fontes secundárias, não na norma.

## Verificações
**Interrupção.** Capacidade menor que a Ik máxima **não atende**. A norma admite exceção com outro disjuntor a montante coordenado, mas isso depende do fabricante e fica fora.

**Disparo.** Corrente que garante o disparo instantâneo: 5 x In na curva B, 10 x In na C e 20 x In na D. Nos de caixa moldada vale o disparo do catálogo, que não segue essas curvas: num NSXm de 16 A são 600 A, com a tolerância. Disjuntor ajustável aceita o valor do ajuste; sem ele, vale o máximo. Abaixo disso, **não atende** (P). O app mostra o comprimento máximo e o que resolveria: outra curva ou outra seção.

**Cabo.** k da Tabela 30: cobre 115 (PVC até 300 mm²), 103 (PVC acima de 300) e 143 (EPR/XLPE); alumínio 76, 68 e 94. A LSHF/A não está na Tabela 30: uso o valor do guia da Prysmian, igual ao do PVC, com aviso.
- Se I² x 0,1 s já couber em k²S², **atende** sem catálogo, supondo que o disparo instantâneo ocorra em até 0,1 s.
- Se não couber, o app precisa do I²t do fabricante, na corrente de curto daquele ponto. Sem ele, fica **pendente** (P), ou você marca "conferido no catálogo" e escreve a referência, que sai no relatório.

| Seção, cobre com k = 115 | Atende sem catálogo até |
|---|---|
| 2,5 mm² | 909 A |
| 6 mm² | 2.182 A |
| 10 mm² | 3.637 A |
| 25 mm² | 9.092 A |

Ou seja, **quase todo circuito de cabo fino vai pedir o I²t do catálogo.** A norma também avisa que o k para seções abaixo de 10 mm² ainda não está normalizado; o app repete esse aviso.

**O app não muda seção, curva nem disjuntor por causa do curto** (P). Ele reprova e indica o que resolveria.

## Exemplo
Transformador de 150 kVA, 380/220 V, Z = 3,5%, 1.850 W de perdas em carga, rede de média tensão infinita. Alimentador do QDG: 15 m de 70 mm². Circuito fase-neutro: 25 m de 2,5 mm², disjuntor C16. Cabo Corfitox em trifólio. Dados fictícios.

| Ponto | Ik máxima | Ik mínima |
|---|---|---|
| Bornes do transformador | 6,99 kA | – |
| QDG | 6,55 kA, duas fases ao neutro (trifásica: 6,43 kA) | – |
| Fim do circuito | 0,55 kA | 325 A |

| Verificação do C16 | Resultado |
|---|---|
| Interrupção | Um disjuntor de 3 kA não atende; é preciso pelo menos 6,55 kA, ou seja, 10 kA na prática |
| Disparo | 325 A ≥ 160 A: atende. Comprimento máximo: 51,7 m |
| Cabo | k²S² = 82.656 A²s. Pede o I²t do catálogo a 6,55 kA |

Com 60 m, a Ik mínima cairia para 138 A e o C16 **não atenderia**, mesmo que a queda de tensão passasse. Um B16 (80 A) atenderia até 104 m, e o cabo de 4 mm² com C16, até 83 m.

## Unifilar e relatório
- **Unifilar:** Ik máxima no barramento de cada quadro e capacidade de interrupção em cada disjuntor.
- **Word:** dados da fonte, tabela de correntes por ponto, as três verificações e a memória de cálculo.
- **DPS e barramento:** o app lembra que também precisam suportar a Ik do quadro, mas não verifica.

## Fora desta entrega
Seletividade, coordenação de retaguarda entre disjuntores, fusíveis, geradores e geração solar, curto na média tensão, arco elétrico, proteção contra choques (falta fase-terra e DR) e esforços mecânicos. A contribuição de motores não entra na conta; o app avisa quando o projeto tem motores, porque ela aumenta a Ik máxima.

## Antes de construir
- Dividir o pacote principal do app, que está em 645 de 650 kB.
- Corrigir duas pendências pequenas: o nome digitado logo após "Novo estudo" e o motivo da mudança de queda nas revisões antigas.

## Critérios de aceite
- Com o cálculo desligado, resultados idênticos aos da 0.6.0, em projetos sorteados.
- O exemplo acima dá os mesmos valores no app.
- Em projetos sorteados, conferidos com componentes simétricas, a Ik máxima nunca fica abaixo da calculada por fora com as mesmas hipóteses, nem a mínima acima.
- Dado faltando nunca aparece como "ATENDE".
- Backup, troca de arquivos, unifilar e Word levam os dados novos.
