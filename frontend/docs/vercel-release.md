# Preparação do GuessWord 2.0 para Vercel

Este documento detalha o build e o Preview. Para variáveis de Production, lançamento, reversão e rotina, siga o [guia de operação](operacao.md).

A implantação usa o projeto Vercel `guessword` (time `vituinhos-projects`), vinculado a `Vituinho/GuessWord`, e preserva `https://guessword-pi.vercel.app`, que serve a V1. A branch do Preview é `feat/guessword-v2-foundation`, com endereço estável `https://guessword-git-feat-guessword-v2-foundation-vituinhos-projects.vercel.app`. O Preview usa proteção de deployment da Vercel: entre com uma conta do time ou use `vercel curl`.

Em 23 de dezembro de 2026, o Preview tinha `DATABASE_URL`, `BETTER_AUTH_URL` e `BETTER_AUTH_SECRET` próprios do escopo. Não havia variáveis de Google ou Resend, nem variáveis de banco para Produção. Em 25 de dezembro, Produção continuava sem elas. O log do build mostrou que o `DATABASE_URL` do Preview aponta para a mesma branch Neon do desenvolvimento (`br-holy-shape-b6jokil2`): dados de teste locais e do Preview se misturam, e uma branch exclusiva ainda é recomendada.

As três variáveis estão restritas à branch `feat/guessword-v2-foundation`. O Preview de qualquer outra branch para na checagem do banco (`DATABASE_URL is not configured`) até que as variáveis sejam liberadas para ela no painel da Vercel.

Um deploy feito pela linha de comando deixou o endereço estável fixado manualmente. Depois de cada push, confira qual build ele serve e, se necessário, use `vercel alias set <url-do-deploy> <endereço-estável>`.

## Projeto existente

1. Identifique o projeto pelo domínio em **Settings → Domains** e confirme o repositório em **Settings → Git**.
2. Confirme a branch efetiva de produção e mantenha sua configuração e o domínio atual durante o teste. A branch candidata deve ficar em **Preview**.
3. Use **Root Directory** `frontend`, preset **Next.js** e Node.js **24.x**. O arquivo `frontend/vercel.json` e o `package.json` fixam o comando de build e a versão do Node. A plataforma permite configurar a raiz pelo painel. Registre o estado anterior antes de editar opções compartilhadas pelo projeto.
4. Valide um Preview temporário do código revisado nesse mesmo projeto. Confirme que o deployment aponta para a branch ou SHA esperados e permanece no alvo **Preview**. Use o endereço estável do Preview como origem para autenticação. [Build da Vercel](https://vercel.com/docs/builds/configure-a-build) · [Node.js na Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Deploys por branch](https://vercel.com/docs/git).

## Ambiente e banco

| Variável | Preview | Produção |
|---|---|---|
| `DATABASE_URL` | URL pooled de um banco Neon exclusivo do Preview | URL pooled do Neon de produção |
| `BETTER_AUTH_URL` | Origem HTTPS estável do Preview | `https://guessword-pi.vercel.app` |
| `BETTER_AUTH_SECRET` | Segredo exclusivo do Preview | Segredo exclusivo de produção |
| `CRON_SECRET` | Segredo exclusivo, para executar a tarefa agendada | Segredo exclusivo, obrigatório |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Par opcional e separado, com callback no Preview | Par de produção, quando habilitado |

Configure as variáveis pelo painel da Vercel, no escopo do ambiente correspondente. Se habilitar Google, registre o callback `/api/auth/callback/google` na origem exata de cada ambiente. O login por e-mail funciona independentemente do Google. Para Drizzle Kit, mantenha `DATABASE_URL_UNPOOLED` na execução administrativa e use a conexão direta do mesmo ambiente-alvo.

Antes de publicar no Preview, confirme nome e ID da branch de Neon exclusiva e seu inventário. Prepare o schema nela com as migrations registradas e disponibilize o catálogo oficial. O seed deste repositório aceita exclusivamente a branch de desenvolvimento autorizada. As migrations atuais vão de `0000` a `0004`, e o catálogo tem 1.000 palavras. Para um alvo novo, a publicação do catálogo requer uma identificação explícita e revisada do ambiente, ou uma cópia verificada do catálogo já publicado a partir de uma base sem dados pessoais. Preserve a separação entre desenvolvimento, Preview e produção.

## Verificar o Preview e preparar promoção

- Confirme o build no histórico da Vercel e acesse `/api/health`. Verifique cadastro, login, logout, isolamento, exercícios, biblioteca, revisões e persistência em uma conta temporária no Preview. Se Google estiver habilitado, teste também o callback real.
- Antes de qualquer alteração em produção, confirme a identidade do banco, seu journal Drizzle, esquema e inventário. Registre um ponto de recuperação anterior. Determine se os dados existentes já pertencem à V2 ou ao Laravel. Um ambiente legado exige um plano próprio de transferência de dados.
- Após a aprovação, siga o [roteiro de lançamento](operacao.md#lançamento). O catálogo e as migrations `0000` a `0004` já estão na branch de produção; a `0005` ainda não. Confirme que a revisão aprovada é a servida no domínio público. Mantenha o deployment anterior disponível para reversão do código.

## Agendamento da fila de recuperação

`vercel.json` cria o Schedule `password-resets`, que chama `GET /api/cron/password-resets` a cada 30 minutos com `Authorization: Bearer <CRON_SECRET>`. A Vercel usa o valor de `CRON_SECRET` do deployment atual: ao trocar o segredo, faça outro deploy. Sem o segredo, a rota responde 401 e não acessa o banco.

- **Produção:** o Schedule começa ativo assim que o deployment vira produção.
- **Preview:** começa inativo. Para testar com contas sintéticas, execute uma vez, ou ative por uma hora. O comando precisa do `--git-branch`: sem ele, a CLI age em produção.

```bash
vercel schedules invoke password-resets --git-branch feat/guessword-v2-foundation
vercel schedules enable password-resets --git-branch feat/guessword-v2-foundation --for 1h
```

A documentação consultada não diz se a chamada passa pela proteção de deployment do Preview. Confirme no histórico de execuções que a rota respondeu 200.

**Consumo:** um ambiente ativo faz até 1.488 execuções em um mês de 31 dias, e o Hobby permite [5.000 por período](https://vercel.com/docs/schedules/limits). Produção e Preview ativos o mês inteiro somam 2.976, dentro do limite. Outros projetos do time também contam. Cada execução também acorda o banco. Com suspensão após 5 minutos e 0,25 CU, isso consome cerca de 31 das [100 CU-horas mensais do plano gratuito do Neon](https://neon.com/docs/introduction/plans), antes do uso normal. Se o limite acabar, o Neon suspende o banco até o próximo período. Confira o plano e o consumo antes de ativar em produção. A cada 15 minutos, o custo dobraria.

## Liberação do schema

A migration `0003_study_word_sources.sql` precisa estar aplicada no banco-alvo antes do código que a usa. Sem ela, a criação de exercícios falha. O mesmo vale para `0004_password_reset_requests.sql`: sem ela, a exclusão de contas e a recuperação de senha falham. Ela só cria uma tabela e um índice. A `0005_recovery_codes.sql` cria a tabela dos códigos de recuperação: sem ela, o painel e as configurações falham.

O `buildCommand` de `vercel.json` executa antes `scripts/check-deploy-database.mjs`, uma verificação somente leitura. Ela registra no log do build o banco, o ID da branch Neon, as migrations e o total de palavras, e falha se faltar migration ou catálogo. Também falha se o próprio banco informar uma branch diferente da autorizada para o ambiente, definida em `scripts/deploy-target.mjs`:

| Ambiente | Branch Neon |
|---|---|
| Production | `br-twilight-scene-b60nxwsh` |
| Preview e desenvolvimento local | `br-holy-shape-b6jokil2` |

Em Production, a verificação também falha se faltar variável obrigatória, se `BETTER_AUTH_URL` não for o domínio oficial ou se `src/config/legal.json` tiver campo em branco. Ela lista os nomes, nunca os valores.

Ambiente ausente ou desconhecido interrompe o build. Para repetir a checagem e o build no computador, com o banco de desenvolvimento, use `npm run build:local`.

## Região e conexões

`vercel.json` executa todas as funções, inclusive a rota do Schedule, em `gru1` (São Paulo), a mesma região do banco. O plano Hobby permite uma única região.

`src/server/db/pool.ts` substitui conexões que caem e testa as que ficaram ociosas antes de usá-las. Uma operação já enviada nunca é repetida: ela falha para quem a pediu, porque o banco pode tê-la concluído.
