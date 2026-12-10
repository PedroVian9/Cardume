# Changelog

## Próxima versão

- Quando o Cardume troca de conta por causa do limite no meio de uma conversa, o agente agora recebe as últimas mensagens do chat e não perde mais o contexto (antes ele respondia como se a conversa tivesse acabado de começar).
- `@agente` só chama o agente quando está no começo da mensagem. No meio do texto ("entre no projeto e chame o @operações para...") é só uma referência: quem responde continua sendo o agente do chat, com o avatar e o nome dele.

## 0.14.1

- Depois que um workflow termina, o chat pede que você escolha quem responde (outro workflow ou agente no botão +, ou `@nome`) e não deixa mais uma mensagem solta rodar o workflow de novo. Para repetir o mesmo, use "Refazer" a partir de um passo.

## 0.14.0

- No chat de um projeto, dá para escolher o modelo mesmo quando o agente tem um modelo definido, inclusive um modelo do outro motor (por exemplo, rodar um agente do Claude com um modelo do Codex). A escolha vale só para aquela conversa; ao trocar de agente, volta o modelo do agente.

## 0.13.1

- No chat direto (só o Claude Code ou o Codex, sem agente), a pergunta também aparece como card com opções e a lista de tarefas também é mostrada.

## 0.13.0

- O Claude agora faz perguntas pela ferramenta `perguntar`, igual à do Claude app, e o card aparece sempre, mesmo se o agente escrever mais texto na resposta. As perguntas aparecem como no Claude: opções numeradas com explicação, escolha múltipla quando fizer sentido e a opção de responder em texto livre. Antes, se o agente escrevesse algo depois da pergunta, o JSON aparecia cru na mensagem.
- Quando o Claude deixa um comando rodando em segundo plano, o chat espera o término e mostra a resposta que ele dá ao final. Antes, o turno acabava na hora e o aviso "volto quando terminar" nunca chegava.
- O Claude agora mostra a lista de tarefas (checklist) do trabalho, com o passo atual em destaque, como no Claude app. A lista de comandos que ele roda fica recolhida: aparece só a última ação, e você abre se quiser ver.

## 0.12.0

- O agente chamado com `@nome` aparece na sua mensagem com o avatar e o nome de exibição.
- Cada resposta no chat começa com o avatar e o nome de quem respondeu, também na conversa com um agente só.

## 0.11.0

- Chamada de agente com `@nome` no chat: o agente mencionado responde só aquela mensagem, e a conversa continua com o mesmo agente ou workflow.

## 0.10.0

- Criação do repositório da equipe do zero na tela inicial, já com as pastas de agentes, skills e workflows.
- Skill nova começa com um esqueleto: quando usar, procedimento, regras e resultado esperado.
- Menu de cada agente na lista com Configurar e Apagar.

## 0.9.1

- Código aberto sob a licença MIT, com README, guia de contribuição e política de segurança.
- Tela de Ajuda com primeiros passos, dúvidas frequentes e histórico de versões.
- Lista de tarefas do agente no chat, com a ação em andamento.

## 0.9.0

- Escolha da conta por conversa e indicação da conta em uso.
- Seleção de skills avulsas pelo menu `/` no chat.
- Prévia de imagens e suporte a anexos ao iniciar uma sessão.
- Painel lateral com informações da conversa do projeto.

## 0.8.2

- Indicadores de uso por conta, ícone atualizado e menu de agentes maior.

## 0.8.1

- Acesso direto às contas e aviso do nível de permissão nos chats.

## 0.8.0

- Anexos no chat e links clicáveis para arquivos.
- Nível de permissão definido por máquina.

## 0.7.0

- Modo Planejar para propor workflows.
- Perguntas que pausam o workflow até a resposta do usuário.
- Pedidos de aprovação de comandos direto no chat.

