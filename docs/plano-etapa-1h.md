# Etapa 1, entrega 6c (0.7.2): fonte do curto preenchida sozinha

**Pedido do usuário (26/12/2026):** ele não costuma saber os dados do transformador. O app preenche uma estimativa pela demanda, com valores de tabela, tudo editável. Ligar a verificação deve bastar para ver a corrente em cada quadro, sem digitar nada.
**Base:** etapa-1g (0.7.1 publicada). **Não publicar sem o "sim" dele.**

## Regras
1. **Quem alimenta a instalação:** "Transformador próprio" "Rede da rua (baixa tensão)" ou "Corrente de curto conhecida" (como hoje). A fonte segue a origem do projeto: no ponto de entrega em baixa tensão, a rede da rua; com transformador ou gerador próprio, o transformador próprio. Mudar a origem muda a fonte em que nada foi digitado nem escolhido; a que contraria a origem (só com os campos novos) ganha um aviso na tela. Potência estimada: nunca abaixo de √3 · U · In do maior disjuntor principal fixado à mão nos quadros da origem, e sob o resumo vai "Se o transformador real for maior, o curto é maior. Confirme com a placa ou com a concessionária."
2. **Potência:** lista "Automático (112,5 kVA)", os kVA da tabela e "Outra…" (digitada).
   - Próprio, automático: o menor kVA da tabela do tipo escolhido que seja maior ou igual ao que a instalação pede na origem: o maior entre a demanda, em kVA, e √3 · U · I, com I a corrente da fase mais carregada, a que dimensiona o alimentador. A reserva e as perdas entram uma vez só. A demanda é a total da instalação, nunca abaixo da maior entre os quadros da origem. Acompanha as cargas. Demanda acima do maior: pendência pedindo a potência. Sem carga: o menor da lista.
   - Rua, automático: 150 kVA, ou o próximo acima do mesmo valor, até 300. Só a óleo até 300. É hipótese: a demanda da casa não diz o transformador da rua.
3. **Tipo** (só no próprio): "A óleo" (padrão) ou "A seco".
4. **Impedância e perdas:** vêm da tabela pelo kVA e tipo; digitar um valor passa a valer o digitado, e um botão "Voltar aos valores de tabela" desfaz. Potência fora da tabela: impedância da potência tabelada imediatamente abaixo (menor ou igual à real, a favor da segurança), sem perdas. Abaixo da menor, a real pode ser menor que a dela: pendência, "digite a impedância". Na rua, vale a da menor.
5. **Perdas são opcionais** para a Ik máxima: sem elas, a impedância é toda reatância (R = 0). Conforme os cabos e os transformadores abaixo, o curto pode sair até cerca de 5% menor que o real: sai o aviso da regra 6. Uma só das duas preenchida é pendência. Com a verificação do disparo ligada, sem perdas é pendência. Potência automática com o disparo ligado também, própria ou da rua: "informe a potência do transformador". A Ik máxima e a interrupção continuam calculadas.
6. **Estimado tem de aparecer como estimado:** na tela, ao lado do valor; no Word, na tabela da fonte e nas premissas, com a fonte dos números; e um aviso (tela, Word e folha só pela nota do curto): "Potência do transformador estimada. Se a real for maior, o curto é maior: confirme com a placa ou com a concessionária." Não impede ATENDE. Potência escolhida com impedância de tabela: "valores de tabela, a confirmar com a placa". Sem perdas: "Sem as perdas do transformador, o curto real pode ser até cerca de 5% maior que o calculado."
7. **Rede da rua, na tela:** "A NDU 001 da Energisa pede disjuntor de entrada de no mínimo 5 kA." O cabo até a origem chama-se "Ramal, do transformador até a entrada", continua opcional, e sem ele o curto sai maior.
8. **Projetos existentes:** dados digitados continuam valendo, sem mudar nenhum número. Fonte "transformador" toda vazia e sem texto por terminar passa ao automático ao abrir. Revisões emitidas não mudam.
9. **Arquivo:** versão 11 só quando existirem os campos novos; senão, como hoje.
10. Curto desligado: tudo idêntico à 0.7.1. Fonte já digitada: Ik, veredictos, Word e folha idênticos à 0.7.1.

## Tabela (classe 15 kV; kVA: Z%, perdas em vazio W, perdas totais W)
Números conferidos nos documentos. Copiar só os números e a citação.
- **A óleo, ETU-109.6 da Energisa, v2.0 (12/2023), Tabela 9, nível A:** 15: 3,5, 45, 265 · 30: 3,5, 75, 445 · 45: 3,5, 100, 610 · 75: 3,5, 150, 895 · 112,5: 3,5, 195, 1210 · 150: 3,5, 245, 1500 · 225: 4,5, 330, 2100 · 300: 4,5, 410, 2610. Nível A: menos perda, curto um pouco maior.
- **A óleo, ES.DT.PDN.01.05.015 da EDP, v02 (10/2019), Tabela 002:** 500: 5,0, 1200, 6500 · 750: 5,0, 1350, 14000.
- **A óleo, sem tabela:** 1000 e 1500: 5,0, sem perdas. Citar "estimativa: impedância de 750 kVA, a favor da segurança".
- **A seco, Especificação nº 88 da Enel, v03 (01/2021), Tabela 7 (115 °C):** 75: 4,5, 480, 2170 · 112,5: 5,0, 600, 3150 · 225: 5,5, 1150, 5000 · 300: 5,5, 1300, 5800 · 500: 5,5, 1800, 9000 · 750: 6,0, 2400, 12000 · 1000: 6,0, 2900, 14600 · 1500: 6,0, 4000, 18000.

### Casos de prova (Ik máxima na origem, sem cabo, rede infinita, com KT)
Os números da saída do cálculo por fora, a 0,01 kA, são:

```
380 V, óleo 75 kVA: 3.496 kA
380 V, óleo 150 kVA: 6.994 kA
380 V, óleo 225 kVA: 8.209 kA
380 V, óleo 500 kVA: 16.462 kA
380 V, óleo 1000 kVA: 32.946 kA
380 V, seco 300 kVA: 9.000 kA
220 V, óleo 75 kVA: 6.039 kA
220 V, óleo 150 kVA: 12.080 kA
220 V, óleo 225 kVA: 14.179 kA
220 V, óleo 500 kVA: 28.434 kA
220 V, óleo 1000 kVA: 56.906 kA
220 V, seco 300 kVA: 15.546 kA
```

### Task 1: tabela, estimativa, cálculo e gravação
Arquivos: novo `src/modulos/quadros/tabelaDeTrafos.ts`; `projeto.ts`, `curto.ts`, `sanear.ts`, `src/estudos/{validacao,arquivo}.ts` e a migração ao abrir; testes.
Interfaces:
- `FonteDeCurto` do transformador ganha `alimenta?: 'proprio' | 'rua'`, `tipo?: 'oleo' | 'seco'`, `automatica?: true` (potência estimada), `deTabela?: true` (impedância e perdas da tabela). Com as marcas, os números guardados ficam null; sem marcas, tudo como na 0.7.1.
- `TRAFOS_DE_TABELA: { tipo; kva; impedancia; perdasVazio: number | null; perdasTotais: number | null; citacao: string }[]`
- `placaAdotada(fonte, demandaKva: number | null): { potencia; impedancia; perdasVazio; perdasTotais; estimada: boolean; deTabela: boolean; citacao: string | null } | { falta: string }`, usada pelo cálculo, tela, Word e folha. Ninguém refaz a conta.
- `ResultadoCurto.fonte` traz a placa adotada, e os avisos da regra 6.
- `ligarCurto` começa no próprio, a óleo, automático e de tabela.
Provas: os casos de prova; cada linha da tabela; demanda igual, logo acima e acima da maior; demanda que muda muda o kVA; rua com 0, 100, 200 e 400 kVA; perdas ausentes, uma só, com e sem disparo; R = 0 nunca dá Ik menor que com perdas, em percursos sorteados com cabos do catálogo (se falhar para seção grande, reportar com o caso, não esconder); regra 8 e 10 em projetos sorteados contra a 0.7.1; ida e volta do arquivo, 0.7.1 recusa a v11; arquivo malformado.

### Task 2: tela, Word, unifilar e versão 0.7.2
Arquivos: `src/telas/quadros/Curto.tsx` e o que ele usa, `edicao.ts`, `Pendencias.tsx`, `relatorioCurto.ts`, `unifilar/folhas.ts`, `package.json`, testes e e2e.
- Tela pela ordem das regras 1 a 4. Impedância, perdas e potência da média tensão ficam em "Ajustar dados do transformador", recolhido, com o resumo à vista: "112,5 kVA, estimado pela demanda de 98 kVA · 3,5% (ETU-109.6)".
- Trocar quem alimenta só pergunta se houver valor digitado a perder.
- Consulta no celular mostra o mesmo resumo.
- Word: tabela da fonte com "Alimentação", potência, tipo, impedância, perdas, e a citação; regra 6.
- e2e: ligar o curto em projeto com cargas e ver a corrente do quadro sem digitar nada; escolher outro kVA; digitar a impedância e voltar à tabela; rede da rua. Capturas em 1366 e 390.
- Exemplo novo em `scratchpad\exemplo-072`.
