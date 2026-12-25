# Etapa 1, entrega 2 (quadros e demanda): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** um estudo do tipo "projeto de quadros": cargas, demanda pela NDU 001, árvore de quadros, circuitos dimensionados, queda acumulada, fases e relatório Word.

**Arquitetura:** `src/modulos/quadros/` tem tabelas e funções puras, que reaproveitam `calcular` (queda) e `calcularAmpacidade`. O estudo vira uma união por `modulo`. Tela e Word só apresentam o que `calcularProjeto` devolve; nenhuma conta fica na tela.

**Tecnologias:** as já instaladas (TypeScript 6, React 19, Vite 8, Dexie 4, docx 9, Vitest 5, Playwright). Nenhuma dependência nova.

**Projeto de referência:** [projeto-etapa-1b.md](projeto-etapa-1b.md)

## Regras gerais
- Caminhos a partir de `app-ferramentas/`. Interface e mensagens em português; números no formato brasileiro; arredondar só na exibição.
- Unidades internas: A, V, W, m, mm², °C. Demanda em kW e kVA.
- Números de norma podem ficar no código, com a tabela citada. Nenhum PDF, imagem ou trecho de texto da norma no repositório. Nenhum nome de cliente ou dado real de obra: os testes usam nomes fictícios.
- Segurança primeiro: dado que falta ou combinação não prevista vira pendência com motivo, nunca "ATENDE".
- Tudo que o app escolhe no lugar do usuário (seção, disjuntor, fator) aparece como automático e pode ser fixado.
- Estudos de queda de tensão existentes: mesmos resultados, telas e Word. Arquivos v1 e v2 continuam abrindo.
- Teste antes do código. Cada tarefa termina com `npm test` e `npm run build` sem erros e um commit. Não enviar ao GitHub.

## Pontos de atenção
1. Quadro vazio, circuito sem carga ou comprimento por preencher: pendência legível, sem `NaN`, `Infinity` nem tela quebrada (tarefas 3 e 5).
2. Quadro ligado a si mesmo por uma cadeia (A → B → A) vindo de arquivo: recusado como arquivo danificado, sem laço infinito (tarefas 3 e 4).
3. App 0.2.0 recebe um projeto de quadros: pede atualização e não descarta nada (tarefa 4).
4. Excluir um quadro com circuitos ou quadros abaixo: pede confirmação dizendo o que vai junto (tarefa 5).
5. Colar do Excel com vírgula ou ponto decimal, células vazias e linha de cabeçalho: prévia antes de gravar e erro por linha (tarefa 6).

---

### Task 1: tabelas da NDU 001 e demanda

**Arquivos:** criar `src/modulos/quadros/tiposDeCarga.ts`, `ndu.ts`, `demanda.ts` e testes ao lado.

**Fonte, só para leitura:** `C:\Users\Administrador\AppData\Local\Temp\claude\s\560917901135\scratchpad\ref\NDU 001*.pdf`, páginas 56 e 57 (regras) e 63 a 70 (Tabelas 5 a 14). Extraia por programa e confira com a imagem da página.

**Produz:**
```ts
// tiposDeCarga.ts
type TipoCarga = 'iluminacao' | 'tug' | 'agua' | 'lavanderia' | 'fogao' | 'ar-unitario' | 'ar-central'
  | 'motor-mono' | 'motor-tri' | 'solda-arco' | 'solda-resistencia' | 'raios-x' | 'especifico';
type Ajuste = { fator: number; motivo: string; daTabela: number | null }; // fator de 0 a 1; daTabela: o valor da tabela quando o usuário alterou
type Carga = {
  id: string; descricao: string; tipo: TipoCarga; quantidade: number;
  potencia: number; unidade: 'W' | 'VA'; fp: number;   // por unidade; ignorados quando `cv` vem das Tabelas 12 e 13
  cv?: string;                                          // só motores: rótulo da linha, ex. '7.1/2'
  reserva: boolean; ajuste?: Ajuste;                    // ajuste por carga só em 'especifico'
};
type Grupo = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7' | 'outros';
type Atividade = 'residencia' | 'restaurante' | 'loja' | 'igreja' | 'hospital' | 'hotel' | 'area-comum' | 'escritorio'
  | 'escola' | 'clube' | 'salao' | 'banco' | 'obra' | 'auditorio' | 'quartel';
// demanda.ts
type ParcelaDemanda = {
  id: string; grupo: Grupo; descricao: string; quantidade: number; instaladaKw: number;
  fatorTabela: number; fator: number; motivo?: string; demandaKw: number; fonte: string;
  tabelaMudou: boolean;                                 // ajuste.daTabela difere do fator atual da tabela
};
type Demanda = { parcelas: ParcelaDemanda[]; instaladaKw: number; demandaKw: number; demandaKva: number; avisos: string[] };
function potenciaDaCarga(c: Carga): { kw: number; kva: number }; // total (quantidade incluída), instalada
function calcularDemanda(cargas: Carga[], atividade: Atividade, ajustes: Partial<Record<string, Ajuste>>):
  { ok: true; demanda: Demanda; fatorPorCarga: Record<string, number> } | { ok: false; erros: Erro[] };
```

**Regras:**
- Parcelas: d1 (iluminação + TUG juntas, Tabela 5, faixas cumulativas), d2 (Tabela 6), d3 (Tabela 7), d4 (Tabela 8), `d5-unitario` (Tabela 10 em residência, 11 nas demais, pelo número de aparelhos), `d5-central` (100%), `d6-mono` e `d6-tri` (Tabelas 12 e 13; número de motores contado em cada tabela), `d7-arco`, `d7-resistencia`, `d7-raios-x` (Tabela 14, do maior para o menor aparelho) e uma por carga `especifico` (100%). A chave de `ajustes` é o `id` da parcela; o ajuste de `especifico` vem na própria carga.
- Motor: instalada = kVA de 1 motor × cos φ; demanda = kVA da coluna do número de motores × cos φ, cada um na sua linha. `fatorTabela` = demanda / instalada. Motor sem `cv` (acima das tabelas): usa potência e FP informados, fator 100% e aviso para consultar a concessionária.
- Residência acima de 75 kW: 24% no excedente, com aviso de que a tabela termina em 75 kW.
- `reserva: true` não entra em nada (nota VI). `demandaKva` = demandaKw / 0,92.
- `fatorPorCarga[id]` é o fator aplicado à carga: o da parcela; em motor e solda, o da própria linha ou posição, multiplicado por `ajuste.fator / fatorTabela` se a parcela foi ajustada.
- Fator fora de 0 a 1, quantidade não inteira ou menor que 1, potência ≤ 0, FP fora de 0 a 1 (0 excluído): erro no campo `<id da carga>.<campo>`. Ajuste sem motivo: erro.
- Sem cargas: demanda zero, sem `NaN`.

**Casos (tolerância 0,001 kW):**

| Caso | Esperado |
|---|---|
| Escola, 23,431 kW em d1 | 16,0355 kW |
| Escritório, 30 kW em d1 | 24,2 kW |
| Residência, 3,5 kW em d1 | 0,86 + 0,75 + 0,66 + 0,295 = 2,565 kW |
| Hotel, 110 kW em d1 | 10 + 32 + 3 = 45 kW |
| 2 chuveiros de 7.200 W | 10,8 kW |
| 14 splits, 20 kW, escola / residência | 18 kW / 13,6 kW |
| 2 motores trifásicos de 10 cv | 15,498 kW |
| 1 motor mono de 1 cv + 1 trifásico de 1 cv | contados em separado: 1,48 × 0,74 + 1,38 × 0,82 kW |
| Solda a arco 10, 8, 6 e 4 kVA, FP 1 | 10 + 5,6 + 2,4 + 1,2 = 19,2 kW |
| Escola: 23,431 kW d1 + 14 splits (20 kW) + 2 chuveiros | 48,734 kVA |
| TUG de 100 VA, FP 0,92, 120 unidades | 11,04 kW instalados |

Teste também cada linha das Tabelas 5 a 14 contra valores digitados no teste a partir da imagem, os limites das faixas (2, 4, 5, 6, 7, 9 e 10 aparelhos na Tabela 7 etc.) e `tabelaMudou`.

- [ ] Testes, código, `npm test`, `npm run build`, commit "Calcula a demanda pela NDU 001"

---

### Task 2: dimensionamento de um circuito

**Arquivos:** criar `src/modulos/quadros/dimensionamento.ts` e teste.

**Consome:** `calcular`, `Entrada`, `Resultado` (`queda-tensao/calculo`), `Instalacao` (`ampacidade/calculo`), `Cabo`.

**Produz:**
```ts
const DISJUNTORES = [10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400, 500, 630, 800];
type Pedido = {
  uso: 'iluminacao' | 'forca';
  sistema: 'mono' | 'bi' | 'tri'; tensao: number; ib: number; fp: number; natureza: 'indutiva' | 'capacitiva'; comNeutro: boolean;
  comprimento: number; condutoresPorFase: number; tempCondutor: number;
  familia: Cabo[];                       // mesma origem, material, isolação e arranjo; várias seções
  instalacao: Instalacao;                // com `circuitos` já contado
  secao: number | null; disjuntor: number | null; // null = automático
  disjuntores: number[];
  limiteQuedaPct: number; limiteRigido: boolean; // meta (false) só avisa
  neutroReduzido: boolean;               // o usuário confirmou as três condições de 6.2.6.2.6
};
type Criterio = 'secao-minima' | 'ampacidade' | 'protecao' | 'queda';
type Dimensionado = {
  secao: number; criterio: Criterio | 'fixada'; in: number; iz: number; calculo: Resultado;
  neutro: number | null; terra: number;
  atende: boolean; pendencias: string[]; avisos: string[];
  sugestao?: { secao: number; in: number }; // quando algo fixado não atende
};
function secaoMinimaDoUso(uso: Pedido['uso'], material: Cabo['material']): number;
function secaoDoTerra(fase: number): number;
function secaoDoNeutro(fase: number, p: Pick<Pedido, 'sistema' | 'comNeutro' | 'neutroReduzido'>): number | null;
function dimensionar(p: Pedido): { ok: true; resultado: Dimensionado } | { ok: false; pendencias: string[] };
```

**Regras:**
- Tabela 47: cobre 1,5 mm² (iluminação) e 2,5 mm² (força); alumínio 16 mm².
- Disjuntor automático: menor In da lista ≥ Ib. Seção automática: menor da família que cumpre seção mínima, Ib ≤ Iz, In ≤ Iz e queda ≤ limite. `criterio` é o primeiro critério, na ordem do tipo, que a seção imediatamente menor não cumpre; na menor seção da família, `secao-minima`.
- Sem seção que cumpra a queda e `limiteRigido: false`: usa a menor que cumpre os demais e avisa. Com `limiteRigido: true`: `ok: false`, com o motivo.
- Seção ou disjuntor fixado que não cumpre: `ok: true`, `atende: false`, pendência com os números (ex.: "Disjuntor de 20 A maior que a capacidade do cabo, 10,80 A.") e `sugestao`. Os dois automáticos nunca dão `atende: false`.
- Com `condutoresPorFase > 1`, terra e neutro são por conjunto e o aviso o diz. Seção de fase usada na Tabela 47 é a de cada condutor.
- Terra (Tabela 58): S até 16; 16 para 25 e 35; acima, a seção comercial ≥ S/2 (50 → 25, 70 → 35, 95 → 50, 120 → 70, 150 → 95, 185 → 95, 240 → 120, 300 → 150, 400 → 240). Neutro: igual à fase; com `neutroReduzido`, só em `tri` acima de 25 mm², Tabela 48 (35 → 25, 50 → 25, 70 → 35, 95 → 50, 120 → 70, 150 → 70, 185 → 95, 240 → 120, 300 → 150, 400 → 185). Sem neutro: null.
- Comparações com a mesma `TOLERANCIA` de `calculo.ts`. Ib ≤ 0 ou não finito, família vazia: `ok: false`.
- Avisos fixos deste cálculo (exportar como constante): não verifica curto-circuito, capacidade de interrupção, seletividade nem proteção contra choques.

**Casos** (cabos de `src/catalogo/dados`, agrupamento em feixe, 30 °C, queda folgada):

| Caso | Esperado |
|---|---|
| Força, bi, 220 V, 4.000 W, FP 0,92, BWF, método 7, 2 carregados, 15 circuitos | Ib 19,76; 10 mm²; In 20; Iz 25,65; critério `ampacidade` (6 mm² dá 18,45 A, menos que Ib) |
| Iluminação, mono, 127 V, 1.000 W, FP 0,92, BWF, 4 circuitos | Ib 8,56; 1,5 mm²; In 10; Iz 11,375 |
| Força, tri, 220 V, 25 kW, FP 0,92, Corfio HEPR, 3 carregados, 1 circuito | Ib 71,31; 16 mm²; In 80; Iz 88; terra 16 |
| Primeiro caso com 2,5 mm² e 20 A fixados | não atende; duas pendências; sugestão 10 mm² e 20 A |
| Iluminação, Ib 11, 1 circuito, BWF, mono | In 16; 1,5 mm² (Iz 17,5) |
| Força, Ib 5, mesmo circuito | 2,5 mm², `secao-minima` |

- [ ] Testes, código, `npm test`, `npm run build`, commit "Dimensiona circuito com disjuntor, neutro e terra"

---

### Task 3: quadros, alimentadores, eletrodutos, queda acumulada e fases

**Arquivos:** criar `src/modulos/quadros/projeto.ts` (tipos e criação), `calculo.ts` (`calcularProjeto`), `fases.ts` e testes.

**Produz:**
```ts
type Fase = 'A' | 'B' | 'C';
type Trecho = {
  origemCabo: string; arranjo: string | null;      // null: justapostos com 2 carregados, trifólio com 3
  comprimento: number | null; condutoresPorFase: number; tempCondutor: number;
  secao: number | null; disjuntor: number | null; curva: 'B' | 'C' | 'D'; tipoDisjuntor: string;
  instalacao: Omit<Instalacao, 'circuitos' | 'condutoresCarregados' | 'paralelosConferidos'>;
  eletroduto: string;                               // '' = usa circuitosInformados
  circuitosInformados: number | null; neutroCarregado: boolean; neutroReduzido: boolean;
};
type Quadro = { id: string; nome: string; local: string; paiId: string | null; alimentador: Trecho; reservaPct: number; ajuste?: Ajuste };
type Circuito = { id: string; quadroId: string; numero: string; nome: string; uso: 'iluminacao' | 'forca';
  fases: Fase[]; comNeutro: boolean; cargas: Carga[]; trecho: Trecho };
type Projeto = {
  tensaoLinha: number; tensaoFase: number; origem: 'entrega-bt' | 'trafo-ou-gerador'; quedaInicialPct: number;
  atividade: Atividade; ajustes: Partial<Record<string, Ajuste>>; desprezarLeves: boolean;
  quadros: Quadro[]; circuitos: Circuito[]; aDistribuir: Carga[]; disjuntores: number[];
  cabos: Cabo[];                                    // cópia das famílias usadas
};
type ResultadoTrecho = { ib: number; circuitosNoEletroduto: number; quedaPct: number; quedaAcumuladaPct: number;
  dimensionado: Dimensionado | null; pendencias: string[]; avisos: string[] };
type ResultadoQuadro = ResultadoTrecho & { demanda: Demanda | null; correntePorFase: Record<Fase, number>; desequilibrioPct: number };
type ResultadoProjeto = { demanda: Demanda | null; erros: Erro[]; quadros: Record<string, ResultadoQuadro>;
  circuitos: Record<string, ResultadoTrecho>; pendencias: { alvoId: string | null; mensagem: string }[]; atende: boolean };
function novoProjeto(cabos: Cabo[]): Projeto;       // 220/127 V, escritório, entrega em BT, um quadro "QDG", Corfio BWF
function novoCircuito(p: Projeto, quadroId: string): Circuito;
function ordemDosQuadros(p: Projeto): Quadro[] | null; // null quando há ciclo ou pai inexistente
function calcularProjeto(p: Projeto): ResultadoProjeto;
function sugerirFases(p: Projeto, quadroId: string): Record<string, Fase[]>; // id do circuito → fases
```

**Regras:**
- Circuito: 1 fase = `mono` em `tensaoFase`; 2 fases = `bi` em `tensaoLinha`; 3 = `tri`. Uma fase exige neutro. Carregados: 2; 3 em duas fases com neutro e em trifásico; 4 em trifásico com `neutroCarregado`.
- Ib do circuito terminal = soma dos kVA instalados das cargas / tensão (÷ √3 em tri), **sem fator de demanda**. FP do circuito = kW / kVA. Carga de reserva não soma. Motor: kVA da tabela da NDU.
- Alimentador: `calcularDemanda` com todas as cargas abaixo do quadro, os ajustes do projeto e a atividade. Em cada fase, soma aritmética da corrente de cada carga × `fatorPorCarga` × (1 + reserva). `quadro.ajuste` substitui os fatores por um só. Ib = maior fase, nunca menor que o maior Ib de circuito ou de quadro diretamente abaixo. O alimentador é trifásico com neutro.
- Demanda total do projeto: todas as cargas, mais `aDistribuir`. Nunca é a soma das demandas dos quadros.
- Eletroduto: trechos com o mesmo nome (sem diferenciar maiúsculas e espaços) contam juntos, cada um pelos seus condutores por fase. Vazio: `circuitosInformados`; sem ele, pendência. Aviso quando no mesmo eletroduto houver classes de 70 e 90 °C (nesse caso, calcular todos com 70 °C) ou seções que não caibam em três consecutivas da série.
- `desprezarLeves` (6.2.5.5.2): primeira passagem com a contagem cheia; é leve quem tem Ib ≤ 0,3 × Iz dessa passagem e mantém esse resultado; os demais são refeitos contando só os não leves (mínimo: os próprios condutores por fase). Só vale para eletroduto com nome.
- Queda total admitida: 5% (`entrega-bt`) ou 7%. Terminal: rígido, o menor entre 4% e o total menos o acumulado até o quadro. Alimentador: meta não rígida = (total − 4% − queda inicial) × comprimento / maior comprimento de caminho de alimentadores que passa por ele. Acumulado no quadro acima do total: pendência.
- Um trecho com erro não impede o cálculo dos outros. Quadro com alimentador pendente: os circuitos abaixo mostram o próprio resultado, com pendência "queda acumulada não calculada".
- `atende` só é verdadeiro sem nenhuma pendência em trecho, quadro ou demanda e com ao menos um circuito com carga.
- Desequilíbrio = (maior − menor fase) / média, sobre as correntes com fator.
- `sugerirFases`: do maior Ib ao menor, nas fases menos carregadas; circuito trifásico não muda; considera os quadros abaixo como fixos; determinística; nunca devolve um desequilíbrio pior que o atual (nesse caso devolve as fases atuais).

**Casos:** alimentador com um circuito trifásico de 25 kW, FP 0,92, `ajuste` 1 → 71,31 A. Loja, um circuito de iluminação de 1.000 W, FP 1, fase A, 127 V → alimentador: 7,87 A (piso do maior circuito, porque com 86% daria 6,77). Eletroduto E1 com 15 circuitos de 2,5 mm² BWF, 11 com Ib ≤ 3,24 A e opção ligada → Iz dos outros quatro 15,60 A; desligada, 10,80 A. QDG com 10 m e QDS com 30 m, origem em BT → metas de 0,25% e 0,75%. Ciclo entre quadros → `ordemDosQuadros` null e projeto com erro. Projeto novo e vazio → sem `NaN`, `atende` falso. 80 circuitos: `calcularProjeto` em menos de 100 ms.

- [ ] Testes, código, `npm test`, `npm run build`, commit "Calcula quadros, alimentadores e queda acumulada"

---

### Task 4: gravação, arquivo versão 3 e backup

**Arquivos:** `src/estudos/{tipos,validacao,arquivo,estudos,emissao}.ts`, criar `src/estudos/modulos.ts`; testes ao lado.

**Produz:**
```ts
type EstudoBase = { /* os campos comuns de hoje, de id a versaoApp, e textos */ };
type EstudoQueda = EstudoBase & { modulo: 'queda-tensao'; cenarios: Cenario[]; emissoes: Emissao[] };
type EmissaoQuadros = Omit<Emissao, 'resultados'> & { atende: boolean; demandaKva: number;
  resultados: { alvoId: string; nome: string; secao: number; in: number; ib: number; iz: number; quedaAcumuladaPct: number; atende: boolean }[] };
type EstudoQuadros = EstudoBase & { modulo: 'quadros'; projeto: Projeto; rascunhos: Record<string, Record<string, string>>; emissoes: EmissaoQuadros[] };
type Estudo = EstudoQueda | EstudoQuadros;
function novoEstudo(): EstudoQueda;
function novoEstudoQuadros(cabos: Cabo[]): EstudoQuadros;
```
- `modulos.ts` registra, por módulo, leitor, problema legível, versão mínima do arquivo e divergências desde a última emissão. As camadas comuns consultam o registro e não testam `modulo` diretamente.
- `rascunhos[alvoId]` guarda o texto de campos numéricos ainda inválidos, para nada digitado se perder.
- Arquivo e backup com algum estudo de quadros saem na versão 3; os demais, na mesma versão de hoje.
- Leitor do projeto: ids únicos entre quadros, circuitos e cargas; `quadroId` e `paiId` existentes; sem ciclo; ao menos um quadro. Violação: arquivo danificado.
- **Resolver as pendências da entrega 1:** (a) "Substituir" na importação passa pela mesma guarda de `salvarEstudo`: estudo local gravado por versão mais nova não é sobrescrito, e a mensagem diz qual; (b) um estudo ilegível não bloqueia o backup dos outros: o backup sai, e o app mostra antes a lista dos que ficaram de fora e pede confirmação.
- Teste com uma cópia de `lerArquivo` da entrega 1 (`git show etapa-1a:src/estudos/arquivo.ts`), sem gravá-la no repositório: o arquivo v3 precisa ser recusado com pedido de atualização. Registre a evidência no relatório.
- Estudos de `src/testes/etapa0.json` e v2: ida e volta idêntica.

- [ ] Testes, código, `npm test`, `npm run build`, commit "Grava projetos de quadros e protege importação e backup"

---

### Task 5: telas de quadros e demanda

**Arquivos:** criar `src/telas/quadros/` (`Projeto.tsx`, `Demanda.tsx`, `Quadros.tsx`, `TabelaCircuitos.tsx`, `DetalheTrecho.tsx`, `Pendencias.tsx`, `useProjeto.ts`); mudar `App.tsx`, `ListaEstudos.tsx`, `estilos.css`; testes ao lado e um teste em `e2e/`.

- "Novo estudo" passa a oferecer "Queda de tensão" e "Quadros e demanda". A lista mostra o tipo de cada estudo.
- Notebook: abas "Cargas e demanda", "Quadros", "Verificações" e "Relatório" (a última entra na tarefa 7).
- **Cargas e demanda:** dados da instalação (tensões 220/127 e 380/220 prontas ou livres, origem, atividade, queda inicial), relação de carga consolidada a partir dos circuitos, lista "a distribuir" com o comando de mover a carga para um circuito, e tabela de parcelas com fator da tabela, fator usado e motivo. Alterar o fator exige o motivo; "Voltar ao da tabela" desfaz; `tabelaMudou` aparece como aviso.
- **Quadros:** árvore com demanda, disjuntor, queda e situação; dados do quadro e do alimentador; tabela dos circuitos (número, nome, uso, cargas, W, FP, fases, Ib, eletroduto, seção, disjuntor, neutro, terra, queda, acumulada, situação) com adicionar, duplicar, excluir e reordenar. O detalhe reaproveita os campos de instalação e o seletor de cabo atuais e mostra o cálculo passo a passo.
- Seção e disjuntor: "Automática (10 mm²)" ou um valor fixado. Quando o fixado não atende, mostra o motivo e "Usar 10 mm² e 20 A".
- Neutro reduzido: só aparece em trifásico acima de 25 mm², com as três condições escritas com palavras próprias e uma caixa para cada uma.
- `desprezarLeves`: caixa desligada, com o alerta de que deixa de valer se a carga crescer.
- Excluir quadro: diálogo com o número de circuitos e quadros que vão junto. O último quadro não pode ser excluído.
- **Verificações:** todas as pendências e avisos, com atalho ao trecho, e a lista do que o app não verifica.
- **Celular:** consulta de demanda, quadros, circuitos e pendências, com o texto "A edição é feita no notebook".
- Trocar a família do cabo atualiza `projeto.cabos` com a cópia do catálogo e retira as famílias sem uso.
- Mesmo salvamento automático, aviso de falha e troca de estudo que hoje. Teclado e rótulos acessíveis em todos os campos.
- Teste no Chrome: criar projeto, dois quadros, três circuitos, fixar 2,5 mm² no caso dos 15 circuitos, ver NÃO ATENDE, aceitar a sugestão, recarregar e conferir que tudo voltou.

- [ ] Testes, código, `npm test`, `npm run build`, e2e, commit "Telas de quadros e demanda"

---

### Task 6: colar do Excel e sugestão de fases

**Arquivos:** criar `src/modulos/quadros/colar.ts`, `src/telas/quadros/Colar.tsx`, `src/telas/quadros/Fases.tsx`; testes.

**Produz:**
```ts
type LinhaColada = { linha: number; ok: true; circuito: Omit<Circuito, 'id' | 'quadroId'> } | { linha: number; ok: false; motivo: string };
function lerColagem(texto: string, modelo: Circuito): LinhaColada[]; // separado por tabulação
```
- Colunas, nesta ordem: número, descrição, uso (I ou F), tipo de carga, quantidade, potência (W), FP, fases (A, AB, ABC), eletroduto, comprimento (m). A tela mostra o modelo e um botão que copia o cabeçalho. Cabeçalho colado é ignorado; colunas finais ausentes ficam por preencher.
- Números pelas regras de `lerNumero`: "1.250" é ambíguo e recusado com o motivo.
- Prévia com as linhas boas e as recusadas. "Adicionar N circuitos" grava só as boas, acrescentando ao quadro, com "Desfazer" até a próxima edição.
- **Fases:** corrente em cada fase por quadro, desequilíbrio e "Sugerir fases": mostra antes e depois e só aplica com confirmação.

- [ ] Testes, código, `npm test`, `npm run build`, commit "Cola circuitos do Excel e sugere fases"

---

### Task 7: relatório Word

**Arquivos:** criar `src/modulos/quadros/relatorio.ts`, `src/telas/quadros/RelatorioQuadros.tsx`; ampliar `src/relatorio/modelo.ts` com seção em página deitada; testes.

- Estrutura e emissão de revisões iguais às do relatório atual. Miolo: dados da instalação; relação de carga; demanda por parcela com fator da tabela, fator usado e motivo; árvore de quadros; uma tabela por quadro em página deitada; correntes por fase; quedas acumuladas; pendências e avisos; memória de cálculo.
- Memória passo a passo dos alimentadores e de um circuito de cada tipo (uso, número de fases e método), o de maior Ib. "Memória completa" é opcional e avisa que o documento fica longo.
- Projeto com pendências: gera, com a situação "NÃO ATENDE" ou "COM PENDÊNCIAS" no resumo e na conclusão sugerida; nunca "atende".
- Conclusão sugerida termina com o que não foi verificado (constante da tarefa 2 e, ainda, partida de motores, eletroduto, harmônicas e categoria de atendimento).
- Fator alterado pelo usuário aparece com o motivo. Seção ou disjuntor fixado aparece como "fixado".
- Versão do app: 0.3.0.
- Teste: gerar um projeto fictício de 3 quadros e 40 circuitos, abrir o `.docx` com o leitor de `src/testes/word.ts` e conferir tabelas, orientação e textos.

- [ ] Testes, código, `npm test`, `npm run build`, commit "Relatório Word dos quadros"
