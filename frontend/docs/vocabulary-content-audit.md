# Auditoria do vocabulário

> Registro histórico da versão de 600 palavras. O catálogo atual tem 1.000; veja [Compatibilidade do catálogo de 1.000](catalog-1000-compatibility.md).

## Catálogo oficial

A versão pública do catálogo tem 600 chaves lexicais únicas e 600 traduções autorais de exemplos. As 600 entradas receberam uma revisão editorial de confiança média na Fase 6. Na Fase 6.1, todas passaram pela triagem CEFR por lema e classe gramatical descrita abaixo. A segunda validação independente de definição, tradução, exemplo e classe ocorreu em um lote de decisões por sentido. A confiança editorial global permanece média.

O JSON histórico `src/lib/vocabulary-data.json` mantém o SHA-256 `b6faaea27c6c76b2f11f08796de5fcb647090c83407379b43977d1b8398f3116`. Em relação a ele, 56 entradas têm mudanças além da tradução dos exemplos e dos metadados. Na Fase 6.1, foram corrigidos os equivalentes em português de *friend* e *bread*, a definição adjetiva de *compact* no contexto de um carro e o exemplo bilíngue de *dilemma*, com duas propostas igualmente boas. Os textos são autorais e os verbetes externos serviram como referência de sentido. Uma verificação mecânica encontrou o lema ou uma flexão regular nos 600 exemplos em inglês. A naturalidade e a equivalência em português ainda precisam de uma segunda revisão humana integral. [Cambridge Friend](https://dictionary.cambridge.org/us/dictionary/learner-english/friend) · [Cambridge Bread](https://dictionary.cambridge.org/dictionary/english/bread) · [Cambridge Compact](https://dictionary.cambridge.org/dictionary/english/compact) · [Cambridge Dilemma](https://dictionary.cambridge.org/dictionary/english/dilemma).

## Níveis CEFR

O Conselho da Europa descreve a proficiência em situações de comunicação. A escolha de nível deste catálogo também considera uso pedagógico, frequência aproximada pela presença no vocabulário básico de referência e o contexto da frase. A presença de um item em uma lista não estabelece a dificuldade de cada sentido. [Descritores de vocabulário do Conselho da Europa](https://rm.coe.int/cefr-companion-volume-with-new-descriptors-2020/16809ea0d4#page=131).

A triagem cruzou as 600 entradas da Fase 6 com Oxford 3000/5000 por lema e classe gramatical. Houve 243 coincidências de nível, 209 diferenças e 148 sem correspondência na classe, incluindo 87 em C2. Esse repertório abrange até C1. Os números são da triagem, anteriores às mudanças desta fase. Não foram copiadas listas, definições ou gravações de Oxford para o catálogo. [Oxford 3000 e 5000](https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000).

| Palavra | Sentido ensinado | Antes desta fase | Publicado | Justificativa e fontes |
|---|---|---|---|---|
| bread | Pão como alimento de farinha e água | A2 | A1 | Alimentação concreta e compras do cotidiano. Confiança alta. [Cambridge](https://dictionary.cambridge.org/dictionary/english/bread) · [Oxford](https://www.oxfordlearnersdictionaries.com/definition/english/bread) |
| breakfast | Primeira refeição do dia | A2 | A1 | Horário e rotina diária. Confiança alta. [Cambridge](https://dictionary.cambridge.org/dictionary/english/breakfast?q=to%2Bbreakfast) · [Oxford](https://www.oxfordlearnersdictionaries.com/definition/english/breakfast_1) |
| hungry | Com fome | B1 | A1 | Expressão direta de necessidade, com uso cotidiano. Confiança alta. [Cambridge](https://dictionary.cambridge.org/dictionary/learner-english/hungry) · [Oxford](https://www.oxfordlearnersdictionaries.com/definition/english/hungry) |
| dessert | Doce servido após a refeição | B2 | A2 | Vocabulário de pedidos e serviços em restaurante. Confiança alta. [Cambridge](https://dictionary.cambridge.org/us/dictionary/english/dessert) · [Oxford](https://www.oxfordlearnersdictionaries.com/definition/english/dessert) |

Os sentidos nominais de *dinner* e *pencil* mantiveram a mudança B1 → A1 da Fase 6. O sentido de fruta de *apple* foi confirmado em A1. O catálogo registra sentido, justificativa, confiança e as duas referências junto às sete decisões. Os 593 níveis restantes mantêm o estado `retained-needs-confirmation`. *Airport* (local de embarque e pouso) e *cousin* (filho de tia ou tio) exemplificam a divergência entre Oxford A1 e Cambridge A2. *Absolute* merece nova conferência por sentido, pois o adjetivo tem indicação B2 em Oxford e a entrada ensina o contexto de poder irrestrito. [Cambridge Airport](https://dictionary.cambridge.org/us/dictionary/learner-english/airport) · [Cambridge Cousin](https://dictionary.cambridge.org/us/dictionary/learner-english/cousin) · [Oxford Absolute](https://www.oxfordlearnersdictionaries.com/definition/english/absolute_1).

## Distribuição e enriquecimento

| Nível | Palavras | IPA americano e britânico | Conhecidas para avançar |
|---|---:|---:|---:|
| A1 | 105 | 98 | 84 |
| A2 | 99 | 86 | 80 |
| B1 | 97 | 73 | 78 |
| B2 | 99 | 69 | 80 |
| C1 | 100 | 55 | 80 |
| C2 | 100 | 33 | Último nível |
| Total | 600 | 414 | |

Há 16 entradas com sinônimos, 18 com antônimos, 38 com colocações e uma com alternativas de IPA nos dois sotaques (*family*). Os 186 itens restantes mantêm IPA ausente. O seletor de exercícios, a regra dinâmica de 80%, os desbloqueios já registrados e o nível armazenado no histórico não sofreram alterações de lógica. [Fontes e direitos](vocabulary-data-sources.md).

## Publicação no Neon de desenvolvimento

O dry-run retornou 0 inserções, 409 atualizações e 191 entradas sem alterações. A publicação confirmou esse plano. A segunda execução processou 600 entradas idênticas, com 0 inserções e 0 atualizações. O SHA-256 ordenado do conjunto ID/chave foi `2803b27b8aa127fdb60ebd991ace4c44315e0e4328d6272c5dfc04914a6a7931` antes e depois. Na repetição, a impressão de todas as linhas de vocabulário, incluindo timestamps, foi `afb51a8d001350894615fed546ecedc1` antes e depois. As tabelas protegidas já estavam vazias no inventário da publicação. O teste Playwright usa dados temporários de aprendizagem para exercitar a verificação com registros presentes. [Procedimento do seed](vocabulary-seed.md).

O teste da biblioteca revelou que a busca por “pão” não localizava *bread*. O dry-run complementar sinalizou somente `definition_pt` nessa palavra. A publicação corrigiu uma linha e preservou a distribuição e os 600 pares ID/chave. A repetição retornou 0 inserções e 0 atualizações, com a impressão final de linhas completas `d575cc5677ae06fe4b562ee47d2ba7be` idêntica antes e depois.

A consulta final no PostgreSQL confirmou 600 chaves distintas, 600 traduções de exemplo, 414 pares de IPA, quatro chaves estrangeiras validadas que referenciam o catálogo e nenhuma conta de teste residual. Os cinco testes Playwright passaram contra o build local com um worker e o Neon de desenvolvimento. A integração executou o seed de verificação com registros de tentativas, revisões, progresso, favoritos, desbloqueios e listas privadas presentes.
