# Projeto da etapa 0: base do app e queda de tensão

24/12/2026. Situação: **aprovado em 24/12/2026**. Itens marcados com (P) foram propostos por Claude e aprovados com o documento.

## Intenção
Ter a base sobre a qual todos os módulos serão montados, provada por um caso completo: simular uma queda de tensão no celular, terminar no notebook e emitir o relatório em Word.

## Dentro do escopo
- App instalável no celular e no notebook, funcionando sem internet.
- Queda de tensão em BT: CC, monofásico, bifásico (fase-fase) e trifásico equilibrado.
- Catálogo de cabos, estudos salvos, exportar e importar, relatório Word.

## Fora do escopo
Ampacidade, proteção, curto-circuito, MT, circuitos desequilibrados, cargas distribuídas, partida de motores, login, servidor e sincronização automática.

## O que seria um fracasso
- Celular e notebook darem resultados diferentes.
- Um valor de norma sem origem identificada.
- Relatório que precise ser refeito à mão.
- Perder estudos salvos.

## Abordagens
| | Vantagem | Limite |
|---|---|---|
| **A. App web instalável (escolhida; consta do planejamento)** | Um só código, offline, simples de abrir a outros | Dados ficam no navegador de cada aparelho |
| B. Programa de notebook + app de celular | Mais integração com o Windows | Dois produtos para manter |
| C. Planilha com macros | Início rápido | Ruim no celular, difícil de testar e evoluir |

Tecnologia (P): TypeScript e React, dados no armazenamento do navegador e Word gerado no próprio aparelho.

## Telas
```
CELULAR                       NOTEBOOK
┌──────────────────┐  ┌─────────┬───────────────┬──────────────┐
│ Queda de tensão  │  │ Estudos │ Entradas      │ Resultados   │
│ Sistema   [3F ▾] │  │         │ Sistema       │ 2,9% ATENDE  │
│ Tensão   [380 V] │  │ Módulos │ Carga         │ Gráfico      │
│ Corrente [ 80 A] │  │         │ Cabo          │ Memória      │
│ Distância[ 60 m] │  │ Cabos   │ Limite        │ Cenários     │
│ Cabo  [25 mm² ▾] │  │         │               │              │
│ ──────────────── │  │ Config. │               │ [Gerar Word] │
│ QUEDA  x,x%      │  └─────────┴───────────────┴──────────────┘
│ ATENDE           │
│ [Salvar][Enviar] │    (valores ilustrativos)
└──────────────────┘
```
- O celular mostra os valores padrão usados (temperatura, fator de potência, limite) e permite alterá-los.
- O notebook compara até 4 cenários (P). O botão do Word aparece só nele (P).

## Cálculo
Entradas: sistema, tensão, corrente ou potência, fator de potência e rendimento, comprimento, material, seção, condutores por fase, temperatura do condutor e limite admissível.

| Sistema | Queda (V) |
|---|---|
| CC | 2 · I · L · R |
| Monofásico e bifásico | 2 · I · L · (R·cosφ + X·senφ) |
| Trifásico equilibrado | √3 · I · L · (R·cosφ + X·senφ) |

- I por condutor, L em km, R e X em Ω/km; φ positivo para carga indutiva e negativo para capacitiva.
- Queda percentual em relação à tensão nominal: fase-neutro, fase-fase ou CC, conforme o sistema.
- Se o catálogo der R a 20 °C, corrige-se para a temperatura do condutor; a temperatura de referência é sempre registrada.
- Bifásico não inclui circuito com neutro carregado.
- Resultados: queda em V e %, tensão na carga, atende ou não, comprimento máximo e menor seção do catálogo que atende **só ao critério de queda**. Esse aviso aparece na tela e no relatório, pois a ampacidade só chega na etapa 1.
- O limite é informado pelo usuário, com campo para norma e item. Os valores sugeridos virão da cópia da norma.
- Entrada ausente, zero ou incoerente bloqueia o resultado e diz qual campo corrigir. Nunca aparece um "atende" com dado incompleto.

## Catálogo e tabelas de norma
- Cada cabo: fabricante ou norma, material, isolação, seção, R, temperatura de referência, X, arranjo e fonte.
- Editável no app e importável por planilha CSV.
- **As tabelas de norma não vão embutidas no app publicado.** Elas são importadas em cada aparelho, porque as normas ABNT têm direitos autorais e o endereço do app pode ser acessível a terceiros.
- Cada estudo guarda uma cópia dos valores usados. Atualizar o catálogo não altera estudos antigos; o app oferece recalcular.

## Estudos e troca entre aparelhos
- Estudo: nome, cliente, local, responsável, revisão, datas, versão do app, entradas e cenários. Resultados são recalculados ao abrir; se diferirem dos emitidos, o app avisa.
- Salvamento automático. "Enviar" gera um arquivo do estudo, compartilhado por qualquer meio e importado no outro aparelho.
- Importar um estudo que já existe pergunta: substituir ou manter os dois. Arquivo inválido é recusado sem alterar nada.
- Backup completo em um arquivo, com lembrete a cada 30 dias (P), pois limpar o navegador apaga os dados.

## Relatório Word
Folha A4, identidade visual provisória e neutra até haver logotipo.

```
Capa → Revisões → Sumário
1 Objetivo                 texto sugerido, editável
2 Normas e premissas       edição da norma, temperatura, limite
3 Dados de entrada         tabela
4 Memória de cálculo       fórmula → substituição → resultado → limite
5 Resultados               tabela de cenários; gráfico queda x distância
6 Conclusões               rascunho conforme o resultado, editável
7 Anexos                   dados do cabo e fonte
Responsável técnico, registro, assinatura, ART
Rodapé: título | revisão | versão do app | página
```

- Títulos, tabelas e equações nativos do Word; gráfico como imagem em alta resolução.
- O Word pode pedir para atualizar o sumário na primeira abertura.
- Emitir registra a revisão. Campos vazios saem destacados como "[preencher]", inclusive ART.
- A conclusão é rascunho; a responsabilidade técnica é de quem assina.

## Organização
Cinco partes independentes: cálculos, catálogo, estudos, relatórios e telas. Cada módulo novo fornece entradas, cálculo com passos, resultados e gráficos. A tela e o Word usam os mesmos passos, sem refazer contas. Arredondamento só na exibição; números no formato brasileiro.

## Critérios de aceite
1. Exemplos resolvidos dos quatro sistemas conferem com margem de 0,1% (P), sendo ao menos um fornecido ou conferido pelo Fernando.
2. O mesmo estudo dá valores idênticos no celular e no notebook.
3. O app abre, calcula e gera o Word sem internet.
4. Exportar e importar preserva o estudo por completo.
5. O Word abre sem erros, e fórmulas e tabelas são editáveis.
6. O layout do relatório é aprovado pelo Fernando.

## Publicação
O app precisa de um endereço HTTPS para ser instalado no celular. Durante a construção roda no notebook; a hospedagem é escolhida antes do primeiro teste no celular. Nenhum estudo é enviado ao servidor.

## Necessário do Fernando
| Item | Quando |
|---|---|
| Tabela de R e X dos cabos que usa | Antes de validar os cálculos |
| Edição da NBR 5410 e limites de queda | Antes de validar os cálculos |
| Um exemplo real de queda de tensão | Validação |
| Logotipo, dados profissionais, relatório de referência | Antes de aprovar o layout |
