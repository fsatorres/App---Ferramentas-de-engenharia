# Etapa 0 (base e queda de tensão): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development ou superpowers:executing-plans, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** app web instalável que calcula queda de tensão em BT, guarda estudos, troca-os por arquivo e emite o relatório em Word.

**Arquitetura:** funções puras de cálculo devolvem resultado e passos; a tela e o Word só apresentam esses passos. Catálogo e estudos ficam no IndexedDB do aparelho. Não há servidor.

**Tecnologias:** TypeScript 6, React 19, Vite 8, vite-plugin-pwa 2, Dexie 4 (IndexedDB), docx 9, Vitest 5, fake-indexeddb, Testing Library, Playwright 1.66.

**Projeto de referência:** [projeto-etapa-0.md](projeto-etapa-0.md)

## Regras gerais
- Código em `app-ferramentas/`, com repositório git próprio. Todos os caminhos abaixo partem dessa pasta.
- Interface, relatório e mensagens em português; números no formato brasileiro. Arredondar só na exibição.
- Unidades internas: V, A, W, m, Ω/km, °C, mm². `fp`, `rendimento` são frações de 0 a 1; `limitePct` e `quedaPct` são percentuais.
- Nenhuma tabela ou limite de norma no código ou no app publicado. Dados de teste levam a fonte `"EXEMPLO FICTÍCIO"`.
- Nenhum dado de estudo sai do aparelho sem ação do usuário. Sem fontes, scripts ou telemetria externos.
- Teste antes do código. Cada tarefa termina com `npm test` e `npm run build` sem erros e um commit.

## Pontos de atenção
1. Decimal digitado com vírgula ("2,5") ou milhar ("1.250,5"): lido corretamente; texto ambíguo é recusado (tarefa 1).
2. Carga capacitiva que eleva a tensão: mostra "elevação", compara o módulo com o limite e não inventa comprimento máximo (tarefa 2).
3. CSV do Excel brasileiro (`;`, vírgula decimal, BOM, linha com erro): importa ou aponta a linha, sem importação parcial (tarefa 3).
4. Arquivo de estudo de versão mais nova ou corrompido: recusado sem alterar os dados (tarefa 4).
5. Nome de cliente com acentos, `&`, `<` ou `/`: Word abre e o nome do arquivo é válido (tarefa 6).

## Estrutura
| Caminho | Responsabilidade |
|---|---|
| `src/nucleo/numeros.ts` | Ler e formatar números |
| `src/nucleo/tipos.ts` | Tipos comuns a todos os módulos |
| `src/modulos/queda-tensao/calculo.ts` | Cálculo e passos |
| `src/modulos/queda-tensao/relatorio.ts` | Miolo do relatório do módulo |
| `src/catalogo/` | Cabos e importação CSV |
| `src/estudos/` | Banco, arquivo e backup |
| `src/relatorio/` | Modelo Word comum e gráfico |
| `src/telas/` | Componentes React |
| `e2e/` | Testes no navegador |

---

### Task 1: projeto e números

**Arquivos:** criar a configuração do Vite, `src/main.tsx`, `src/telas/App.tsx`, `src/nucleo/numeros.ts`; teste `src/nucleo/numeros.test.ts`.

**Produz:** `lerNumero(texto: string): number | null`; `formatar(valor: number, casas: number): string`; `paraCampo(valor: number): string` (sem perda, vírgula decimal, sem milhar, para campos e CSV).

- [ ] Criar o projeto React + TypeScript com `strict`, scripts `dev`, `build` (com checagem de tipos), `test` (`vitest run`) e `e2e`; `git init`.
- [ ] Escrever o teste e confirmar que falha:
```ts
test.each([["2,5",2.5],["1.250,5",1250.5],["2.5",2.5],["-3",-3],[" 80 ",80]])("lê %s",(t,v)=>expect(lerNumero(t)).toBe(v));
test.each(["","abc","1,2,3","1.250","2,5 m"])("recusa %s",t=>expect(lerNumero(t)).toBeNull());
test("formata",()=>expect(formatar(1250.456,2)).toBe("1.250,46"));
```
- [ ] Implementar. `"1.250"` é ambíguo (1,25 ou 1250), por isso é recusado; a tela pede "1250" ou "1,25".  `"0.125"` não é ambíguo e é aceito. `lerNumero(paraCampo(x))` devolve sempre `x`.
- [ ] `npm test` passa, `npm run build` conclui, commit.

### Task 2: cálculo da queda de tensão

**Arquivos:** criar `src/nucleo/tipos.ts`, `src/modulos/queda-tensao/calculo.ts`; teste `calculo.test.ts` ao lado.

**Produz:**
```ts
// tipos.ts
type Passo = { titulo: string; formula: string; substituicao: string; valor: number; unidade: string; referencia?: string };
type Erro = { campo: string; mensagem: string };
type Cabo = { id: string; nome: string; origem: string; material: "cobre"|"aluminio"; isolacao: string; arranjo: string;
  secao: number; r: number; tempRef: number; x: number; fonte: string };
// calculo.ts
type Sistema = "cc"|"mono"|"bi"|"tri";
type Entrada = { sistema: Sistema; tensao: number; carga: {tipo:"corrente"; a:number} | {tipo:"potencia"; w:number; rendimento:number};
  fp: number; natureza: "indutiva"|"capacitiva"; comprimento: number; cabo: Cabo; condutoresPorFase: number;
  tempCondutor: number; limitePct: number; limiteReferencia: string };
type Resultado = { corrente: number; rCorrigido: number; quedaV: number; quedaPct: number; tensaoCarga: number;
  atende: boolean; comprimentoMax: number | null; passos: Passo[] };
calcular(e: Entrada): { ok: true; resultado: Resultado } | { ok: false; erros: Erro[] };
menorSecao(e: Entrada, catalogo: Cabo[]): Cabo | null;
curva(e: Entrada, pontos?: number): { comprimento: number; quedaPct: number }[];
```

Regras que a assinatura não mostra:
- R corrigido = R · [1 + α(θ − 20)] / [1 + α(θref − 20)], com α = 0,00393 (cobre) e 0,00403 (alumínio). X não é corrigido. R e X são divididos por `condutoresPorFase`.
- Corrente por potência: P/(V·η) em CC; P/(V·fp·η) em mono e bi; P/(√3·V·fp·η) em tri. `w` é a potência útil na saída.
- CC ignora `fp`, `natureza` e X.
- `atende` compara |quedaPct| com o limite; igual ao limite atende. `comprimentoMax` é `null` se a queda não for positiva.
- `menorSecao` só considera cabos com mesma origem, material, isolação e arranjo.
- `curva` vai de 0 ao comprimento informado; padrão de 21 pontos.
- Inválidos, com `campo` igual ao nome da propriedade: não finito; tensão, carga, comprimento, seção, R ou limite ≤ 0; X < 0; `fp` ou rendimento fora de (0, 1]; condutores não inteiro ou < 1; tensão acima de 1000 V em CA ou 1500 V em CC. Todos os erros são devolvidos juntos.

- [ ] Escrever os testes e confirmar que falham. Cabo fictício com `tempRef` igual a `tempCondutor`, salvo nos testes de temperatura; 1 condutor por fase; limite de 4%:

| Caso | Entrada | Esperado |
|---|---|---|
| Tri | 380 V, 80 A, 60 m, R 0,9, X 0,08, fp 0,9 ind. | 7,02413 V; 1,84845%; carga 372,97587 V; máx. 129,838 m |
| Mono | 220 V, 20 A, 30 m, R 7,4, X 0,1, fp 1 | 8,88 V; 4,03636%; não atende |
| Bi | 220 V, 30 A, 50 m, R 1,5, X 0,1, fp 0,8 ind. | 3,78 V; 1,71818% |
| CC | 48 V, 10 A, 10 m, R 4 | 0,8 V; 1,66667% |
| Capacitiva | Tri 380 V, 80 A, 60 m, R 0,1, X 0,3, fp 0,2 cap. | −2,27748 V; `comprimentoMax` nulo |
| Potência | Tri 380 V, 10 kW, fp 0,9, η 0,92 | 18,34955 A |
| Temperatura | R 1 a 20 °C, condutor a 70 °C | cobre 1,1965; alumínio 1,2015 |
| Paralelo | Caso tri com 2 condutores | metade da queda |

- [ ] Testar também: tensão 0 e comprimento 0 devolvem dois erros; queda exatamente no limite atende; `menorSecao` ignora outro material e devolve `null` se nenhum atende; o último ponto de `curva` coincide com `quedaPct`; o valor do passo "Queda de tensão" é idêntico a `quedaV`.
- [ ] Implementar; testes passam com tolerância de 1e-4; commit.

### Task 3: catálogo de cabos

**Arquivos:** criar `src/estudos/banco.ts`, `src/catalogo/csv.ts`, `src/catalogo/catalogo.ts`; testes ao lado dos dois últimos.

**Consome:** `Cabo`, `lerNumero`.
**Produz:** `banco` (Dexie, tabelas `cabos`, `estudos`, `config`); `lerCsv(texto): {ok:true; cabos:Cabo[]} | {ok:false; erros:{linha:number; mensagem:string}[]}`; `gerarCsv(cabos): string`; `listarCabos()`, `salvarCabo(c)`, `excluirCabo(id)`, `importarCabos(cabos)`, assíncronas.

Cabeçalho, separado por `;`: `nome;origem;material;isolacao;arranjo;secao_mm2;r_ohm_km;temp_ref_c;x_ohm_km;fonte`. Todos obrigatórios. Importar substitui cabos com iguais origem, material, isolação, arranjo e seção, mantendo o `id`.

- [ ] Escrever testes e confirmar que falham: CSV com BOM, CRLF, vírgula decimal e "alumínio" com acento é lido; R inválido na linha 3 devolve `linha: 3` e nada é gravado; coluna ausente é nomeada no erro; campo entre aspas contendo `;` é preservado; `lerCsv(gerarCsv(x))` preserva os dados; reimportar não duplica.
- [ ] Implementar, gravando em uma única transação; testes passam; commit.

### Task 4: estudos, arquivos e backup

**Arquivos:** criar `src/estudos/tipos.ts`, `estudos.ts`, `arquivo.ts`; testes ao lado.

**Consome:** `banco`, `Entrada`, `calcular`.
**Produz:**
```ts
type Cenario = { id: string; nome: string; entrada: Entrada | null; rascunho: Record<string,string> | null };
// entrada contém cópia do cabo; com formulário incompleto, entrada é null e rascunho guarda o texto dos campos
type Perfil = { responsavel: string; registro: string; logotipo: string | null };  // logotipo: PNG ou JPEG em data URL
type Emissao = { revisao: string; data: string; descricao: string; versaoApp: string; resultados: {cenarioId:string; quedaPct:number}[] };
type Estudo = { id: string; modulo: "queda-tensao"; nome: string; cliente: string; local: string; responsavel: string; registro: string;
  art: string; revisao: string; criadoEm: string; alteradoEm: string; versaoApp: string; cenarios: Cenario[];
  textos: { objetivo: string; conclusao: string }; emissoes: Emissao[] };
novoEstudo(): Estudo; salvarEstudo(e); listarEstudos(); abrirEstudo(id); excluirEstudo(id);
divergencias(e: Estudo): string[];                       // ids de cenários que diferem da última emissão
exportarEstudo(e: Estudo): string; exportarBackup(): Promise<string>;
lerArquivo(texto: string): {ok:true; conteudo: Conteudo} | {ok:false; mensagem: string};
importar(c: Conteudo, conflito: "substituir"|"manter-ambos"): Promise<void>;
backupPendente(agora: Date): Promise<boolean>;
```
Formato: JSON `{ formato: "ferramentas-eng", versao: 1, tipo: "estudo"|"backup", ... }`; `Conteudo` é a união dos dois tipos. Backup inclui estudos, cabos e configurações. Extensão `.fengs.json`.

Ao importar backup, "substituir" sobrescreve estudos, cabos e perfil coincidentes; "manter-ambos" duplica só os estudos coincidentes e preserva cabos e perfil locais. `versaoApp` vem do `package.json` via `define` do Vite, exposta em `src/nucleo/versao.ts`. `divergencias` ignora cenários sem entrada.

- [ ] Escrever testes e confirmar que falham: exportar, limpar o banco e importar devolve estudo idêntico; "manter-ambos" cria novo `id` e acrescenta " (cópia)"; `versao: 2`, JSON truncado e entrada com tensão em texto são recusados e o banco fica igual; editar um cabo do catálogo não muda o estudo; `divergencias` aponta diferença maior que 1e-9; quinto cenário é recusado; cenário com rascunho incompleto é salvo e reaberto sem perda; backup pendente após 30 dias, contados do último ou, sem nenhum, do primeiro estudo.
- [ ] Implementar com validação completa antes da transação; testes passam; commit.

### Task 5: telas

**Arquivos:** criar em `src/telas/`: `FormularioQueda.tsx`, `ResultadoQueda.tsx`, `GraficoQueda.tsx`, `ListaEstudos.tsx`, `Catalogo.tsx`, `Configuracoes.tsx`, `estilos.css`; modificar `App.tsx`; testes de componente ao lado; `e2e/simulacao.spec.ts`.

**Consome:** funções das tarefas 1 a 4.
**Produz:** `GraficoQueda({series, limitePct})`, em SVG; `Configuracoes` grava `perfil` (`responsavel`, `registro`, `logotipo`) em `config`.

Decisões:
- Abaixo de 900 px, uma coluna, sem cenários e sem botão do Word; a partir de 900 px, três colunas, conforme o projeto.
- Padrões visíveis: tri, 380 V, fp 0,92 indutivo, 70 °C, 1 condutor. O limite começa vazio e é obrigatório, pois vem da norma do usuário.
- Sem catálogo, o formulário aceita R, X e temperatura de referência digitados.
- Formulário incompleto também é salvo, em `rascunho`. Excluir estudo ou cabo pede confirmação.
- Playwright usa o Chrome instalado (`channel: "chrome"`), sem baixar navegadores.
- Salvamento automático 500 ms após a última alteração, com indicação "Salvo"; falha ao gravar mostra aviso persistente.
- "Enviar" usa o compartilhamento do aparelho e, se indisponível, baixa o arquivo. Conflito na importação pergunta antes.
- Na primeira gravação, pedir armazenamento persistente ao navegador.
- Aviso fixo junto à seção mínima: "Atende somente ao critério de queda de tensão. Verifique ampacidade e proteção."
- ATENDE e NÃO ATENDE sempre em texto, não só em cor.

- [ ] Escrever testes de componente e confirmar que falham: caso tri mostra "1,85%" e "ATENDE"; apagar a distância remove o resultado e mostra o erro no campo; carga capacitiva mostra "Elevação"; o aviso da seção mínima aparece; divergência com a emissão mostra aviso.
- [ ] Escrever o teste no navegador em 375×812 e 1366×768: preencher, recarregar a página e encontrar o estudo salvo; nos dois tamanhos, o mesmo estudo mostra valores iguais; sem rolagem horizontal no celular.
- [ ] Implementar; `npm test` e `npm run e2e` passam; conferir capturas das duas telas; commit.

### Task 6: relatório em Word

**Arquivos:** criar `src/relatorio/modelo.ts`, `src/relatorio/grafico.ts`, `src/modulos/queda-tensao/relatorio.ts`; testes ao lado; modificar a tela para incluir "Gerar Word".

**Consome:** `Estudo`, `Passo`, `calcular`, `curva`, `GraficoQueda`.
**Produz:**
```ts
type ConteudoRelatorio = { titulo: string; objetivo: string; normas: string[]; premissas: string[]; dados: Tabela[];
  memoria: {titulo:string; passos:Passo[]; verificacao:string}[]; resultados: Tabela[]; graficos: {legenda:string; png:Uint8Array}[];
  conclusao: string; anexos: Tabela[] };
type Tabela = { titulo: string; colunas: string[]; linhas: string[][] };
montarConteudo(e: Estudo, graficos: ConteudoRelatorio["graficos"]): ConteudoRelatorio;   // específico do módulo
gerarWord(c: ConteudoRelatorio, e: Estudo, perfil: Perfil): Promise<Blob>;               // comum a todos
svgParaPng(svg: string, largura: number): Promise<Uint8Array>;
nomeArquivo(e: Estudo): string;                                                          // "<nome>_R00.docx"
```
Ordem, rodapé e campos seguem o projeto. A4, margens de 2,5 cm, fonte Calibri, tons de cinza. Fórmula e substituição são equações nativas; gráfico com 2000 px de largura. Vazios saem como `[preencher]` com realce amarelo. O sumário é um campo do Word.

Rascunho da conclusão, por cenário: "No cenário {nome}, a queda de tensão calculada é de {x}%, {inferior ou igual|superior} ao limite adotado de {y}%." Elevação troca "queda" por "elevação". Depois vem o aviso da tarefa 5. `textos.conclusao` vazio significa usar o rascunho gerado; texto já editado pelo usuário nunca é sobrescrito. Cenário sem entrada válida bloqueia a emissão, com aviso que o nomeia.

Emitir pede a descrição da revisão, grava `Emissao` e então baixa o arquivo. Se a geração falhar, nada é gravado. Reemitir a mesma revisão exige confirmação e substitui o registro.

- [ ] Escrever testes e confirmar que falham, abrindo o `.docx` como zip: as 7 seções estão em ordem com estilo de título; há `m:oMath`, `w:tbl` e campo de sumário; ART vazia gera `[preencher]`; cliente `Açúcar & Cia <MS>` aparece íntegro; `nomeArquivo` troca `\ / : * ? " < > |` por `-`; o valor da queda no Word é o de `calcular`; falha simulada não grava emissão.
- [ ] Implementar; testes passam.
- [ ] Gerar um relatório com 4 cenários, abrir no Word, conferir ausência de erros, editar uma equação e revisar cada página visualmente; commit.

### Task 7: instalação e uso sem internet

**Arquivos:** modificar `vite.config.ts`; criar ícones em `public/`, `src/telas/AvisoAtualizacao.tsx`, `e2e/offline.spec.ts`.

- [ ] Escrever o teste sobre a versão compilada (`vite preview`) e confirmar que falha: abrir uma vez, cortar a rede, recarregar, calcular o caso tri e baixar um `.docx` válido.
- [ ] Configurar manifesto (nome "Ferramentas de Engenharia", `display: standalone`, pt-BR) e cache de todos os arquivos do app. Versão nova é aplicada só quando o usuário tocar em "Atualizar".
- [ ] `npm run e2e` passa; nenhuma requisição a outro domínio; commit.

### Task 8: validação com dados reais

**Arquivos:** criar `src/modulos/queda-tensao/validacao.test.ts` e `LEIA-ME.md` (uso, formato CSV, backup, como acrescentar um módulo).

Depende do usuário: tabela de R e X, limites da NBR 5410, um exemplo resolvido, logotipo e dados profissionais. Sem esses itens, as tarefas 1 a 7 ficam prontas, mas a etapa 0 **não** é dada como validada.

- [ ] Transformar o exemplo do usuário em teste, com margem de 0,1%, sem copiar tabelas da norma para o repositório.
- [ ] Emitir o relatório desse exemplo com o logotipo e obter a aprovação do layout.
- [ ] Escolher a hospedagem HTTPS com o usuário; publicar só com autorização expressa.
- [ ] Instalar no celular, repetir o exemplo, enviar o arquivo ao notebook e conferir valores idênticos; commit.

## Cobertura
| Critério de aceite | Tarefa |
|---|---|
| 1. Exemplos resolvidos | 2 e 8 |
| 2. Mesmos valores nos dois aparelhos | 5 e 8 |
| 3. Funciona sem internet | 7 |
| 4. Exportar e importar completo | 4 |
| 5. Word abre e é editável | 6 |
| 6. Layout aprovado | 8 |
