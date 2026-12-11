# Fontes e direitos do vocabulário

| Fonte | Uso | Direitos e atribuição |
|---|---|---|
| Catálogo original GuessWord | Identidades e referência histórica em `source_record` | JSON original preservado. |
| Curadoria GuessWord | Traduções originais PT-BR, correções de definição e exemplo e seleções de sinônimos, antônimos e colocações | Produção editorial do projeto, de confiança média. As relações se aplicam ao sentido ensinado. A revisão não envolveu falante nativo ou especialista externo. |
| [Cambridge Dictionary](https://dictionary.cambridge.org/) | Referência para oito pares de IPA da Fase 6 e marcadores CEFR por sentido nas decisões registradas | Conferência de fatos fonéticos e classificações. Nenhum texto de definição, exemplo, lista ou áudio de Cambridge foi redistribuído. |
| [Oxford 3000/5000](https://www.oxfordlearnersdictionaries.com/wordlists/oxford3000-5000) | Triagem de nível por lema e classe. Verbetes usados para corroborar as decisões por sentido | Consulta. Nenhuma lista de Oxford foi redistribuída. |
| [ipa-dict en_US](https://github.com/open-dict-data/ipa-dict/blob/972cd67dd5f96bc5660e28070cde26e3928abcd7/data/en_US.txt) | IPA General American | MIT. Crédito a dohliam, Lingliang Zhang, Carnegie Mellon University e Kyle Gorman na cadeia de origem. |
| [Britfone 3.0.1](https://github.com/JoseLlarena/Britfone/blob/1062be14adc96c358f2087ac5449d72130c7a6f4/britfone.main.3.0.1.csv) | IPA Received Pronunciation/Standard Southern British | MIT. Crédito a Jose Llarena. O subconjunto não usa o arquivo britânico de ipa-dict, cuja origem é distinta. |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | Fonte avaliada para gravações | A reutilização depende da licença e atribuição de cada arquivo. Nenhuma gravação incluída. |
| SpeechSynthesis | Voz gerada sob ação do usuário, conforme disponibilidade no navegador | A interface rotula o recurso como voz sintetizada. Nenhum arquivo de áudio é incorporado ou distribuído. |

## Recorte de IPA de 11 de dezembro de 2026

O arquivo `src/lib/vocabulary-ipa.tsv` contém 406 pares das versões fixadas acima. O recorte foi feito por correspondência exata da palavra. Para o conjunto automático, as duas fontes precisavam ter um único IPA distinto e a entrada não podia ser um heterônimo conhecido. Itens com múltiplas pronúncias foram mantidos em revisão, com exceção documentada de *family*, que tem variantes com e sem a vogal átona nos dois sotaques e ensina o mesmo sentido. O arquivo britânico foi segmentado pela fonte e os espaços entre segmentos foram removidos para exibição, preservando os símbolos e a posição do acento. As notações das duas fontes variam em detalhe. `dictionary-match` indica a correspondência com o dicionário regional e `variant-reviewed` indica uma variante editorialmente conferida. Esse método não equivale a revisão fonética individual de todos os itens.

| Fonte fixada | SHA-256 do arquivo consultado |
|---|---|
| ipa-dict en_US | `2af6f154a5c363275f052d1f85acedef38ed185ca9745aa4314be77f6b70de67` |
| Britfone | `59f197e98520856d1cc88e380beb54e4314d8712efc4d588b6778819c502d920` |

O gerador local usa o recorte versionado e grava URL, variante regional, direitos, data e estado da verificação em cada entrada enriquecida. O banco publica esses dados em `words.metadata.curation.sources`. As fontes são consultadas apenas em curadoria. [Avisos de licença](vocabulary-ipa-notices.txt).
