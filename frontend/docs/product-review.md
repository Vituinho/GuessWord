# GuessWord 2.0 · Revisão de produto

14 de dezembro de 2026 · Base local `83c3acd`

## Decisões de produto

| Área | Evidência e decisão |
| --- | --- |
| Entrada e cadastro | A identidade com Londres, os rótulos e a confirmação de senha já funcionavam. Mantivemos esses elementos. A edição do nome agora usa a sessão do Better Auth. Recuperação de senha depende de entrega confiável de e-mail e continua pendente. |
| Início e EF SET | O resumo acumulado não respondia a “quanto estudei hoje?”. A semana mostra contagens reais dos sete dias, com zero nos dias inativos. A meta é opcional. O histórico agora abre na seção certa. Os dois recursos EF SET continuam separados da avaliação interna. |
| Aprender | Um clique vazio podia registrar erro. Agora a pessoa escolhe explicitamente “Não sei”, com aviso do efeito. Após o prazo, a decisão de expiração continua no servidor. O resultado usa a resposta registrada, inclusive em reenvios. Trocar de fila reinicia o estado visual do desafio. |
| Revisões | A fila vazia não informava quando voltar. A próxima data vem do primeiro agendamento futuro da conta. Uma fila concluída durante a prática oferece saída para o progresso. |
| Vocabulário e listas | Busca, CEFR, favoritos e coleções privadas já atendem à consulta principal. A inclusão em listas ainda exige buscar de novo pela tela de listas. Adicionar diretamente no detalhe é a próxima melhoria recomendada. |
| Progresso | A página é longa no celular. Adicionamos navegação por seção e limpeza dos filtros. Cada ponto dos gráficos era uma parada de teclado. Agora cada gráfico tem uma região rolável e uma tabela com os valores exatos. |
| Configurações | O nome pode ser editado. A meta diária é específica da conta neste navegador. Não há sincronização da preferência entre dispositivos. O curso continua em português para aprendizagem de inglês. Não há opção de idiomas sem conteúdo disponível. |
| Legado | A rota /legacy tem outra autenticação e um jogo separado. Inspeção de código apenas. Nenhuma requisição intencional ao Laravel. |

## Dados e limites

- A consulta semanal usa limites de data em America/Sao_Paulo e o índice por usuário e data de tentativa. O primeiro agendamento usa o índice por usuário e próxima revisão. Não foi necessário migrar nem alterar o catálogo.
- Cada tentativa registrada vale um exercício, inclusive revisão, erro ou tempo esgotado enviado. A meta nunca controla o nível. A semana não representa sequência ininterrupta. A classificação Dominada segue pendente.
- A resposta e o conteúdo completo são liberados pelo fluxo de submissão. A modalidade sem dicas permanece sem qualquer pista sobre a palavra sorteada. Isso limita sua utilidade para recuperação de memória. Antes de alterar a regra, testar com alunos um fluxo de lembrança de palavras previamente estudadas.
- O painel OpenUI continua com dados do servidor. O navegador armazena somente o alvo diário nessa preferência. A opção “Sem meta” não apaga o histórico.
- O controle de acesso a desafios, listas e progresso continua baseado na sessão. A avaliação de segurança inclui a leitura dos handlers e os cenários funcionais de isolamento. Não houve auditoria externa, teste de carga ou medição de Web Vitals.

## Reprodução visual

Em frontend, com build local disponível, defina GUESSWORD_NEON_INTEGRATION=1, GUESSWORD_E2E_USE_BUILD=1 e GW_SCREENSHOTS com um diretório local privado fora do repositório. Execute `npm run test:e2e -- visual.review --workers=1 --trace=off`. O teste exige a branch de desenvolvimento e cria uma conta temporária com e-mail aleatório. Captura 13 vistas em 1440, 1024, 768, 390 e 360 px. O recorte de EF SET corresponde à seção no painel. Compare estrutura e controles, pois a palavra sorteada, as datas e os dados da conta variam.

A suíte usa Chromium com larguras emuladas. Antes de um lançamento, validar Safari e Firefox, teclado virtual e leitor de tela em aparelhos reais. Priorizar recuperação de conta, inclusão de palavras em coleções a partir do detalhe e avaliação pedagógica do modo sem dicas.

## Evidência de validação

- Build Next.js com webpack e typecheck aprovados. ESLint sem erros, quatro avisos em useGameState.ts e um em tailwind.config.js. Vitest com 20 testes aprovados.
- Os cinco cenários originais e a revisão visual passaram em execuções separadas. Dois testes excederam o tempo inicial de abertura do Chromium e passaram com --timeout=180000. O tempo de estudo permaneceu inalterado.
- A primeira revisão visual mostrou que o botão de nova palavra podia quebrar o texto em 360 px. Após empilhar os controles, o teste verificou a altura dos botões e a largura da página nas cinco resoluções. Foram salvas 65 capturas anteriores e 65 finais fora do Git.
- O teste de captura agora usa o driver HTTP do Neon para a identificação da branch e a limpeza verificada. O fluxo de estudo continua transacional. A primeira conta de captura exigiu limpeza individual após queda da conexão, confirmada por leitura posterior.
