# Auditoria do vocabulário

Os seis lotes passaram por revisão editorial dos exemplos e do sentido, com tradução autoral de 600 exemplos. A revisão é de confiança média e não equivale a uma validação independente de cada definição, transcrição ou nível por um falante nativo ou especialista externo.

O arquivo original `src/lib/vocabulary-data.json` é preservado. SHA-256 antes da atualização: `b6faaea27c6c76b2f11f08796de5fcb647090c83407379b43977d1b8398f3116`. O candidato reproduzível está em `src/lib/vocabulary-data-v2.json`. Não foram encontradas chaves lexicais normalizadas duplicadas.

| Nível | Revisão editorial | Observações |
|---|---:|---|
| A1 | 100 | Corrigidos usos de cores como adjetivos, traduções de definição pouco naturais e o exemplo de `eye`. Predominam substantivos concretos. |
| A2 | 100 | `glass` ensina o sentido de recipiente. `sleep`, `early` e `enough` refletem a classe no exemplo. |
| B1 | 100 | Exemplos de `choice`, `future` e `growth` ajustados, assim como a definição de `desert`. Há vocabulário concreto que ainda merece verificação de nível. |
| B2 | 100 | Sentidos de `acquire`, `density` e `digital` alinhados ao exemplo. Corrigido o artigo em `dilemma`. |
| C1 | 100 | Alinhados `approval`, `cavity`, `concede` e `concrete`. Colocações úteis para leitura acadêmica receberam prioridade. |
| C2 | 100 | Ajustados `alias`, `artisan` e `barren`. A confirmação de nível e registro é especialmente relevante aqui, dado o contraste entre termos cotidianos, técnicos e literários. |

Foram corrigidos 51 registros além da tradução nova, incluindo as duas movimentações CEFR. As alterações editoriais estão no gerador e podem ser comparadas ao JSON original. A1 tem 86 substantivos e apenas 5 verbos no candidato. Há oportunidade de melhorar a cobertura de verbos essenciais, palavras funcionais e linguagem social. Nenhuma entrada foi adicionada para preencher essas lacunas.

`dinner` (refeição principal à noite) e `pencil` (instrumento de escrever ou desenhar) passaram de B1 para A1. O Cambridge Dictionary marca esses sentidos nominais como A1. Os IDs e palavras foram mantidos. A distribuição passa a A1 102, A2 100, B1 98, B2 100, C1 100 e C2 100. A meta existente de 80%, arredondada para cima, resulta em 82 conhecidas em A1 e 79 em B1. Desbloqueios permanecem intactos, e o histórico mostra o nível armazenado na sessão original. Os outros 598 níveis continuam marcados como pendentes de confirmação individual por fonte. A classificação é pedagógica e não uma atribuição oficial do Conselho da Europa.

| Campo | Cobertura no candidato |
|---|---:|
| Tradução de exemplo | 600/600 |
| IPA dos EUA e Reino Unido | 8/600 |
| Gravação nativa | 0/600 |
| Sinônimos | 15/600 |
| Antônimos | 16/600 |
| Colocações | 31/600 |

## Publicação e integridade

O seed base continua apontando para o original enquanto o candidato aguarda confirmação lexical mais ampla. O comando optativo `npm run db:seed:curated` libera campos revisados no Neon de desenvolvimento, depois de validar o ID da branch e o banco dentro da transação. A sincronização compara contagem, IDs, chaves e fonte original antes e depois, verifica a nova distribuição e compara os registros de progresso, desbloqueios, tentativas, sessões e listas. Favoritos fazem parte do progresso protegido. A segunda execução ignora linhas idênticas, incluindo seu timestamp.

Não houve necessidade de migration. Traduções já têm coluna própria. O namespace `words.metadata.curation` guarda as listas lexicais e a proveniência sem mudar o schema e sem substituir os outros metadados. Os detalhes consultam os dados existentes do banco. A voz do navegador é identificada como sintetizada.

No Neon de desenvolvimento, o lote piloto atualizou 200 registros. A publicação final alterou 401 linhas, incluindo uma das linhas do piloto que recebeu IPA depois. A repetição alterou 0. O catálogo continuou com 600 registros, agora todos com tradução, e as verificações de integridade passaram nas duas sincronizações.

Para reproduzir o candidato, execute `npm run catalog:build`. Use `npm run catalog:build -- --check` para verificar a versão gerada. [Fontes de vocabulário](vocabulary-data-sources.md).
