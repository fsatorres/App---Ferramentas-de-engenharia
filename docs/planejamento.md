# Planejamento: app de ferramentas de engenharia elétrica

Atualizado em 27/12/2026. A versão 0.7.2 está publicada, em teste pelo usuário, e no `main`: etapa 0 e, da etapa 1, ampacidade, quadros e demanda, unifilar, transformadores e curto-circuito básico. Falta a validação com dados reais.

## Objetivo
Reunir cálculos, análises e verificações de norma em um app de uso pessoal, com possibilidade de abrir para outras pessoas depois.

## Uso
- Celular: simulações rápidas (queda de tensão, cabos, fator de potência, demanda).
- Notebook: a maior parte do trabalho (faturas, aterramento, SPDA, relatórios).
- App web instalável, um só código para os dois, com funcionamento sem internet.
- Cálculos separados das telas; cada módulo é conferido com exemplos resolvidos.

## Etapas (ordem aprovada em 24/12/2026)
| Etapa | Módulo | Entregas |
|---|---|---|
| 0 | Base | Telas para celular e notebook, unidades, catálogo de cabos, salvar estudos, gerador de relatório Word. Layout validado com a queda de tensão em BT |
| 1 | Condutores e carga | Queda de tensão com **trechos em série** (origem → QG → QT → carga: queda por trecho e total, comparados ao limite do circuito terminal e ao total), CC e CA (BT, depois MT), ampacidade, **curto-circuito básico**, proteção, demanda provável, transformadores, **geração solar e quadro CC**, **curto-circuito completo e seletividade** (os dois últimos a pedido de 27/12/2026) |
| 2 | Fator de potência | Banco de capacitores e ressonância harmônica |
| 3 | Faturas e solar | BT e GD; MT (verde x azul, demanda ótima, sazonalidade, reativos); ACL; dimensionamento e retorno fotovoltaico |
| 4 | Curto-circuito completo | Passou para a etapa 1 (27/12/2026) |
| 5 | Energia incidente | Arco elétrico |
| 6 | Aterramento | NBR 7117, 15749, 16527, 15751 |
| 7 | SPDA | NBR 5419:2026 |
| Final | Diagrama de blocos | Passou da etapa 1 para o fim (27/12/2026) |
| Final | Lista de materiais | Última entrega do projeto, a pedido do usuário (26/12/2026): disjuntores com a mesma especificação da aba de curto-circuito (polos, corrente, curva, kA mínimo e I²t máximo), cabos e demais itens |

A etapa 1 começa em três entregas (as duas primeiras aprovadas em 24/12/2026): **1)** ampacidade com método de instalação e agrupamento, cabos já carregados e botão do Word ([projeto](projeto-etapa-1a.md)); **2)** módulo de quadros e demanda: relação de carga, demanda, quadros, circuitos, proteção, queda acumulada e balanceamento de fases, com base na planilha Relação de Carga ([projeto](projeto-etapa-1b.md)); **3)** diagrama de blocos e unifilar (pedido de 24/12/2026, abaixo; [projeto](projeto-etapa-1c.md); unifilar na 0.4.1, em teste pelo usuário; blocos e transformador entre quadros não começados). Os demais itens da etapa 1 vêm depois.

**Ordem do que falta na etapa 1 (27/12/2026; a ordem entre os três é proposta, a confirmar):** 1) geração solar e quadro CC (string box), dentro do app, sem depender do diagrama de blocos; 2) curto-circuito completo e seletividade; 3) queda em média tensão, se o usuário a usar.

**Recursos (27/12/2026):** até 60% da cota semanal do usuário para este projeto; o resto é do dia a dia dele. Conferir a cota ao começar e ao terminar cada entrega e parar ao chegar ao teto. Retomar a construção na renovação de 01/01/2027.

**Versão 0.4.2:** disjuntor geral na entrada dos quadros a jusante (vem por padrão e pode ser retirado); cargas do circuito em tabela; dica na seção com a ampacidade nos métodos B1, B2 e D; cabos unipolares por padrão (Corfio Corfitox Flexível 750 V); ajustes para o iPhone. Construída, revisada e publicada em 25/12/2026.

### Entrega 3: diagramas ([projeto](projeto-etapa-1c.md); unifilar em teste pelo usuário; o resto não começado)
**Diagrama de blocos editável**
- Blocos: fonte, medidor, quadro, transformador, cargas (resistivas, capacitivas e indutivas), geração distribuída (painel solar e inversor), gerador, bateria e DPS.
- Parâmetros ao adicionar o bloco ou com duplo clique: tensão, ligação (mono, bi ou trifásica), potência, fator de potência, rendimento e outros, conforme o tipo.
- Confere se as tensões dos blocos ligados batem; se não, avisa para colocar um transformador.
- Ligado aos quadros e circuitos da entrega 2.
- Quadro CC (string box) no lado de corrente contínua do inversor solar, entre os módulos e o inversor, com disjuntores CC, chave seccionadora, fusíveis e DPS, cada um opcional (pedido de 25/12/2026).

**Diagrama unifilar**
- Gerado a partir dos quadros de cargas e do diagrama de blocos.
- Quadros a jusante têm disjuntor geral próprio na entrada, além do disjuntor do alimentador no quadro a montante (resposta de 25/12/2026); vem por padrão e o usuário pode retirar. Entra na 0.4.2.

O curto-circuito básico foi antecipado porque a verificação da proteção e a ressonância dependem dele.

## Relatórios em Word (proposta)
Modelo único e editável: capa, objetivo, normas e premissas, dados de entrada, memória de cálculo, resultados, conclusões, anexos, responsável técnico e ART. Só a memória de cálculo e os resultados mudam:

| Módulo | Memória de cálculo | Resultados e gráficos |
|---|---|---|
| Condutores e carga | Corrente de projeto, fatores de correção, queda, proteção | Tabela por circuito; queda x distância |
| Fator de potência | kVAr necessário, estágios, ressonância | Antes e depois; impedância x frequência |
| Faturas e solar | Demanda ótima, comparação de tarifas, retorno | Resumo gerencial de uma página; custo mensal por cenário; fluxo de caixa |
| Curto-circuito | Impedâncias e correntes por ponto | Tabela por barra; curvas de seletividade |
| Energia incidente | Corrente e duração do arco, energia | Tabela por painel; distância de segurança |
| Aterramento | Modelo do solo, malha, tensões de toque e passo | Curva de resistividade; croqui da malha |
| SPDA | Análise de risco e nível de proteção | Risco calculado x tolerável; medidas adotadas |

## Normas
- NBR 5410 (em revisão), 14039, 5419:2026, 7117, 15749, 15751, 16527.
- Energia incidente: a definir (candidatas: NBR 17227 e IEEE 1584).
- Fatores de demanda: Energisa, NDU 001, versão 7.0, novembro/2024, seção 9 e Tabelas 5 a 14. A aba "Parâmetros" da planilha não coincide em todos os valores; vale a NDU. No módulo de quadros, o app carrega o fator da tabela e o usuário pode alterá-lo, porque ele depende da utilização informada (pedido de 24/12/2026).
- As tabelas devem vir das cópias das normas do Fernando e ser fáceis de atualizar.

## Pendências
- Logotipo, identidade visual e, se houver, um relatório Word existente como referência.
- Edições das normas disponíveis.
- Validação da etapa 0 ([projeto](projeto-etapa-0.md)) e das entregas 1 e 2.
