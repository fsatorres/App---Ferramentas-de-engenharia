# Ponto de retomada

Atualizado em 24/12/2026. Ramo atual: `etapa-1a`, que contém a `etapa-0`. Nada foi juntado ao `main` nem publicado.

## Etapa 1, entrega 1: ampacidade, cabos carregados e botão do Word
Plano: [plano-etapa-1a.md](plano-etapa-1a.md). Projeto: [projeto-etapa-1a.md](projeto-etapa-1a.md).

Construída e aprovada na revisão final (0d4a47b, versão 0.2.0), com 827 testes e 26 no Chrome. **Falta o teste do usuário.**

### Decisões tomadas na construção
- Circuitos agrupados: a sugestão é o número de condutores por fase. Número menor só dá resultado depois de "Conferi".
- Cabo de 90 °C pode ser calculado na classe de 70 °C, por causa do grupo (6.2.5.5.1).
- As opções de agrupamento dependem do método, não só da letra de referência.
- Enterrado com 7 a 20 circuitos: valor do guia da Prysmian, limitado ao da norma para 6 circuitos e citado à parte.
- Valor que o app troca, ou que não estava no arquivo, bloqueia o resultado até "Conferi".
- O texto da Tabela 33 só existe no aparelho do usuário, por importação. Nunca no repositório.
- Falha ao ler cabos ou descrições impede gerar o Word.
- Estudo gravado por versão mais nova não é aberto nem sobrescrito.

### Pendências menores
- HEPR na classe 70, trocado por PVC, salvo, reaberto e trocado de volta: a classe volta a 90 sem aviso (o campo fica à vista).
- Trocas de lista feitas pelo app (agrupamento, tipo de cabo) perdem o aviso ao reabrir; o valor fica à vista.
- "Tentar novamente" continua no aviso depois de uma recusa de gravação, sem nada a refazer.
- Antes da próxima versão de dados: "Substituir" na importação não passa pela guarda, e um estudo ilegível bloqueia o backup inteiro.
- Páginas do Word não foram vistas no Word: quebras, equações e descrições longas.

## Próximo: entrega 2, quadros e demanda
Projeto **aprovado em 24/12/2026**: [projeto-etapa-1b.md](projeto-etapa-1b.md). Execução: subagentes, um faz e outro revisa. **Falta escrever o plano (`plano-etapa-1b.md`) e construir**, no ramo novo `etapa-1b`, a partir de `etapa-1a`. Nenhum código da entrega 2 existe.

Norma conferida: 5.3.4.1 (Ib <= In <= Iz; I2 <= 1,45 Iz) e Tabela 58 (terra).

### Tarefas previstas
1. Tabelas da NDU 001 e cálculo da demanda.
2. Dimensionamento de um circuito: seção mínima, ampacidade, disjuntor, queda, neutro e terra.
3. Projeto inteiro: árvore de quadros, alimentadores, eletrodutos, queda acumulada e fases.
4. Novo tipo de estudo, arquivo versão 3 e um registro por módulo. Resolver antes: "Substituir" passa por fora da guarda, e um estudo ilegível bloqueia o backup.
5. Telas de cargas, demanda e quadros (notebook) e consulta (celular).
6. Colar do Excel e sugestão de fases.
7. Relatório Word.

### Decisões para o plano
- Corrente do alimentador: em cada fase, soma aritmética das correntes das cargas abaixo, cada uma vezes o fator do seu grupo; vale a maior fase, nunca abaixo do maior circuito.
- Fator alterado no grupo do projeto vale também nos quadros. Equipamento específico tem fator por carga.
- Motores mono e trifásicos são contados em separado nas Tabelas 12 e 13.
- Queda: o quadro tem como meta (não exigência) o limite total menos 4%, repartida entre os alimentadores do caminho pelo comprimento; passar da meta só avisa.
- Regra dos 30%, em duas passagens: dimensiona com a contagem cheia, marca os circuitos leves e recalcula só os demais.
- O projeto guarda cópia das famílias de cabo usadas, para calcular igual em outro aparelho.
- Disjuntores iniciais: 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400, 500, 630 e 800 A.
- Atividade inicial: escritório, editável.

## Depois: entrega 3, diagramas
Diagrama de blocos editável e unifilar, pedidos em 24/12/2026. A lista está no [planejamento.md](planejamento.md). Precisa de projeto próprio e aprovação.

## Etapa 0

Atualizado em 24/12/2026. Plano: [plano-etapa-0.md](plano-etapa-0.md). Projeto: [projeto-etapa-0.md](projeto-etapa-0.md). Ramo: `etapa-0`.
Execução: um agente faz e outro revisa cada tarefa (superpowers:subagent-driven-development).

| Tarefa | Situação |
|---|---|
| 1 Projeto e números | Aprovada (até e60d7c3) |
| 2 Cálculo da queda de tensão | Aprovada (até cd66e78) |
| 3 Catálogo de cabos | Aprovada (até 92f70fd) |
| 4 Estudos, arquivos e backup | Aprovada (até 1eb1c9a) |
| 5 Telas | Aprovada (até 9ead5fb) |
| 6 Relatório Word | Aprovada (até 066e1cd); layout depende do usuário |
| 7 Offline | Aprovada (até b1afc3e); falta testar em celular real |
| Revisão final do conjunto | Aprovada em c89e76c, com 478 testes e 21 no Chrome |
| 8 Validação | Depende do usuário |

Ao retomar: a construção terminou. Falta a tarefa 8 e a autorização do usuário para juntar `etapa-0` ao `main`.

### Decisões que não estão no plano
- TypeScript 6, porque o 7 falha em caminhos longos do Windows.
- Tarefa 5: ler o CSV em bytes e chamar `decodificarCsv` antes de `lerCsv`; filtrar cabos por origem, arranjo e seção; estudo novo sugere o último limite e a última referência digitados, guardados em `config`, nunca fixos no código; declarar `@testing-library/dom`; chamar `registrarBackup` só depois de entregar o arquivo.
- Tarefa 6: nas fórmulas dos passos, L está sempre em metros, com `(L / 1000)` explícito; negativos vêm entre parênteses.
- Enviar `etapa-0` ao GitHub a cada tarefa aprovada. Catálogos e CSVs de cabos nunca entram no repositório.

### Confirmado pelo usuário
- Cabos mais usados: Superastic Flex e Afumex Green.
- Limites da NBR 5410:2004: 4% no circuito terminal; 5% ou 7% no total, conforme a origem.
- Trechos em série na etapa 1.

### Decisões tomadas na ausência do usuário, para ele conferir
- Aviso no fim da conclusão do Word: "Verificação restrita ao critério de queda de tensão. Verifique ampacidade e proteção."
- Comprimento máximo com uma casa decimal, sempre arredondado para baixo.
- "Substituir" mantém as revisões já emitidas no aparelho; na mesma revisão, vale o registro local.
- "Manter ambos" não duplica estudos idênticos.
- Um perfil vazio no arquivo nunca apaga o perfil do aparelho.
- Versão nova do app pode entrar sozinha depois que todas as janelas forem fechadas.
- A menor seção do catálogo entra na tabela de resultados do relatório.

### Pendências menores, sem erro de cálculo
- O mesmo estudo aberto em duas abas: vale a última gravação.
- A mesma revisão emitida em dois notebooks: "Substituir" descarta sem aviso o registro do arquivo.
- O aviso de troca só cita cenários quando o aparelho tem mais cenários que o arquivo.
- No celular, o aviso de arquivo baixado cobre o topo até ser fechado; "Exportar CSV" não avisa quando baixa.
- L = 127,65 m pode aparecer como ATENDE ao lado de máximo 127,6 m, pelo arredondamento para baixo.
- Carga capacitiva com termos quase iguais: os dígitos impressos podem não reproduzir ΔV na última casa.
- Entradas absurdas e limite de 100% ou mais não têm tratamento próprio.
- CSV com um único byte inválido é lido como Windows-1252 e mostra acentos errados.
- Hospedagem que reescreva o HTML sem aspas impede o uso sem internet, com aviso.
- Quatro alertas moderados do npm audit, só em ferramentas de compilação.
- Início da etapa 1: criar um registro por módulo (validação, cálculo, resumo e relatório), hoje misturado às camadas comuns.

### Falta do usuário
- Conferir o exemplo: Superastic Flex, FP 0,92. Trifásico 380 V, 60 A, 40 m, 16 mm², trifólio: 5,69 V (1,50%). Monofásico 220 V, 20 A, 25 m, 4 mm², justapostos: 5,49 V (2,50%).
- Logotipo, dados profissionais e, se houver, um relatório Word de referência.
- Avaliar o layout do relatório de exemplo, testar em celular real e escolher a hospedagem HTTPS.
