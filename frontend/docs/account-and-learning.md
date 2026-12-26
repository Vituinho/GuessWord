# Conta e aprendizagem

## Códigos de recuperação

É a forma padrão de recuperar uma conta. Não usa e-mail nem serviço pago. Código em `src/server/auth/recovery-codes.ts`, tabela `recovery_codes` (migration `0005`).

- **Geração:** em /configuracoes, com sessão ativa e a senha atual (`POST /api/auth/recovery-codes/generate`). São 10 códigos de 16 caracteres, com 80 bits aleatórios cada. Gerar de novo invalida todos os anteriores, na mesma transação.
- **Exibição:** só a resposta da geração contém os códigos. O banco guarda um SHA-256 de cada um, combinado com o id da conta. O hash não usa `BETTER_AUTH_SECRET` de propósito: trocar esse segredo não pode invalidar a única forma de voltar à conta.
- **Uso:** em /recuperar, com e-mail, código e nova senha (`POST /api/auth/recovery-codes/recover`). Maiúsculas, hifens e espaços não importam, e O, I e L valem 0, 1 e 1.
- **Efeito:** uma única transação gasta o código, troca a senha, encerra todas as sessões e apaga links de redefinição pendentes. A pessoa não entra automaticamente. Os outros códigos continuam válidos.
- **Enumeração:** conta inexistente, código errado, usado, substituído ou de outra conta recebem a mesma resposta, depois das mesmas consultas. A senha fraca é recusada antes de procurar a conta.
- **Limite:** 5 pedidos por minuto por endereço de rede em cada rota. Não há bloqueio por conta: com 80 bits, adivinhar é inviável, e um bloqueio permitiria a um estranho impedir o dono de recuperar o acesso.
- **Aviso:** o painel pede novos códigos quando restam 2 ou menos.

Limites conhecidos: quem perde a senha **e** os códigos não tem como provar que é dono da conta. O cadastro ainda informa, pela API, que um e-mail já está em uso, porque sem e-mail não há outro canal para avisar. Trocar a senha não invalida os códigos: após um acesso indevido, gere novos também.

## E-mail (opcional)

Sem `RESEND_API_KEY` e `AUTH_EMAIL_FROM`, nada é enviado e as telas não oferecem links por e-mail. Com as duas, a recuperação por link e a confirmação de e-mail aparecem ao lado dos códigos, sem mudança de código.

O servidor usa Better Auth e a API HTTP do Resend. Configurar no ambiente local privado:

- BETTER_AUTH_URL com a origem exata da aplicação.
- BETTER_AUTH_SECRET estável, aleatório e exclusivo do ambiente.
- RESEND_API_KEY com permissão de envio.
- AUTH_EMAIL_FROM com um remetente em domínio verificado no Resend.
- CRON_SECRET aleatório, com 32 caracteres ou mais, para o reprocessamento da fila de recuperação.

Não colocar esses segredos em NEXT_PUBLIC_*. Desativar rastreamento de cliques nos e-mails de autenticação. Sem remetente e chave, o envio fica indisponível. A resposta genérica de recuperação não confirma a existência de uma conta. A aceitação pelo provedor não comprova chegada à caixa postal.

Em /login, escolher “Esqueci minha senha”. O link de redefinição vale 30 minutos. Better Auth verifica validade e consome o token ao trocar a senha, revogando sessões. O link de confirmação de e-mail vale uma hora. Em /configuracoes, solicitar ou repetir a confirmação. A verificação é voluntária para preservar o acesso das contas existentes. Links usam fragmentos e exigem ação explícita. Não registrar URLs, tokens ou dados de sessão em relatórios.

Repetir um link de confirmação já usado responde com sucesso, sem alterar a conta nem abrir sessão: o token é assinado, não armazenado. O token de redefinição é de uso único.

Só quem está na conta pode pedir a confirmação, e somente para o próprio endereço, lido da sessão no servidor. Sem sessão, a resposta é 401 para qualquer endereço.

### Fila de recuperação de senha

O pedido de recuperação grava uma linha em `password_reset_requests` e responde. Isso é igual para qualquer endereço. Procurar a conta, criar o token e chamar o Resend acontece depois, a partir da linha (`src/server/auth/password-reset-queue.ts`). Por isso o tempo de resposta não depende de a conta existir. A fila guarda o endereço digitado, nunca um token. A linha é apagada quando o provedor aceita a mensagem ou quando não há conta.

- **Primeira tentativa:** logo após a resposta, com `after()` do Next.js. É "best-effort": se a instância parar, a tentativa se perde, mas a linha continua na fila.
- **Novas tentativas:** cada pedido de recuperação e `GET /api/cron/password-resets` processam o que estiver vencido. São até 5 tentativas, com esperas mínimas de 1, 5, 25 e 115 minutos. As duas últimas terminam pouco antes de um múltiplo de 30, para não perder a execução por segundos. A rota exige `Authorization: Bearer <CRON_SECRET>`.
- **Agendamento:** `vercel.json` define um [Vercel Schedule](https://vercel.com/docs/schedules) a cada 30 minutos. O recurso está em beta. No Hobby, cada execução começa em algum momento dos 15 minutos seguintes ao horário marcado, então o intervalo entre execuções varia de 15 a 45 minutos. Sem outro pedido que processe a fila, a segunda tentativa pode demorar até 45 minutos, e a desistência ocorre em até cerca de 5 horas. A Vercel não repete uma execução que falhou: a próxima processa a fila. Não manter `crons` junto com `schedules`, porque a rota rodaria duas vezes.
- **Concorrência:** cada linha é reservada de forma atômica por 2 minutos. Execuções sobrepostas ou repetidas não processam a mesma tentativa.
- **Duplicatas:** cada mensagem leva um `Idempotency-Key` formado pelo id do pedido e pelo número da tentativa que criou o link. Se o resultado de um envio ficou incerto (timeout, erro 5xx, processo encerrado), a nova tentativa repete a mesma mensagem, e o [Resend](https://resend.com/docs/dashboard/emails/idempotency-keys) não a envia de novo. Para isso o token é um HMAC do id e da tentativa com `BETTER_AUTH_SECRET`: pode ser recalculado sem ficar na fila. A validade nunca é estendida. Um link já usado, ou com menos de 10 minutos restantes, dá lugar a um novo, com outra chave. Nesses casos ainda pode chegar uma segunda mensagem. O risco cresce com o intervalo do agendamento: em uma simulação do plano Hobby, sem outros pedidos no período, a nova tentativa passou dos 20 minutos de reaproveitamento em cerca de 37% dos casos com 30 minutos, contra 7% com 15. Isso só importa quando o resultado do envio ficou incerto. Uma recusa explícita (4xx, exceto 408 e 409) descarta o link, e a tentativa seguinte cria outro.
- **Limpeza:** a mesma tarefa apaga sessões e códigos vencidos e contadores de acesso com mais de um dia.
- **Desistência:** após a quinta falha, a linha fica como `failed` por 7 dias e o log registra seu identificador, sem o endereço nem a causa. Para tentar de novo, depois de corrigir o provedor: `update password_reset_requests set status='pending', next_attempt_at=now() where status='failed';` Isso autoriza mais uma tentativa. Não zerar `attempts`: o número identifica o link e a chave de idempotência.

O token só nasce no envio, então os 30 minutos contam a partir dele. A mensagem informa o horário limite, em Brasília. A entrega na caixa postal continua dependendo do provedor.

Limite conhecido: o envio usa o mesmo processo e a mesma conexão de banco que atendem outras requisições. Uma medição muito precisa, na mesma instância e no instante exato em que um envio termina, ainda poderia notar uma consulta a mais.

`src/server/auth/mail-flows.test.ts` cobre os dois fluxos e a fila em `npm test`, com a configuração real do Better Auth, banco em memória e rede interceptada. Não usa credenciais nem envia mensagens. Não substitui a verificação no PostgreSQL nem o recebimento real.

## Senha e exclusão de conta

As duas operações ficam em /configuracoes e usam os endpoints do Better Auth, com ajustes no servidor (`src/server/auth/account-guard.ts`).

### Troca de senha

`POST /api/auth/change-password` exige a senha atual. A nova precisa ter de 8 a 120 caracteres, pelo menos uma letra e um número, e ser diferente da atual. A regra (`src/domain/account/password.ts`) vale no formulário e no servidor. O servidor sempre encerra as outras sessões e renova a atual, mesmo que o cliente peça o contrário. Cadastro e redefinição por e-mail continuam exigindo apenas o tamanho.

### Exclusão de conta

`POST /api/auth/delete-user` exige sessão válida, a senha atual e a confirmação `EXCLUIR`. Uma sessão recente não dispensa a senha.

| Dado | Como é removido |
|---|---|
| Perfil, e-mail e meta diária (`users`) | Exclusão da linha |
| Sessões e credenciais (`sessions`, `accounts`) | Na mesma transação |
| Progresso, favoritos e níveis (`user_word_progress`, `user_level_progress`) | Cascade |
| Códigos de recuperação (`recovery_codes`) | Cascade |
| Desafios e tentativas (`study_sessions`, `study_attempts`) | Cascade |
| Listas e itens (`vocabulary_lists`, `vocabulary_list_items`) | Cascade |
| Pedidos pendentes de redefinição de senha (`verifications`) | Na mesma transação |

Uma falha no meio desfaz a transação inteira: a conta, os dados e os pedidos de redefinição permanecem. O catálogo de palavras não é tocado. Um teste confere que toda tabela com `user_id` tem chave estrangeira em cascade; uma tabela nova com dados de usuário precisa seguir essa regra.

### Proteções e limites

- Os dois endpoints aceitam no máximo 5 chamadas por minuto por endereço, no build de produção.
- Requisições com cookie só são aceitas de origens confiáveis. O usuário sempre é o da sessão; identificadores enviados no corpo são ignorados.
- Contas criadas apenas pelo Google não têm senha e não conseguem se excluir. O login pelo Google não está configurado; resolver isso antes de habilitá-lo.
- Fora das tabelas acima: `rate_limits` guarda endereço IP e rota, sem vínculo com a conta, e o histórico de restauração do Neon e os logs da Vercel retêm dados pelo prazo dos provedores. A política de privacidade precisa informar esses prazos.

- O nome tem até 80 caracteres e fotos de perfil são recusadas, também no servidor. Cada conta guarda até 100 listas.
- `GET /api/account/export` entrega à própria pessoa uma cópia da conta, sessões (sem token), progresso, respostas e listas. Senhas e segredos não entram.

## Preferências

A migração 0002 acrescenta users.daily_goal com valor padrão zero (sem meta). As opções são 5, 10, 15 e 20. Um UPDATE autenticado grava o campo. Em concorrência prevalece a última gravação confirmada pelo banco. Uma nova consulta ou navegação atualiza os outros dispositivos. Não há transmissão em tempo real. Metas antigas do localStorage não são enviadas automaticamente, para evitar sobrescrever a escolha de outro dispositivo. Selecionar a meta uma vez em Configurações.

## Política de aprendizagem

Dois acertos consecutivos classificam a palavra como conhecida. O erro ou a desistência explícita zera a sequência e preserva o histórico. Uma palavra conhecida pode precisar de revisão. O painel, a lista e a fila não a tratam como permanentemente aprendida. A promoção continua em 80% das palavras conhecidas, sem regressão.

Sem dicas, a palavra sorteada continua sem pista identificadora. A tentativa inicial sozinha é uma medida fraca de evocação. Depois do erro, ler o significado e o exemplo, ocultar o conteúdo e reproduzir a palavra. O treino local reutiliza a comparação de respostas, sem criar tentativa, avançar nível ou mudar datas. A próxima revisão real continua sendo calculada pelo servidor.

### Proposta para Dominada · pendente de aprovação

Manter a palavra conhecida e exigir três revisões corretas na fila devidas em datas distintas de Brasília, com pelo menos 90 dias entre o primeiro acerto e a última revisão correta. A tentativa mais recente precisa ser uma revisão correta. Usar somente tentativas persistidas, associadas à fila efetiva, sem contar reenvios ou rascunhos. O espaçamento já vem das datas de revisão. A janela longa evita que uma sessão de repetição seja confundida com retenção duradoura. Três datas servem como evidência repetida e são uma hipótese de produto a validar.

Um erro suspende a classificação, preservando a janela histórica. A recuperação exige restabelecer a sequência e concluir uma revisão correta. Sem evidência suficiente, manter a classificação atual. Dominada seria um subconjunto de Conhecida, sem dupla contagem ou mudança na promoção. A regra proposta não está ativa.

## Validação

Executar as suítes funcionais e a de compatibilidade separadamente. O Better Auth persiste o limite de cinco cadastros e cinco logins por minuto no banco. Aguardar pelo menos 60 segundos após a última tentativa antes de iniciar outra bateria. Reiniciar o servidor não limpa esse limite.

Executar o build local com Node 24 e o servidor de testes do Playwright. Com GUESSWORD_NEON_INTEGRATION=1, GUESSWORD_E2E_USE_BUILD=1 e GW_COMPAT=1, usar `npm run test:e2e -- compatibility.spec --workers=1 --trace=off`. Instalar os três motores do Playwright no cache de testes. Usar segredo de teste efêmero. O cenário de recuperação usa tokens de teste para a conta criada pela suíte, sem enviar mensagens. Nunca executar contra produção. Validar entrega em caixa controlada separadamente.
