# Operação do GuessWord 2.0

Guia para quem mantém o site: ambientes, lançamento, reversão, backup e rotina. Os comandos são para o PowerShell, a partir de `frontend/`.

## Visão geral

O navegador fala com uma aplicação Next.js na Vercel, que executa em São Paulo (`gru1`). Ela usa o Better Auth para contas e o Drizzle para o banco PostgreSQL no Neon, também em São Paulo. A recuperação de conta usa [códigos](account-and-learning.md#códigos-de-recuperação), sem e-mail. O Resend é uma integração opcional, hoje desligada. O diretório `backend/` (Laravel) pertence à V1 e não é usado.

| | Production | Preview e desenvolvimento |
|---|---|---|
| Endereço | `https://guessword-pi.vercel.app` | endereço da branch, ou `localhost:3000` |
| Branch Neon | `production` · `br-twilight-scene-b60nxwsh` | `guessword-v2-dev` · `br-holy-shape-b6jokil2` |
| Conexão da aplicação | com pool | com pool |
| Dados | contas reais | somente contas sintéticas |

As duas branches ficam no projeto Neon `long-band-55477868`, banco `neondb`. O build confere a branch antes de compilar e para se ela não for a do ambiente.

## Variáveis de Production

| Variável | Conteúdo | Origem |
|---|---|---|
| `DATABASE_URL` | conexão com pool da branch `production` | script |
| `BETTER_AUTH_SECRET` | aleatório, exclusivo de Production | script |
| `BETTER_AUTH_URL` | `https://guessword-pi.vercel.app` | script |
| `CRON_SECRET` | aleatório, exclusivo de Production | script |
| `RESEND_API_KEY` | opcional: chave com permissão apenas de envio | você digita, com `--email` |
| `AUTH_EMAIL_FROM` | opcional: `GuessWord <conta@seu-dominio>` | você digita, com `--email` |

Não crie `DATABASE_URL_UNPOOLED` na Vercel: a conexão direta serve só para tarefas administrativas. `NEXT_PUBLIC_API_URL` pertence à V1 e deve ficar enquanto a V1 puder ser reativada.

```powershell
node scripts/setup-production-env.mjs --dry-run
```

```powershell
node scripts/setup-production-env.mjs
```

O script cria só o que falta. Não substitui, não remove, não mostra valores e não inicia deploy. Trocar `BETTER_AUTH_SECRET` depois do lançamento desconecta todos os usuários e invalida links pendentes.

O build de Production também para se faltar uma das quatro primeiras variáveis ou se só uma das duas do Resend existir. Assim, um push antecipado na `main` não substitui a V1 por uma versão incompleta.

## Páginas públicas

São duas: `/privacidade` e `/excluir-conta`. Os textos descrevem o que o código faz e não dependem de configuração. Ao mudar os dados guardados, a exclusão ou os serviços externos, atualize as duas na mesma alteração.

### Pendência: responsável e canal de contato

**Situação em 28/12/2026: não definido.** A política ainda não informa quem responde pelos dados nem como falar com essa pessoa. Nada aparece na página sobre isso, e nenhum build depende disso.

- **LGPD, [art. 9º, III e IV](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm):** a pessoa deve ter acesso à identificação e às informações de contato do controlador.
- **[Resolução CD/ANPD nº 2/2022](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022), art. 11:** o agente de pequeno porte não precisa indicar encarregado, mas deve oferecer um canal de comunicação. Pessoas naturais podem se enquadrar (art. 2º), salvo as exclusões do art. 3º, como tratamento de alto risco.
- As duas normas não definem um formato para a identificação nem para o canal.

Quando o responsável decidir, troque o `null` de `privacyContact`, em `src/features/privacy/privacy-contact.tsx`, pelo nome e pelo e-mail reais. A seção "Responsável e contato" passa a aparecer na política. Os dois dados ficam públicos no site e no histórico do Git. Não use endereço de outro projeto ou empresa. Revise também "Não consegue entrar?" em `/excluir-conta`, para citar o canal.

## Resend (opcional)

Não é necessário para lançar. Use somente um domínio do próprio GuessWord ou seu, nunca o de outra empresa.

1. Crie a conta, adicione um domínio seu e publique os registros DNS que o painel mostrar.
2. Espere o domínio aparecer como verificado. O subdomínio `vercel.app` não pode ser verificado, porque o DNS não é seu.
3. Crie uma chave com permissão apenas de envio. Mantenha o rastreamento de cliques desativado.
4. Informe a chave e o remetente com `node scripts/setup-production-env.mjs --email` e faça outro deploy.

O plano gratuito permite [100 e-mails por dia e 3.000 por mês](https://resend.com/docs/knowledge-base/account-quotas-and-limits). Para testar sem escrever a ninguém, use os [destinatários oficiais](https://resend.com/docs/dashboard/emails/send-test-emails), como `delivered@resend.dev`.

## Lançamento

Pré-requisitos: variáveis criadas, backup feito e ensaiado, **migration `0005` aplicada em produção**, suíte verde e Preview conferido.

A Vercel [promove um Preview refazendo o build, mas promove um build de Production em espera sem refazê-lo](https://vercel.com/docs/deployments/promoting-a-deployment). O caminho escolhido é o segundo: testar exatamente o que vai ao ar.

1. Em **Settings → Environments → Production → Branch Tracking**, desative **Auto-assign Custom Production Domains**. Sem isso, o push na `main` publica direto.
2. Leve a V2 para a `main` por merge normal, sem force push. A Vercel cria um build de Production sem domínio, e a V1 continua no ar.
3. No log do build, confira `Environment production` e `br-twilight-scene-b60nxwsh`.
4. Abra o endereço gerado e confira `/api/health`, `/login` e as páginas públicas. Login e cadastro só funcionam no domínio oficial, porque Production confia apenas em `BETTER_AUTH_URL`. **Não use o smoke test aqui: o banco é o real.**
5. Promova esse build: `vercel promote <url-do-build> --scope vituinhos-projects`.
6. No domínio oficial, crie uma conta sua, responda um exercício, gere os códigos, recupere a senha com um deles e exclua a conta.
7. Em **Schedules**, confirme que `password-resets` está ativo e que a próxima execução respondeu 200.
8. Reative a atribuição automática só quando quiser que todo push na `main` publique.

## Reversão

A V1 é o commit `4f6bc7d` (tag local `guessword-v1`), publicada em `dpl_GGk6Ty2xLjY42xiJ1KsThcBgdJjV`.

```powershell
vercel promote dpl_GGk6Ty2xLjY42xiJ1KsThcBgdJjV --scope vituinhos-projects
```

- O [Instant Rollback](https://vercel.com/docs/instant-rollback) no Hobby só volta ao deployment **imediatamente anterior**. Se houver um segundo deploy da V2, ele já não alcança a V1.
- Um rollback desliga a atribuição automática de domínios. Para voltar à V2, use `vercel promote`.
- Mudar o código não altera o banco. Contas criadas na V2 continuam no Neon e voltam a funcionar quando a V2 voltar. A V1 não as enxerga.
- O progresso da V1 no navegador não é apagado pela V2. A V1 continua a lê-lo.
- **Prazo:** a [retenção](https://vercel.com/docs/deployment-retention) do Hobby é de 30 dias. A V1 é mais antiga e só está protegida por ter o domínio e por estar entre os três últimos builds de Production prontos. Depois da troca, três builds novos podem removê-la. Para preservá-la, atribua antes um endereço próprio: `vercel alias set dpl_GGk6Ty2xLjY42xiJ1KsThcBgdJjV <nome-livre>.vercel.app`. Se ela for removida, um build novo a partir da tag a recria.

Reverta se o login ou o cadastro falharem para todos, se houver perda ou mistura de dados entre contas, ou se os erros 5xx persistirem por mais de 10 minutos.

## Banco

### Migrations

São seis (`0000` a `0005`). A branch de desenvolvimento tem todas. **A de produção tem cinco: falta a `0005_recovery_codes`**, que só cria uma tabela vazia e precisa de autorização. Até lá, o build de Production recusa este código. Para uma nova: gere, aplique em desenvolvimento, teste, faça backup de produção, aplique em produção com a conexão direta e só então publique o código. O build recusa código com migration pendente. Prefira mudanças que a versão anterior tolere, para manter a reversão possível.

### Backup

```powershell
node scripts/backup-production.mjs "$HOME\GuessWord-backups" "C:\Program Files\PostgreSQL\18\bin"
```

Só lê o banco. Cria um `.dump`, um `.sql` e um `.txt` com somas SHA-256 e contagens, em uma pasta acessível apenas ao seu usuário do Windows. Com usuários reais, esses arquivos contêm dados pessoais: guarde-os criptografados e apague os antigos, por exemplo após 30 dias.

O Neon gratuito só permite voltar [até 6 horas](https://neon.com/docs/introduction/restore-window). Faça backup antes de cada migration e pelo menos uma vez por semana.

### Restauração

Use o `.sql`. O `.dump` contém um atributo interno do Neon (`pg_attver`) que outros servidores PostgreSQL recusam.

1. Crie um banco **vazio**, em outra branch ou em um PostgreSQL local. Nunca restaure sobre a produção em uso.
2. `psql -v ON_ERROR_STOP=1 -d <banco-vazio> -f <arquivo>.sql`
3. Compare as contagens com o `.txt`.
4. Para voltar a produção a esse conteúdo, planeje a troca à parte: a trava do build só aceita a branch atual.

## Importação do progresso da V1

As contas da V1 não existem mais: o banco gratuito no Render foi suspenso em 29 de junho de 2026, com exclusão anunciada para 14 dias depois. O progresso pode ainda estar no navegador de cada pessoa. A V2 o encontra, avisa no login e no painel, e importa em `/importar`.

- **Entram:** acertos, erros, sequência e próxima revisão de cada palavra, com os mesmos números de palavra (1 a 600).
- **Não entram:** XP, ranking e as últimas 24 respostas. Continuam no arquivo que a pessoa pode baixar.
- **Repetir não duplica.** A parte importada de uma palavra é o total menos as respostas dadas na V2. Só ela pode ser trocada, e apenas por uma cópia com mais respostas. Cópias de dois aparelhos não são somadas: vale a maior.
- **Com respostas na V2,** a data de revisão e a sequência da V2 prevalecem.
- **O `localStorage` original nunca é alterado.** Os dados são por endereço: só aparecem no domínio em que a V1 foi usada.
- As tentativas importadas não têm data. Contam nos totais, mas não nos gráficos.
- O progresso importado é informado pelo próprio navegador, sem prova. Afeta apenas a conta de quem importa.

Funções da V1 ausentes na V2: XP, ranking, multiplayer e login com Google. Todas dependiam da API antiga, que já não responde. A sequência de dias foi recriada.

## Recuperação de senha

Veja [Conta e aprendizagem](account-and-learning.md#fila-de-recuperação-de-senha). A tarefa agendada também apaga sessões e códigos vencidos e contadores de acesso com mais de um dia, como a política de privacidade informa.

## Limites gratuitos

| Serviço | Limite | Uso previsto |
|---|---|---|
| Neon | 100 CU-horas por mês no projeto, somando as duas branches | a tarefa agendada sozinha usa cerca de 31 |
| Neon | 1 GB por branch | menos de 20 MB hoje |
| Vercel Schedules | 5.000 execuções por período | até 1.488 por ambiente ativo |
| Resend | 100 e-mails por dia | nenhum, enquanto estiver desligado |

Com 0,25 CU, 100 CU-horas equivalem a 400 horas de banco acordado por mês. Quando acabam, o Neon [suspende o banco até o período seguinte](https://neon.com/docs/introduction/plans), e o site para. Em cerca de 70% do consumo, escolha: aumentar o intervalo da tarefa, evitar testes na branch de desenvolvimento ou contratar um plano. O plano Hobby da Vercel é para uso pessoal, não comercial.

## Indisponibilidade

1. `https://guessword-pi.vercel.app/api/health` responde? Ele não consulta o banco: 200 aqui e erro no login indicam problema no Neon.
2. Vercel: **Logs**, filtrando por erros. As mensagens não trazem dados pessoais.
3. Neon: **Monitoring** e consumo do período.
4. Se começou logo após um deploy, reverta primeiro e investigue depois.
5. Só a recuperação falhou: confira nos logs a rota `/api/auth/recovery-codes/recover`. Respostas 400 são códigos recusados e 429 é o limite por minuto. Se o Resend estiver ligado, confira também `password_reset_requests`.

## Primeiras 48 horas

| Quando | Conferir |
|---|---|
| 0 a 15 min | `/api/health`, cadastro, login, um exercício, recuperação com código, `/importar` em um navegador que usou a V1 |
| 1 h | erros 5xx nos logs, duas execuções do Schedule com 200 |
| 6 h | consumo do Neon, backup novo |
| 24 h | contas criadas, erros por rota, consumo do Neon projetado para o mês |
| 48 h | mesma conferência, V1 ainda disponível para reversão, decisão de manter ou reverter |

Não apague a V1, a variável `NEXT_PUBLIC_API_URL` nem a tag nesse período.

## Rotina

- **Semanal:** backup, consumo do Neon e erros na Vercel.
- **Mensal:** `npm audit`, atualização de dependências em uma branch, ensaio de restauração.
- **A cada mudança:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build:local`, E2E e Preview antes da `main`.
