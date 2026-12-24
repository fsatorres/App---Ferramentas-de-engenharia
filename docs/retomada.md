# Ponto de retomada da etapa 0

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
| Revisão final do conjunto | Feita em 2fe1299; correções finais em andamento |
| 8 Validação | Depende do usuário |

Ao retomar: conferir `git log` e `git status`; se a tarefa 7 tiver commit, revisá-la contra o commit que atualizou este arquivo; se não, refazê-la pelo plano.

## Decisões que não estão no plano
- TypeScript 6, porque o 7 falha em caminhos longos do Windows.
- Tarefa 5: ler o CSV em bytes e chamar `decodificarCsv` antes de `lerCsv`; filtrar cabos por origem, arranjo e seção; estudo novo sugere o último limite e a última referência digitados, guardados em `config`, nunca fixos no código; declarar `@testing-library/dom`; chamar `registrarBackup` só depois de entregar o arquivo.
- Tarefa 6: nas fórmulas dos passos, L está sempre em metros, com `(L / 1000)` explícito; negativos vêm entre parênteses.
- Enviar `etapa-0` ao GitHub a cada tarefa aprovada. Catálogos e CSVs de cabos nunca entram no repositório.

## Confirmado pelo usuário
- Cabos mais usados: Superastic Flex e Afumex Green.
- Limites da NBR 5410:2004: 4% no circuito terminal; 5% ou 7% no total, conforme a origem.
- Trechos em série na etapa 1.

## Pendências menores para a revisão final
- `lerNumero` recusa "1250.125".
- Entradas absurdas podem gerar infinito; limite de 100% ou mais pode contradizer o comprimento máximo.
- Carga capacitiva com termos quase iguais: os dígitos impressos podem não reproduzir ΔV em 1e-4.
- CSV: erro de pilha acima de cerca de 6 MB malformados; linha repetida que tenha outro erro só aparece depois; arquivo UTF-8 com um byte inválido é lido como Windows-1252; o teste de falha da importação não garante a transação explícita.

## Falta do usuário
- Conferir o exemplo: Superastic Flex, FP 0,92. Trifásico 380 V, 60 A, 40 m, 16 mm², trifólio: 5,69 V (1,50%). Monofásico 220 V, 20 A, 25 m, 4 mm², justapostos: 5,49 V (2,50%).
- Logotipo, dados profissionais e, se houver, um relatório Word de referência.
