# Etapa 1, entrega 1 (ampacidade, cabos carregados, botão do Word): plano de construção

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development, tarefa a tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** o cálculo de queda de tensão passa a verificar também a ampacidade pela NBR 5410:2004 e a indicar a seção mínima pelos dois critérios.

**Arquitetura:** `src/modulos/ampacidade/` tem tabelas e função pura. `Entrada` ganha o campo opcional `instalacao`; sem ele, tudo funciona como hoje. Tela e Word só apresentam os passos.

**Tecnologias:** as já instaladas (TypeScript 6, React 19, Vite 8, Dexie 4, docx 9, Vitest 5, Playwright). Nenhuma dependência nova.

**Projeto de referência:** [projeto-etapa-1a.md](projeto-etapa-1a.md)

## Regras gerais
- Caminhos a partir de `app-ferramentas/`. Interface e mensagens em português; números no formato brasileiro; arredondar só na exibição.
- Unidades internas: A, V, W, m, mm², °C, K·m/W.
- Valores numéricos de norma podem ficar no código, com a tabela citada. **O texto das descrições da Tabela 33 da ABNT nunca entra no código, nos testes, nas capturas ou nos commits**: use rótulos curtos com palavras próprias. Nenhum PDF, imagem ou trecho da norma no repositório.
- Fora da faixa da tabela: recusar com mensagem. Entre duas linhas: o lado mais seguro, sem interpolar.
- Estudos, backups e arquivos da etapa 0 abrem sem mudança de resultado nem de texto no Word.
- Os textos de aviso atuais valem quando não há instalação informada.
- Teste antes do código. Cada tarefa termina com `npm test` e `npm run build` sem erros e um commit. Não enviar ao GitHub.

## Pontos de atenção
1. Estudo antigo, sem `instalacao`: mesmo resultado, mesma situação e mesmo Word (tarefas 3 e 5).
2. App da etapa 0 recebe um arquivo novo com ampacidade: precisa recusar pedindo atualização, não descartar o campo em silêncio (tarefa 3).
3. Quem já importou ou editou cabos: nada duplicado nem sobrescrito; cabo de fábrica excluído não volta (tarefa 2).
4. Trocar o método ou o tipo de cabo com um agrupamento que deixa de valer: o app corrige a opção ou aponta o erro, nunca calcula com fator de outra tabela (tarefas 1 e 4).
5. Ampacidade não atende e queda atende (ou o contrário): a situação geral é NÃO ATENDE, na tela, na lista e no Word (tarefas 3 a 5).

---

### Task 1: tabelas da NBR 5410 e cálculo da ampacidade

**Arquivos:** criar `src/modulos/ampacidade/tabelas.ts`, `metodos.ts`, `calculo.ts` e testes ao lado.

**Fontes, só para leitura** (em `C:\Users\Administrador\AppData\Local\Temp\claude\s\560917901135\scratchpad\ref`): `img\t33_1..6.png` (Tabela 33), `img\t36_1..12.png` (Tabelas 36 a 46), os PDFs correspondentes. Guia Prysmian em `..\pdf\Guia_de_Dimensionamento-Baixa_Tensao_Rev9.pdf`: p. 7 (métodos), 9 a 13 (capacidades), 15 (solo), 16 a 18 (agrupamento enterrado). Extraia os números por programa e confira com a imagem; o texto do PDF desalinha a coluna das seções.

**Produz:**
```ts
// metodos.ts
type TipoCabo = 'isolado' | 'unipolar' | 'multipolar';
type Referencia = 'A1' | 'A2' | 'B1' | 'B2' | 'C' | 'D' | 'E' | 'F' | 'G';
type Metodo = { id: string; numero: string; rotulo: string; condicao?: string; referencia: Partial<Record<TipoCabo, Referencia>> };
const METODOS: Metodo[];
// calculo.ts
type Agrupamento = 'feixe' | 'camada-parede' | 'camada-teto' | 'bandeja-perfurada' | 'leito' | 'eletrodutos-enterrados' | 'diretamente-enterrados';
type Instalacao = {
  metodo: string; tipoCabo: TipoCabo; classe: 70 | 90; condutoresCarregados: 2 | 3 | 4;
  disposicao?: 'trifolio' | 'plano' | 'horizontal' | 'vertical'; // só nos métodos F (3 condutores) e G
  agrupamento: Agrupamento; circuitos: number;
  distancia?: 'nula' | 'diametro' | '0,125' | '0,25' | '0,5' | '1,0'; // só nos dois agrupamentos enterrados
  temperatura: number; // do ar ou, no método D, do solo
  resistividadeSolo?: number; // só no método D
};
type ResultadoAmpacidade = { referencia: Referencia; iTabela: number; fatores: { nome: string; valor: number; tabela: string }[]; iz: number; avisos: string[]; passos: Passo[] };
function calcularAmpacidade(i: Instalacao, cabo: { material: 'cobre' | 'aluminio'; secao: number }, condutoresPorFase: number): { ok: true; resultado: ResultadoAmpacidade } | { ok: false; erros: Erro[] };
function agrupamentosDoMetodo(metodo: string, tipo: TipoCabo): Agrupamento[]; // vazio se a combinação não existe
function classeDaIsolacao(isolacao: string): 70 | 90 | null; // PVC, LSHF/A: 70; EPR, HEPR, XLPE: 90
function sugerirTipo(cabo: Cabo): TipoCabo | null;
```
**Regras:**
- `id` é o número da Tabela 33; onde a referência depende de V/De (21, 22, 24, 26, 41), há duas entradas (`21-1`, `21-2`) com `condicao`. Os números 31A/32A, 72A, 75A e 61A são entradas próprias. O método 28 do guia não está na Tabela 33: não incluir. A Tabela 33 vale sobre o guia se divergirem; registre a divergência no relatório da tarefa.
- Em 18 (sobre isoladores), só condutor isolado e unipolar.
- Agrupamentos por método: referências A e B: `feixe`. 11 e 12: `feixe`, `camada-parede`. 11A e 11B: `feixe`, `camada-teto`, e com 1 circuito o fator é 0,95 nas duas opções. 52 e 53: `feixe` (embutidos, Tabela 42 linha 1). 61 e 61A: `feixe` (vários circuitos no mesmo eletroduto, linha 1), `eletrodutos-enterrados`. 63: `diretamente-enterrados`. 13: `feixe`, `bandeja-perfurada`. 14 e 16: `feixe`, `leito`. 15 e 17: `feixe`. 18 (G): `feixe` apenas com 1 circuito e 1 condutor por fase; mais que isso é recusado, porque a norma não dá fator.
- `circuitos` é o total agrupado, incluindo este; inteiro a partir de 1. A Tabela 42 com 1 circuito é aplicada (camada no teto dá 0,95). Tabelas 44 e 45 com 1 circuito: fator 1.
- Tabelas 44 e 45: de 2 a 6 circuitos, norma; de 7 a 20, guia (IEC 60364-5-52:2009), limitado ao valor da norma para 6 circuitos na mesma distância, com aviso em `avisos`. Acrescentar um circuito nunca aumenta a capacidade. Sem linha para o número: a linha seguinte. Acima de 20: recusar. Tabela 45: multipolar usa a primeira parte; isolado e unipolar, a segunda. Distâncias válidas: Tabela 44: nula, diametro, 0,125, 0,25, 0,5; Tabela 45: nula, 0,25, 0,5, 1,0.
- `circuitos` menor que condutores por fase: calcula, com aviso de que cada conjunto em paralelo conta como um circuito.
- Temperatura (Tabela 40): 30 °C no ar e 20 °C no solo dão 1,00. Entre linhas, a temperatura maior seguinte. Abaixo de 10 °C, o fator de 10 °C. Acima da última linha da classe: recusar.
- Solo (Tabela 41): 2,5 dá 1,00. Entre colunas, a resistividade maior seguinte; abaixo de 1, o fator de 1; acima de 3, recusar. Para o método 63 com mais de 2,5, usar 0,90 (guia, p. 15, mais seguro que o 0,96 da norma, que é para eletrodutos), com aviso.
- 4 condutores carregados: coluna de 3 com fator 0,86 (6.2.5.6.1). No método G, a coluna é a de 3 condutores também para 2 carregados, com aviso.
- Iz = Itabela × fatores × condutores por fase. O passo final cita `ABNT NBR 5410:2004` e as tabelas usadas. Um passo por fator diferente de 1; fatores iguais a 1 entram na fórmula final como 1,00.
- `sugerirTipo`: arranjo que começa com "cabo bipolar" ou "cabo tripolar": multipolar; origens Superastic (todas), Afumex Green, Corfio BWF e Corfitox: isolado; demais origens "Prysmian" ou "Corfio": unipolar; outras: null.

- [ ] Escrever os testes e confirmar que falham:
```ts
const base = { metodo:'7', tipoCabo:'isolado', classe:70, condutoresCarregados:2, agrupamento:'feixe', circuitos:1, temperatura:30 } as const;
iz(base, 2.5) === 24;  iz({...base,circuitos:15},2.5) ≈ 10.8;  iz({...base,circuitos:15},6) ≈ 18.45;  iz({...base,circuitos:15},10) ≈ 25.65;
iz({...base,condutoresCarregados:3,circuitos:3,temperatura:35},16) ≈ 44.744;
iz({metodo:'61A',tipoCabo:'unipolar',classe:90,condutoresCarregados:3,agrupamento:'eletrodutos-enterrados',circuitos:3,distancia:'nula',temperatura:20,resistividadeSolo:2.5},35) ≈ 85.4;
iz({metodo:'7',tipoCabo:'unipolar',classe:90,condutoresCarregados:4,agrupamento:'feixe',circuitos:1,temperatura:30},70) ≈ 190.92;
// 32 °C usa a linha de 35 °C; PVC a 65 °C, 21 circuitos enterrados, isolado no método 61A, seção 3 mm² e alumínio 10 mm²: recusados
```
- [ ] Testes de integridade: cada coluna das Tabelas 36 a 39 é crescente com a seção; 2 condutores ≥ 3 condutores; amostras fixas de cada coluna (menor e maior seção, cobre e alumínio); todo método tem referência coerente com `agrupamentosDoMetodo`.
- [ ] Implementar. `npm test`, `npm run build`, commit. No relatório: lista de métodos com referência por tipo de cabo, para a revisão conferir com as imagens.

### Task 2: cabos de fábrica

**Arquivos:** criar `src/catalogo/fabrica.ts` e `src/catalogo/dados/cabos-corfio-bt.csv`, `cabos-prysmian-bt.csv` (cópias de `G:\Meu Drive\App - Ferramentas de engenharia\dados`, sem alterar os originais); modificar `src/telas/App.tsx`, `src/telas/Catalogo.tsx`, `useEstudoAberto.ts`, `SeletorCabo.tsx` ou `campos.ts` conforme preciso; testes ao lado e em `e2e/`.

**Produz:** `carregarCabosDeFabrica(): Promise<void>`; `restaurarCabosDeFabrica(): Promise<number>`; `ORIGEM_PADRAO = 'Corfio BWF Flexível 750 V'`.

**Regras:**
- Na abertura, uma vez por versão dos dados (marca em `config`, chave `cabosDeFabrica`): grava os cabos cuja `chaveCabo` ainda não existe, com id estável derivado da chave. Tudo em uma transação, com a marca; duas abas não duplicam. Não altera nenhum cabo existente. Os dados carregam sob demanda, em arquivo separado, e entram no cache offline.
- "Restaurar cabos de fábrica" em "Cabos": devolve os que faltam, não mexe nos editados e informa quantos voltaram.
- Falha ao carregar: aviso; o app continua utilizável e tenta de novo na próxima abertura.
- Estudo novo começa com origem Corfio BWF e arranjo do sistema: trifásico, "3 condutores em trifólio"; monofásico e bifásico, "2 condutores justapostos". Falta só escolher a seção; R, X e temperatura de referência vêm do cabo.
- Trocar o sistema entre trifásico e mono/bifásico troca o arranjo pelo equivalente (os dois acima) da mesma origem, mantendo a seção, se o arranjo atual for um desses dois e o equivalente existir. Senão, nada muda.
- Estudos existentes não mudam.

- [ ] Testes: primeira abertura grava 2366 cabos (ou o total real dos dois CSV, conferido por `lerCsv`); segunda abertura não grava; cabo editado mantém o valor; excluído não volta, e volta com restaurar; catálogo já importado do mesmo CSV não duplica; importar backup da etapa 0 não duplica.
- [ ] Testes de tela: estudo novo calcula depois de escolher só a seção e digitar corrente, comprimento e limite; troca de sistema troca o arranjo. E2E: primeira abertura e uso offline têm os cabos.
- [ ] Implementar. `npm test`, `npm run build`, `npm run e2e`, commit.

### Task 3: ampacidade no cálculo, nos estudos e nos arquivos

**Arquivos:** modificar `src/modulos/queda-tensao/calculo.ts`, `src/estudos/{tipos,validacao,arquivo,estudos,emissao}.ts`; testes ao lado.

**Consome:** `Instalacao`, `calcularAmpacidade` (tarefa 1).

**Produz:** `Entrada.instalacao?: Instalacao`; em `Resultado`: `atendeQueda: boolean`, `ampacidade?: ResultadoAmpacidade & { atende: boolean }`; `atende` passa a ser os dois critérios. `secaoMinima(e: Entrada, catalogo: Cabo[]): { cabo: Cabo | null; porQueda: Cabo | null; porAmpacidade: Cabo | null; criterio: 'queda' | 'ampacidade' | 'ambos' } | undefined` (`undefined` quando a família não está no catálogo). `descricoesMetodos` em `config`: `Record<string, string>` (número da Tabela 33 → texto).

**Regras:**
- Ampacidade atende quando corrente ≤ Iz, com a mesma `TOLERANCIA`. Os passos da ampacidade vêm depois da corrente de projeto e antes da resistência; quando a carga é dada em corrente, eles abrem a memória. O passo de Iz mostra a comparação com a corrente.
- Erros da instalação têm campo `instalacao.<nome>`.
- `secaoMinima` testa cada seção da família; seção sem linha na tabela de ampacidade não atende. Sem `instalacao`, `porAmpacidade` é null e o critério é `queda`. `menorSecao*` continua a existir para o critério de queda.
- `calcular` recusa trifásico com 2 condutores carregados (`instalacao.condutoresCarregados`) e classe 90 em cabo de isolação conhecida de 70 °C (`instalacao.classe`). As escolhas do lado seguro são aceitas.
- `criterio` acompanha a seção encontrada: igual só à da ampacidade, `ampacidade`; igual só à da queda, `queda`; nos demais casos com as duas seções definidas, `ambos`, inclusive quando nenhuma seção atende aos dois.
- Comprimento máximo e curva continuam só pela queda.
- Emissões guardam `iz` e `atende` geral; a divergência avisa quando a ampacidade ou a situação mudar. Emissões antigas sem esses campos não geram aviso novo.
- Arquivos: `versao: 2` quando algum estudo tem `instalacao`, no cenário ou no rascunho, ou `iz` em uma emissão, ou quando o backup tem `descricoesMetodos`; senão, 1. O app lê 1 e 2. `instalacao` é validada campo a campo. As descrições seguem a regra do `ultimoLimite` na importação.

- [ ] Testes: os da etapa 0 passam sem alterar valores esperados; 4000 W, FP 0,92, rendimento 1, 220 V bifásico, 2,5 mm², 15 circuitos: corrente 19,7628 A, Iz 10,8 A, não atende; `secaoMinima` = 10 mm² por ampacidade com comprimento curto e critério `queda` com comprimento longo; ida e volta de arquivo versão 2; arquivo versão 1 sai idêntico ao da etapa 0.
- [ ] Implementar. `npm test`, `npm run build`, commit.

### Task 4: telas

**Arquivos:** criar `src/telas/FormularioInstalacao.tsx`, `src/telas/DescricoesMetodos.tsx`, `src/catalogo/metodosCsv.ts`; modificar `campos.ts`, `FormularioQueda.tsx`, `ResultadoQueda.tsx`, `App.tsx`, `Relatorio.tsx`, `ListaEstudos.tsx`, `Configuracoes.tsx`, `useLargo.ts`, `estilos.css`; testes ao lado e em `e2e/`.

**Regras:**
- `campos.ts` preserva `instalacao` na ida e volta e mapeia os erros `instalacao.*`; escolhas de instalação em rascunho elevam o arquivo para a versão 2.
- Seção mínima com `cabo` null e os dois critérios definidos: "Nenhuma seção desta família atende aos dois critérios."
- Importação de backup esperando os cabos de fábrica: mostrar "Aguardando os cabos de fábrica…". No aviso de cabos que só coincidem no id, não dizer qual dos dois foi alterado.
- Grupo "Instalação" depois de "Cabo", na ordem do esboço do projeto. Primeira opção do método: "Não verificar a ampacidade". Lista: "número – rótulo" e a condição, quando houver. Só aparecem métodos possíveis para o tipo de cabo.
- Abaixo do método: a descrição importada; sem ela, o rótulo. Sempre a referência (ex.: B1).
- Sugestões que o usuário pode trocar: tipo de cabo (`sugerirTipo`), classe (`classeDaIsolacao`; pergunta só se null), condutores carregados (2; trifásico 3), 1 circuito, 30 °C no ar ou 20 °C e 2,5 K·m/W no solo. Uma escolha feita pelo usuário não é desfeita ao mudar outro campo, salvo se ficar impossível; aí volta à sugestão, com aviso.
- Só aparecem campos que valem para a escolha: solo e distância no método D; disposição em F com 3 condutores e em G.
- Em "Eletrodutos enterrados", a ajuda diz que o fator supõe um cabo multipolar, ou um condutor, por eletroduto; com vários circuitos no mesmo eletroduto, escolher "mesmo eletroduto".
- Ajuda em "Circuitos agrupados": conte este circuito e cada conjunto em paralelo; circuitos com corrente até 30% da capacidade podem ficar fora da conta (NBR 5410, 6.2.5.5.2). Aviso se condutores por fase for maior que circuitos agrupados.
- Classe 90 com temperatura do condutor de 70 °C: aviso de que a queda pode ficar subestimada, sem mudar o valor.
- Destaque: queda e situação geral; com instalação, também "Corrente 19,76 A / Capacidade 10,80 A" e a situação de cada critério. Detalhes: "Seção mínima: 10 mm², definida pela ampacidade", com o valor de cada critério e o botão "Usar 10 mm²", que escolhe o cabo.
- Aviso com instalação: "Não verifica proteção, curto-circuito nem seção mínima por tipo de circuito."
- Celular: "Instalação" recolhida, com resumo (método, circuitos, temperatura).
- Word: o que decide é o aparelho, não a largura. Em aparelho com ponteiro fino (`(pointer: fine)`), o relatório aparece em qualquer largura; no toque e estreito, no lugar dele: "O Word é gerado no notebook." O leiaute de duas colunas continua a partir de 900 px.
- Em "Configurações", "Descrições da Tabela 33": importar CSV `numero;descricao` (UTF-8 ou Excel, como em `decodificarCsv`), quantidade carregada e remover (com confirmação). Número desconhecido ou texto vazio: recusa tudo, com as linhas.

- [ ] Testes de tela para cada regra; e2e em 846 px com mouse mostra "Gerar Word" e baixa o arquivo; e2e no celular calcula o caso de 15 circuitos e não mostra o botão.
- [ ] Implementar. `npm test`, `npm run build`, `npm run e2e`; capturas em 375, 846 e 1280 px na pasta de trabalho. Commit.

### Task 5: relatório

**Arquivos:** modificar `src/modulos/queda-tensao/relatorio.ts`, `formato.ts`, `src/telas/gerarRelatorio.ts`; testes ao lado.

**Regras:**
- Estudo sem instalação: conteúdo idêntico ao da etapa 0 (teste por comparação com cópia fixa gerada antes da mudança).
- Com instalação: título "Queda de tensão e ampacidade em baixa tensão" e objetivo sugerido correspondente; normas citam ABNT NBR 5410:2004 e as tabelas usadas; premissas com temperatura, solo, agrupamento e avisos do cálculo; tabela "Instalação" com método, descrição (importada ou rótulo), referência, condutores carregados, circuitos; resultados com corrente, Iz, situação por critério, situação geral e seção mínima com o critério.
- Conclusão sugerida: uma frase por critério e a seção mínima. Aviso final com instalação: "Não foram verificados proteção, curto-circuito e seção mínima por tipo de circuito."
- Estudo com cenários com e sem instalação: "não verificada" nos que não têm, e os dois avisos.
- Gere dois exemplos em Word com dados fictícios na pasta de trabalho e confira o XML com os testes de `src/testes/word.ts`.

- [ ] Testes, implementação, `npm test`, `npm run build`, `npm run e2e`, commit.
