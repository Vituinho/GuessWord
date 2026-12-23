# Seed oficial do vocabulário

> Este guia descreve a base de 600 palavras. O banco de desenvolvimento já recebeu o catálogo de 1.000, sobre o qual `npm run db:seed` e o `--dry-run` são recusados. Para o catálogo atual, use as operações `--editorial-*` descritas em [Compatibilidade do catálogo de 1.000](catalog-1000-compatibility.md).

`src/lib/vocabulary-data-v2.json` fornece os dados publicados no GuessWord 2.0. O JSON histórico fornece as identidades e o registro original de procedência, gravado em `words.source_record` nas inserções. O fluxo v2 lê o catálogo pelo PostgreSQL. A rota histórica `/legacy` e o Laravel legado continuam usando o arquivo original em seus fluxos próprios.

## Preparar e simular

No diretório `frontend`, use Node.js 24 e configure a conexão Neon pooled em `.env.local`. O comando valida o banco `neondb` e o ID `br-holy-shape-b6jokil2` no próprio servidor. Apenas o ambiente `guessword-dev / guessword-v2-dev` está habilitado.

```powershell
npm run catalog:build -- --check
npm run db:seed -- --dry-run
```

Quando editar entradas editoriais, rode `npm run catalog:build` para regenerar o JSON. O dry-run usa uma transação somente leitura, com um único snapshot. O JSON de saída informa as chaves a inserir, as palavras a atualizar com seus campos e níveis, os registros intactos e o inventário anterior. O campo `content` corresponde a `metadata.curation`. O inventário inclui a distribuição, o SHA-256 dos pares ID/chave ordenados por ID, a impressão das linhas de catálogo, contagens e impressões das tabelas de aprendizagem e o total de favoritos. Nenhum registro pessoal ou credencial é impresso.

## Publicar e conferir

```powershell
npm run db:seed
npm run db:seed
```

O primeiro comando usa a chave lexical única para reconhecer palavras existentes. Insere ausentes e atualiza apenas nível, definições, exemplos, tradução do exemplo, classe gramatical e metadados no namespace de curadoria. A atualização preserva ID, palavra, chave, origem, data de criação e outros metadados. O timestamp de atualização só muda para linhas com diferenças nesses campos. Chaves fora do catálogo ou origem divergente interrompem a execução.

Na transação de publicação, o comando compara os IDs/chaves existentes, todos os campos publicados e as impressões do histórico, sessões, progresso com revisões e favoritos, desbloqueios e listas privadas com seus itens. As impressões são comparadas enquanto as tabelas relevantes estão protegidas contra escrita concorrente. Uma diferença de integridade provoca rollback. A segunda execução deve reportar 0 inserções, 0 atualizações e 600 linhas intactas, com a mesma impressão do catálogo, incluindo timestamps. O alias `db:seed:curated` executa o mesmo script.

O seed usa `DATABASE_URL`. Drizzle continua usando `DATABASE_URL_UNPOOLED` para migrations. Esta publicação não exige migration.
