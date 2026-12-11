# GuessWord 2.0

Plataforma para estudar vocabulário em inglês do A1 ao C2, com exercícios de digitação, revisão espaçada, biblioteca pessoal e acompanhamento de progresso.

## Arquitetura

A aplicação V2 está em `frontend/`. Ela usa Next.js 16, React 19, TypeScript, Tailwind CSS 4 e OpenUI no dashboard. O servidor usa Better Auth, PostgreSQL no Neon e Drizzle ORM. A aplicação web V2 funciona com esses serviços. O diretório `backend/` contém o Laravel histórico e a rota `/legacy` preserva o frontend histórico.

O catálogo oficial tem 600 palavras e fica em `frontend/src/lib/vocabulary-data-v2.json`. O arquivo `vocabulary-data.json` preserva a fonte histórica. Os níveis são determinados pelo servidor. Dois acertos consecutivos tornam uma palavra conhecida e o nível seguinte abre quando 80% das palavras disponíveis do nível atual estão conhecidas. O intervalo de revisão depende do histórico de tentativas. [Auditoria e distribuição do vocabulário](frontend/docs/vocabulary-content-audit.md).

## Desenvolvimento

Use Node.js 24.x. No PowerShell, a partir da raiz do repositório:

```powershell
Set-Location frontend
npm ci
if (-not (Test-Path .env.local)) { Copy-Item v2.env.example .env.local }
```

Configure `.env.local` com os valores do ambiente de desenvolvimento. O arquivo é ignorado pelo Git.

| Variável | Finalidade |
|---|---|
| `DATABASE_URL` | Conexão pooled para a aplicação e o seed oficial |
| `DATABASE_URL_UNPOOLED` | Conexão direta para Drizzle Kit e verificação das migrations |
| `BETTER_AUTH_URL` | Origem exata da aplicação, como `http://localhost:3000` |
| `BETTER_AUTH_SECRET` | Segredo aleatório e exclusivo do ambiente, com pelo menos 32 caracteres |
| `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` | Par opcional para login pelo Google |

A branch de desenvolvimento já recebeu as migrations e o catálogo. Para conferir o ambiente atual e iniciar a aplicação:

```powershell
npm run db:verify:dev
npm run db:seed -- --dry-run
npm run dev
```

Acesse `http://localhost:3000`. Consulte o guia do seed para publicar alterações editoriais autorizadas. [Seed oficial](frontend/docs/vocabulary-seed.md).

## Validação

```powershell
npm run lint
npm run typecheck
npm test
npm run catalog:build -- --check
npm run build -- --webpack
```

Instale o Chromium do Playwright com `npx playwright install chromium` quando necessário. Para testar o build local com autenticação e Neon real:

```powershell
$env:GUESSWORD_NEON_INTEGRATION = '1'
$env:GUESSWORD_E2E_USE_BUILD = '1'
npm run test:e2e -- --workers=1
```

Os testes verificam o ID da branch isolada antes de escrever e removem as contas temporárias criadas na execução. A verificação de migrations compara o journal aplicado e reproduz todas as migrations numa transação que termina com rollback. [Arquitetura e contratos](frontend/docs/guessword-v2-foundation.md).

## Vercel

O destino é o projeto existente do GuessWord, no domínio `guessword-pi.vercel.app`. A raiz pretendida é `frontend/`. A validação de um Preview isolado e a autorização de promoção precedem qualquer atualização do deployment servido pelo domínio atual. [Procedimento de Preview e produção](frontend/docs/vercel-release.md).
