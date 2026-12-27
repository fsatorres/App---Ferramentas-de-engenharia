# Ponto de retomada

Atualizado em 27/12/2026. Ramo atual: `etapa-1h`, que contém os anteriores. O `main` está na 0.7.2 desde 27/12/2026, com autorização do usuário; juntar versões novas depois que o usuário testar e aprovar.

**Site publicado:** https://fsatorres.github.io/App---Ferramentas-de-engenharia/, versão 0.7.2, ramo `gh-pages` (só o `dist` e `.nojekyll`). O repositório é público: conferir o conteúdo antes de cada envio. Publicar versão nova só com a confirmação do usuário. Em http://localhost:4173 ainda está a 0.4.1.

**Versão 0.4.3 (82d1ea8), publicada em 25/12/2026:** corrige a queda dos alimentadores com cargas entre duas fases e na terceira, que saía menor que a real até a 0.4.2.

**Versão 0.5.0 (1f4ee73), publicada em 26/12/2026 (gh-pages b5f990c), substituída pela 0.6.0 no mesmo dia.** Transformador entre quadros. 2.180 testes e 43 no Chrome. Compilada em `app-nova-versao-0.5.0`, ao lado do repositório.

**Versão 0.6.0 (48201a9), publicada em 26/12/2026 com autorização do usuário (gh-pages 89078f9), substituída pela 0.7.0 no mesmo dia.** Transformador para carga específica, dentro de um circuito ([plano](plano-etapa-1e.md)), e correção da queda própria dos circuitos de duas fases com neutro e cargas de fatores de potência diferentes, que até a 0.5.0 podia sair até uns 6% (relativo) menor que a real. 2.478 testes e 44 no Chrome; revisões finais sem achado crítico ou importante. Compilada em `app-nova-versao-0.6.0`, ao lado do repositório.

**Versão 0.7.2 (439caa5), publicada em 26/12/2026 com autorização do usuário (gh-pages bcc4e83), em teste por ele.** A fonte do curto se preenche sozinha ([plano](plano-etapa-1h.md)). 3.028 testes e 48 no Chrome; revisão final "pronta para publicar". Compilada em `app-nova-versao-0.7.2`, ao lado do repositório. Exemplos `exemplo-k-*`.

**Versão 0.7.1 (d8b58af), publicada em 26/12/2026 com autorização do usuário (gh-pages 71f4533), substituída pela 0.7.2 no mesmo dia.** Curto-circuito simplificado a pedido dele ([plano](plano-etapa-1g.md)) e disjuntor em lista na tabela de circuitos. 2.912 testes e 47 no Chrome; revisão final "pronta para publicar". Compilada em `app-nova-versao-0.7.1`, ao lado do repositório. Exemplos `exemplo-j-*`.

**Versão 0.7.0 (962e9c6), publicada em 26/12/2026 com autorização do usuário (gh-pages a656d49), substituída pela 0.7.1 no mesmo dia.** Curto-circuito básico ([projeto](projeto-etapa-1f.md), [plano](plano-etapa-1f.md)): interrupção, disparo e aquecimento do cabo. 2.872 testes e 47 no Chrome; revisão final "pronta para publicar". Compilada em `app-nova-versao-0.7.0`, ao lado do repositório. Exemplos `exemplo-i-*`.

**Depois:** a ordem e o teto de recursos estão no [planejamento](planejamento.md).

## Etapa 1, entrega 6c: fonte do curto preenchida sozinha (0.7.2)
- Pedido do usuário: ele não costuma saber os dados do transformador. O app estima a potência e usa impedância e perdas de tabela, tudo editável.
- Potência estimada: o maior entre a demanda, a corrente do alimentador e o disjuntor principal fixado. Rede da rua: 150 kVA, suposição.
- Quem alimenta segue a origem do projeto.
- Tabelas: Energisa ETU-109.6, EDP ES.DT.PDN.01.05.015, Enel nº 88. A óleo de 1000 e 1500 kVA: 5,0%, estimativa.
- Estimativa sempre dita na tela, no Word e na folha. Não impede ATENDE.
- Arquivo na versão 11 com os campos novos; a 0.7.1 o recusa sem alterar nada.
- Limites aceitos: cargas entre fases ou vários quadros na origem podem estimar um tamanho acima; sem as perdas, o curto pode ser até cerca de 5% maior que o calculado.
- Fora: transformador monofásico na rua; tabela nos transformadores entre quadros e dentro de circuito.

## Etapa 1, entrega 6b: curto-circuito simplificado (0.7.1)
**Vale o que está aqui; o que a entrega 6 diz de conferência no catálogo, I²t por faixa e pendência por I²t deixou de valer.**
- Analisados: disjuntor geral e alimentador de cada quadro, e circuitos marcados. Os demais escolhem só a curva, sem pendência.
- A verificação é o kA. O disparo no fim da linha é opcional, desligado.
- I²t: só o máximo que o cabo suporta (k²·S²), na especificação de compra. Sem campo, pendência nem reprovação. ATENDE não quer dizer I²t conferido.
- Aviso sobre os disjuntores dos circuitos: só na tela. O Word e a folha não listam verificações de curto não feitas.
- Especificação de 1 polo com o par de tensões ("220/380 V").
- Arquivo na versão 10 quando há `analisar` ou `verificarDisparo`; a 0.7.0 o recusa sem alterar nada. Dados antigos de I²t e conferência ficam guardados, sem uso.
- Conclusão do Word escrita à mão na 0.7.0 pode citar "aquecimento do cabo": reler antes de emitir.
- Lista de materiais com a mesma especificação: última entrega do projeto.

## Etapa 1, entrega 6: curto-circuito básico
### Decisões tomadas na construção, para o usuário conferir
- Entrou a falta de duas fases ao neutro na corrente máxima, e o cabo é verificado com a maior corrente entre fase e neutro.
- Fator KT da IEC 60909 só nas correntes máximas (2 a 4% a mais). Não estava no projeto aprovado; o usuário confirmou ao autorizar a publicação.
- O disjuntor do primeiro quadro é verificado com a corrente na origem.
- Sem mudar cabo nem disjuntor: reprova e diz o que resolve. Circuito só de reserva: "–", com aviso.
- "Conferido no catálogo" exige a referência e cai se mudarem a corrente, a seção, o cabo, o disjuntor, a tensão ou os dados da linha. Cópia de circuito ou quadro não leva a conferência.
- Linha entre transformador e quadro: aviso, pela 5.3.5.3 a) da NBR 5410, que não fixa comprimento.
- I²t por faixa de In ("Dividir por In"), para o valor de um disjuntor não valer para um maior.
- Linhas prontas: Easy9 (sem I²t) e ComPacT NSXm e NSX (I²t lido das curvas do catálogo, para cima, com 3% de folga).
- Projeto com curto usa a versão 9 do arquivo, que a 0.6.0 recusa sem alterar nada.
- Correção na gravação: uma gravação antiga que falhasse podia sobrescrever outra mais nova. Existe até a 0.6.0.

### Fora desta entrega, dito no app
Seletividade, retaguarda, choques, polo neutro, motores, geradores, geração solar, barramento, DPS, aquecimento do condutor de proteção e o cabo do transformador da fonte até a origem.

### Pendências menores
- Reabrir o mesmo estudo com uma gravação em andamento que depois falha mostra a versão anterior; a edição fica na fila, com aviso. `useSalvamento.ts`, `descarregar` deveria esperar. **Corrigir na próxima versão.**
- Word com 80 linhas reprovadas leva de 2 a 4 s para gerar.
- KT e fatores 1,05 e 0,95 conferidos só em fontes secundárias.
- Não testados: iPhone, Firefox, impressão real e as páginas no Word.

## Etapa 1, entrega 5: transformador para carga específica
Plano: [plano-etapa-1e.md](plano-etapa-1e.md). Projeto: [projeto-etapa-1d.md](projeto-etapa-1d.md), parte B.

### Decisões tomadas na construção
- Os 4% do circuito somam trecho 1, queda interna e trecho 2; se sobra menos do total, vale o que sobra, e a folha, o Word e as telas dizem de onde vem o limite. Recomeçar a contagem não vale para circuito.
- Circuito de duas fases com neutro e transformador é recusado como pendência.
- Outros circuitos desligados: os transformadores deles continuam com as perdas em vazio.
- Ao trocar fases, ligação ou tipo, o app anota campo a campo o que mudou sozinho e avisa até "Entendi". Tensão meio digitada é descartada com aviso e fica por preencher.
- Desmarcar o transformador pede confirmação se há dado na placa ou no trecho 2.
- Coluna "Queda" da tabela: a do circuito inteiro.
- Na folha, circuito ou entrada de quadro reprovado e por terminar sai "NÃO ATENDE, PENDENTE" (antes, só "PENDENTE"), também sem transformador.
- "Passou a atender", depois de emitir, só quando o circuito inteiro atende.
- Projeto com transformador em circuito usa a versão 8 do arquivo. A 0.5.0 e as anteriores se recusam a abrir, sem alterar nada.

### Pendências menores
- Fórmula aproximada da queda, a do guia da Prysmian: com o fator de potência medido na carga, pode ficar abaixo da exata, até uns 0,35 ponto percentual (0,47 com cabos em plano) no pior caso teórico, com FP de 0,8 a 1 e cabos grandes; até 0,04 em circuitos sorteados. Já existia. Dizer nas premissas.
- `calculo.ts` está grande.
- Teste "colar do Excel" depende do tempo e pode falhar com a máquina carregada; no app nada foi achado.
- Só parte das cargas ligada: a queda real pode passar da mostrada em até uns 0,43 ponto percentual (já existia).
- No desenho do Word, a marca "NÃO ATENDE, PENDENTE NO QUADRO" pode, raramente, encostar no nome do quadro.

## Etapa 1, entrega 4: transformador entre quadros
Plano: [plano-etapa-1d.md](plano-etapa-1d.md). Projeto: [projeto-etapa-1d.md](projeto-etapa-1d.md).

### Decisões tomadas na construção
- Queda somada desde a origem por padrão; recomeçar no secundário é escolha do projeto, com motivo, e sai na folha, na conclusão do Word e nas telas. A conclusão escrita pelo usuário recebe a frase depois do texto dele.
- O disjuntor do trecho depois do transformador é o geral do quadro, obrigatório.
- Queda interna e correntes do primário circuito a circuito, com ângulos, pelo pior caso das duas sequências de fase.
- Projeto com transformador usa a versão 7 do arquivo. A 0.4.3 e as anteriores se recusam a abrir, sem alterar nada.
- Símbolos conferidos na base da IEC: S00841 (dois enrolamentos) e S00846 (autotransformador).

### Pendências menores
- Neutro reduzido: a queda do alimentador pode sair até 0,03 ponto percentual abaixo da exata (já existia; nenhum ATENDE errado em 12 mil projetos).
- A mesma queda pode aparecer como 0,335 no trecho e 0,33 na acumulada.
- "Verificações" poderia lembrar a opção de recomeçar quando a queda reprova.
- Motivo de recomeçar com mais de 10 linhas sai cortado na folha e inteiro no Word.
- Não testados: iPhone, Firefox, impressão real e as páginas no Word.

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

## Etapa 1, entrega 2: quadros e demanda
Plano: [plano-etapa-1b.md](plano-etapa-1b.md). Projeto: [projeto-etapa-1b.md](projeto-etapa-1b.md). Ramo `etapa-1b`, a partir de `etapa-1a`.

Versão 0.3.0 (4a47f67) instalada em http://localhost:4173 em 25/12/2026. Versão 0.3.1 (44ffa62), com as duas respostas do usuário, construída e aprovada em revisão, com 1.548 testes e 34 no Chrome: instalada em http://localhost:4173 em 25/12/2026. **Falta o teste do usuário.** O painel do app do Claude pode perder os estudos (aconteceu em 25/12): testar no navegador do usuário e fazer backup. Compilada em `app-nova-versao`, ao lado do repositório. Para instalar: com as janelas do app fechadas, guardar `app-em-teste` como versão anterior, copiar a nova para o lugar dela e abrir http://localhost:4173.

### Respostas do usuário, na versão 0.3.1
1. A meta de queda do alimentador só avisa. No exemplo da revisão, 134 A saía com 240 mm² e agora sai pela capacidade, com 70 mm².
2. Fator de demanda alterado é individual: o da instalação vale só para o total, e cada quadro tem os seus. Dados e arquivos com isso (versão 4) não abrem na 0.3.0.

### Decisões tomadas na construção
Demanda:
- Fator pelo número de aparelhos abaixo do quadro, aplicado em cada fase. Em motores e soldas, o fator digitado vale igual para toda a parcela.
- Motor sem cv não conta na coluna dos demais. Motor em W exige rendimento; sem ele, fica pendente.
- Carga "a distribuir" deixa o projeto pendente. Circuito só com reserva gera aviso e conta no eletroduto.

Dimensionamento:
- 1,5 mm² só em circuito apenas de iluminação; nos demais, 2,5 mm².
- Terra pela Tabela 58, sempre na seção igual ou maior.
- 70 e 90 °C no mesmo eletroduto: tudo a 70 °C.
- Seções além de três tamanhos consecutivos: vale o menor entre a tabela e 1/√n (6.2.5.5.5).
- Nome de eletroduto vale no projeto inteiro e exige agrupamento em feixe. Menos circuitos que cabos em paralelo pede "Conferi".
- Alimentador nunca abaixo do maior circuito ou quadro logo abaixo, mesmo com fator próprio.

Queda:
- Alimentador: a maior entre a conta por fase, com o mesmo FP nas três, e a soma carga a carga na tensão mais prejudicada (desde a 0.4.3), com a corrente do neutro, para a demanda provável e para cada circuito sozinho. **Não cobre todos os circuitos de uma fase ligados com as outras desligadas.**
- Duas fases com neutro: queda entre fase e neutro, cargas divididas por igual. Três fases: carga equilibrada, com aviso quando a quantidade não é múltipla de 3.
- Só alimentação trifásica em estrela; tensões de linha e de fase com até 1% de diferença. 220/110 V bifásico rural fica fora.

Telas e dados:
- Campo por terminar, ou dado faltando, faz esperar tudo o que depende dele. Um circuito vazio deixa pendentes os alimentadores acima e o que eles alimentam.
- Edição depende do aparelho (mouse), não da largura da janela.
- Mesmo estudo em duas janelas: não sobrescreve; oferece guardar como cópia.
- Backup parcial não zera o lembrete de 30 dias. "Substituir" entre tipos de estudo diferentes é recusado.
- Edição pendente sobre um estudo gravado por versão mais nova é descartada, com aviso.
- "Desfazer" da colagem termina na próxima edição ou ao trocar de quadro ou de aba.

### Cuidados
- Depois de criar um projeto de quadros, não voltar à versão 0.2.0 no mesmo navegador: o backup dela falha.
- Conflito entre duas janelas: na dúvida, "Guardar a minha como cópia".

### Pendências menores
- **Quadro só com reserva e alimentador sem comprimento não gera pendência** e conta como zero na meta de queda: o aviso do alimentador acima pode faltar. A seção não muda. Preencher sempre.
- A seção que o aviso da meta indica não considera que ela pode espalhar as seções de um eletroduto compartilhado; ao fixá-la, o app reprova se for o caso.
- Projeto da 0.3.0 com fator da instalação alterado continua abrindo na 0.3.0 até o usuário tocar em "Entendi".
- Janela aberta durante o conflito de outra adota a edição dela; "Abrir a versão salva" ali apaga essa cópia.
- Segunda janela aberta logo após digitar na primeira pode acusar conflito sem perda.
- Estudo excluído numa janela volta se for editado na outra; nesse caso, "Abrir a versão salva" grava a edição desta janela.
- Colagem: título com a unidade antes do número ("Demanda em kVA: 30") recusa tudo.
- Quantidade absurda em motor por cv aponta o campo da potência; a checagem de excesso é por carga.
- Limite de queda restante com muitas casas na substituição (parece resolvido, a confirmar).
- Sem teste para trecho muito longo com limite zero; seção fixa nesse caso não diz o motivo real. "Eletroduto" no aviso de terra é mais restrito que "conduto fechado".
- O teste de troca de campos na importação não cobre `daTabela` nem `curva`.
- Estudo realmente danificado não pode ser guardado como arquivo bruto. Disco cheio somado a outra falha pode perder a edição ou deixar um aviso incompleto.
- Celular deitado com 900 px ou mais permite editar.
- As páginas do Word não foram vistas no Word.

## Etapa 1, entrega 3: diagramas
Projeto: [projeto-etapa-1c.md](projeto-etapa-1c.md), com as três respostas do usuário: unifilar primeiro, símbolos da IEC 60617, transformador principalmente para carga específica e geração solar. Partes: 1) unifilar; 2) blocos; 3) transformador entre quadros. A parte 1, o unifilar, está pronta no ramo `etapa-1c` ([plano-etapa-1c.md](plano-etapa-1c.md)): versão 0.4.1, **em teste pelo usuário**. As partes 2 e 3 não foram começadas.

Versão 0.4.0 (00db65b) aprovada na revisão final em 25/12/2026, com 1.771 testes e 36 no Chrome. Instalada em 25/12/2026 (cópia da anterior em `app-versao-0.3.1`).

Versão 0.4.1 (a7a78ff), correções do teste do usuário na 0.4.0, revisada em 25/12/2026, com 1.813 testes e 40 no Chrome: quadros a jusante na tabela do quadro a montante, com a situação do quadro inteiro; "Demanda por quadro"; "Soma total" na folha com os quadros abaixo; seletor de quadro sempre à vista. Nenhum resultado de cálculo mudou. Instalada em 25/12/2026 (cópia da anterior em `app-versao-0.4.0`). A fazer na próxima versão: disjuntor geral próprio nos quadros a jusante (resposta do usuário em 25/12/2026) e contagem de pendências do quadro, que repete esperas.

Pendências menores da 0.4.1: dois avisos juntos no alto cobrem o cabeçalho da tabela de circuitos em 1366x768; digitar potência com 86 circuitos ficou um pouco mais lento em máquina lenta; quadros de nomes iguais não se distinguem no Word nem na folha; projeto emitido na 0.4.0 com carga de potência zero pode acusar mudança depois da emissão (aceito: o valor impresso mudou).

### Decisões tomadas na construção do unifilar
- Dados do desenho não mudam cálculo. Estudo com eles usa a versão 5 do arquivo, que a 0.3.1 recusa com aviso.
- Símbolos conferidos na base da IEC: neutro com ponto na ponta de cima, medidor com seta e "Wh", DPS com seta.
- Campo do desenho por terminar sai como "–". Fator de demanda em kW ÷ kW, como no relatório.
- Quadro ligado a outro: o único disjuntor do alimentador aparece fora do tracejado, "no QDG". **Perguntado ao usuário** se os quadros secundários têm disjuntor geral próprio; sem resposta ainda.
- A emissão com o unifilar guarda os dados do desenho; mudança posterior acusa na aba Relatório e na aba Unifilar. Emissão sem o unifilar não acusa mudança só do desenho.

### Pendências menores do unifilar
- Uma mudança que mexe na queda de muitos circuitos gera uma linha de divergência para cada um.
- No Word, nome muito longo pode ser quebrado no meio da palavra ou cortado; sai inteiro nas tabelas.
- O aviso da aba Unifilar compara só com a última revisão emitida, não com números mais antigos.
- Desmarcar "Tem DPS" apaga os dados do DPS sem perguntar.
- Circuito pendente mostra corrente "–" na aba Quadros e o valor calculado na folha.
- Não testados: janela de impressão real, papel, celular e as páginas no Word.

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
- Enviar `etapa-0` ao GitHub a cada tarefa aprovada. Os catálogos dos fabricantes (PDF) não entram no repositório; os dois CSVs do catálogo de fábrica (Corfio e Prysmian) estão em `src/catalogo/dados/`, com a fonte em cada linha.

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
