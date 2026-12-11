# Preparação do GuessWord 2.0 para Vercel

A implantação usa o projeto existente vinculado a `Vituinho/GuessWord` e preserva `https://guessword-pi.vercel.app`. A branch candidata ao Preview é `feat/guessword-v2-foundation`. Em 11 de dezembro de 2026, a página pública respondeu HTTP 200 e `/api/health` respondeu HTTP 404. A API de gestão retornou HTTP 403 para a sessão local e o painel solicitou login. As configurações remotas, o Preview e os callbacks ainda precisam ser confirmados com acesso ao projeto.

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
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Par opcional e separado, com callback no Preview | Par de produção, quando habilitado |

Configure as variáveis pelo painel da Vercel, no escopo do ambiente correspondente. Se habilitar Google, registre o callback `/api/auth/callback/google` na origem exata de cada ambiente. O login por e-mail funciona independentemente do Google. Para Drizzle Kit, mantenha `DATABASE_URL_UNPOOLED` na execução administrativa e use a conexão direta do mesmo ambiente-alvo.

Antes de configurar o Preview, confirme nome e ID da branch de Neon exclusiva e seu inventário. Prepare o schema nela com as migrations registradas e disponibilize o catálogo oficial. O seed deste repositório aceita exclusivamente a branch de desenvolvimento autorizada. Para um alvo novo, a publicação do catálogo requer uma identificação explícita e revisada do ambiente, ou uma cópia verificada do catálogo já publicado a partir de uma base sem dados pessoais. Preserve a separação entre desenvolvimento, Preview e produção.

## Verificar o Preview e preparar promoção

- Confirme o build no histórico da Vercel e acesse `/api/health`. Verifique cadastro, login, logout, isolamento, exercícios, biblioteca, revisões e persistência em uma conta temporária no Preview. Se Google estiver habilitado, teste também o callback real.
- Antes de qualquer alteração em produção, confirme a identidade do banco, seu journal Drizzle, esquema e inventário. Registre um ponto de recuperação anterior. Determine se os dados existentes já pertencem à V2 ou ao Laravel. Um ambiente legado exige um plano próprio de transferência de dados.
- Após a aprovação de promoção, aplique somente as migrations necessárias por Drizzle e preserve o catálogo e os registros existentes. Confirme que a revisão aprovada é a servida no domínio público. Mantenha o deployment anterior disponível para reversão do código.

## Evidência local

O build configurado para Vercel passou em Node.js 24.20.0. O Playwright executou cinco testes contra o build e o Neon de desenvolvimento. O journal de desenvolvimento e as duas migrations do repositório coincidiram. A reprodução em transação resultou em 12 tabelas e 104 colunas e foi revertida. O dry-run do catálogo confirmou 600 palavras sem alterações previstas.
