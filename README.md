# GuessWord 2.0

Plataforma para estudar vocabulário em inglês do A1 ao C2, com exercícios de digitação, revisão espaçada, biblioteca pessoal e acompanhamento de progresso.

## Estado do projeto

- A V2 está na branch `feat/guessword-v2-foundation`, publicada apenas como **Preview** na Vercel.
- `https://guessword-pi.vercel.app` continua servindo a **V1**. A promoção da V2 depende de autorização explícita e dos itens em [Pendências para o lançamento público](#pendências-para-o-lançamento-público).

## O que funciona

- **Conta:** cadastro, login, logout, sessão persistente e páginas protegidas. Cada usuário só acessa os próprios dados.
- **Recuperação de conta:** 10 códigos de uso único, gerados em Configurações, permitem criar outra senha sem depender de e-mail. [Detalhes](frontend/docs/account-and-learning.md#códigos-de-recuperação).
- **Senha e exclusão:** em Configurações, o usuário troca a senha (os outros dispositivos são desconectados) ou exclui a conta e todos os seus dados, sempre confirmando a senha. [Detalhes](frontend/docs/account-and-learning.md#senha-e-exclusão-de-conta).
- **Estudo:** exercícios de 20 segundos, com ou sem dicas (primeira letra e, na metade do tempo, a segunda). Sessões de 5, 10, 20, 30 ou 50 palavras sorteadas do nível atual, das palavras conhecidas ou das erradas, além da fila de revisões vencidas.
- **Correção:** o acerto avança sozinho após 1 segundo. O erro fica 5 segundos na tela e o avanço pausa se o usuário interagir com a explicação.
- **Regras:** dois acertos consecutivos tornam a palavra conhecida e o nível seguinte abre com 80% do nível atual conhecido.
- **Biblioteca:** busca e filtros, definições e traduções, exemplos, pronúncia pela síntese de voz do navegador, favoritos, listas privadas e histórico.
- **Progresso:** palavras estudadas, conhecidas e erradas, taxa de acerto, progresso por nível, meta diária, sequência de dias e gráficos de 7, 30 e 90 dias.
- **Progresso da V1:** quem usou a primeira versão importa, em `/importar`, o que ficou no navegador ou em um arquivo JSON. Repetir não duplica e o original nunca é apagado. [Regras](frontend/docs/operacao.md#importação-do-progresso-da-v1).
- **Seus dados:** cópia da conta em JSON e páginas públicas de privacidade e de exclusão da conta.

A classificação **Dominada** ainda não está ativa. A [proposta de regra](frontend/docs/account-and-learning.md) aguarda aprovação.

## Catálogo

O catálogo integrado tem **1.000 palavras**: A1 254, A2 183, B1 167, B2 166, C1 135 e C2 95. Dessas, 414 têm transcrição IPA.

Limites conhecidos:

- A meta registrada é de 2.000 palavras **por nível** e não foi atingida.
- 167 classificações CEFR são estimativas editoriais.
- As 400 traduções de exemplo das palavras novas ([arquivo](frontend/data/vocabulary-expansion/editorial/1000/example-translations.json)) foram redigidas por IA e ainda não passaram por revisão humana.

Evolução sugerida: primeiro uma revisão bilíngue independente das 1.000 palavras (começando pelas estimativas, por C1/C2 e pelas traduções novas). Depois, lotes revisados de cerca de 200 a 250 palavras, priorizando os níveis menores.

## Arquitetura

A aplicação V2 está em `frontend/`: Next.js 16, React 19, TypeScript, Tailwind CSS 4, OpenUI no dashboard, Better Auth, PostgreSQL no Neon e Drizzle ORM. O diretório `backend/` contém o Laravel histórico, que a V2 não usa. A tela antiga (`/legacy`) só responde em desenvolvimento ou com `GUESSWORD_ENABLE_LEGACY=1`.

[Guia de operação](frontend/docs/operacao.md) · [Arquitetura e contratos](frontend/docs/guessword-v2-foundation.md) · [Conta e aprendizagem](frontend/docs/account-and-learning.md)

## Desenvolvimento local

Use Node.js 24.x. No PowerShell, a partir da raiz do repositório:

```powershell
Set-Location frontend
npm ci
if (-not (Test-Path .env.local)) { Copy-Item v2.env.example .env.local }
```

Preencha o `.env.local` (ignorado pelo Git) com os valores do ambiente de desenvolvimento:

| Variável | Finalidade |
|---|---|
| `DATABASE_URL` | Conexão pooled, usada pela aplicação e pelo seed |
| `DATABASE_URL_UNPOOLED` | Conexão direta, usada pelas migrations |
| `BETTER_AUTH_URL` | Origem exata da aplicação, como `http://localhost:3000` |
| `BETTER_AUTH_SECRET` | Segredo aleatório, exclusivo do ambiente, com 32 caracteres ou mais |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Opcional, em par, para login pelo Google |
| `RESEND_API_KEY`, `AUTH_EMAIL_FROM` | Opcional, em par, para também recuperar a senha e confirmar o endereço por e-mail |
| `CRON_SECRET` | Protege a tarefa agendada de limpeza e de reenvio; obrigatório em produção |

Sem `BETTER_AUTH_URL` e `BETTER_AUTH_SECRET` o build falha.

```powershell
npm run dev
```

Acesse `http://localhost:3000`.

## Banco de dados

Somente a branch Neon `guessword-v2-dev` (banco `neondb`, ID `br-holy-shape-b6jokil2`) é usada no desenvolvimento. Nunca rode migrations, seeds ou testes contra a produção.

### Migrations

O schema fica em `frontend/src/server/db/schema.ts` e as migrations em `frontend/drizzle/migrations/` (atualmente `0000` a `0005`).

```powershell
npm run db:generate
```

```powershell
npm run db:migrate
```

`db:migrate` altera o banco apontado por `DATABASE_URL_UNPOOLED`. Confira o alvo antes. Para o ambiente de desenvolvimento, a verificação abaixo compara o journal e reproduz as migrations numa transação desfeita ao final:

```powershell
npm run db:verify:dev
```

### Catálogo

`npm run db:seed` publica a base de 600 palavras. Em um banco que já tem as 1.000, ele é recusado, por desenho. As 1.000 são aplicadas sobre essa base em quatro passos, com um arquivo de backup novo, fora do Git:

```powershell
$backup = Join-Path $HOME 'guessword-editorial-backup.json'
```

```powershell
npm run db:seed -- --editorial-backup $backup
```

```powershell
npm run db:seed -- --editorial-rehearse $backup
```

```powershell
npm run db:seed -- --editorial-apply $backup
```

```powershell
npm run db:seed -- --editorial-verify
```

O ensaio termina em rollback e a aplicação exige o recibo dele. O backup contém dados de aprendizagem de usuários; trate como privado. O seed aceita apenas a branch de desenvolvimento. Publicar o catálogo em outro banco exige liberar esse alvo de forma explícita no código, após revisão. [Seed](frontend/docs/vocabulary-seed.md) · [Compatibilidade do catálogo de 1.000](frontend/docs/catalog-1000-compatibility.md)

## Testes

```powershell
npm run lint
npm run typecheck
npm test
npm run build -- --webpack
```

Instale os navegadores do Playwright com `npx playwright install` quando necessário. Sem variáveis extras, `npm run test:e2e` roda apenas o que não depende de banco. Para a suíte completa, contra o build local e o Neon de desenvolvimento:

```powershell
$env:GUESSWORD_NEON_INTEGRATION = '1'
$env:GUESSWORD_E2E_USE_BUILD = '1'
npm run test:e2e -- --workers=1
```

| Variável | Efeito |
|---|---|
| `GW_COMPAT=1` | Liga a suíte de compatibilidade (Chromium, Firefox e WebKit) |
| `GW_SCREENSHOTS=<pasta>` | Liga a revisão visual e grava as capturas na pasta, fora do repositório |

`study-word-sources.spec` também aceita um PostgreSQL local com `GW_LOCAL_STUDY_TEST=1`; esse ambiente local não é montado pelo repositório.

Os testes conferem o ID da branch antes de escrever e apagam somente as contas temporárias que criaram. O Better Auth limita cadastros e logins por minuto no banco; se um teste receber 429, aguarde um minuto e rode de novo.

### Verificar as contas em um deploy

`scripts/smoke-account.mjs` cria uma conta sintética, testa cadastro, login, sessão, troca de senha e exclusão, confere no banco de desenvolvimento que nada restou e informa cada resultado. Ele recusa o endereço de produção. A partir de `frontend/`, com o CLI da Vercel autenticado para Previews:

```powershell
node --env-file=.env.local scripts/smoke-account.mjs <url-do-deploy>
```

Com `--somente-publico`, roda apenas as verificações que não usam conta.

## Publicar um Preview

Um push na branch `feat/guessword-v2-foundation` gera um Preview no projeto Vercel `guessword` (raiz `frontend/`, Node 24.x). Hoje o Preview usa a mesma branch Neon do desenvolvimento, separada da produção. Antes do push:

1. Rode lint, typecheck, testes e build.
2. Confirme que o banco do Preview é separado da produção e já recebeu as migrations novas e o catálogo. O build na Vercel roda `scripts/check-deploy-database.mjs`, que registra no log a branch Neon usada e interrompe o deploy se faltar migration ou o catálogo estiver vazio.
3. Depois do deploy, confira se o endereço estável já serve o build novo. Se ainda servir o anterior, aponte-o com `vercel alias set <url-do-deploy> <endereço-estável>`.
4. Confira `/api/health`, cadastro, login, um exercício e a persistência do progresso no Preview.

[Procedimento de Preview e produção](frontend/docs/vercel-release.md)

## Pendências para o lançamento público

O build de Production recusa a publicação enquanto faltarem os dois primeiros itens. O passo a passo está no [guia de operação](frontend/docs/operacao.md).

- Migration `0005_recovery_codes` na branch de produção.
- Variáveis de Production, criadas por `scripts/setup-production-env.mjs`.
- Responsável e canal de contato da política de privacidade, ainda não definidos. Não bloqueia o build. [Detalhes](frontend/docs/operacao.md#pendência-responsável-e-canal-de-contato).
- Antes de habilitar o login pelo Google: reautenticação para contas sem senha própria, que hoje não conseguem se excluir.
- Revisão humana do catálogo.
- Limite de requisições nas rotas de vocabulário (login, cadastro e criação de exercícios já são limitados; o volume gravado por conta é limitado).
- Validação em aparelhos reais (teclado virtual, Safari no iOS, leitor de tela).
