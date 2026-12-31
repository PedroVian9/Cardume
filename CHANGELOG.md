# Changelog

## Próxima versão

- **Antes de atualizar:** não dá para voltar à 0.14.2 sem perder coisas de vista. Ela não encontra as conversas com agentes depois que passam para as pastas, nem os agentes guardados em `.cardume/`. Nada é apagado: tudo volta ao atualizar de novo. Para poder voltar, copie antes a pasta de dados do Cardume (no Windows, `%APPDATA%\Cardume`).
- **Primeiro acesso mais simples.** O Cardume pergunta só o seu nome ou apelido e abre, sem pedir repositório. O nome fica neste computador e muda em **Contas → Você**.
- **Instalar o Claude Code e o Codex pelo app.** Quem não tem os programas clica em **Instalar** na janela do primeiro uso (ou em **Contas**), acompanha o andamento e entra na conta ali mesmo, sem terminal. O Cardume roda o instalador oficial de cada um, mostrando antes o endereço e o comando.
- **Pastas de agentes.** Cada agente, skill e workflow mora numa pasta que você escolhe ao criar: a de um projeto (em `.cardume/`), a do repositório da equipe ou qualquer outra. A lista da esquerda agrupa por pasta, cada uma com Carregar e Enviar. O repositório da equipe que você já usa vira a primeira pasta, sem mudar nada nele.
- Num projeto, **Enviar** leva só o que está em `.cardume/`, nunca o seu código.
- **Conta do GitHub** em Contas: use o login do `gh` da máquina ou um token (cifrado neste computador) para escolher e clonar repositórios. Um token com mais poder do que o necessário é recusado.
- Aba **Agenda**: um agente ou workflow roda sozinho num projeto, em horários fixos ou de tempos em tempos, com o app aberto.
- Aba **Navegador**: navegador embutido, com os logins guardados neste computador. No agente, a seção **Navegador** libera o uso e lista os sites (sem lista, nenhum abre). Clicar, digitar e escolher pedem a sua aprovação a cada ação, e o agente só mexe nas abas dele. Em qualquer conversa, Ctrl+Shift+B abre o navegador ao lado do chat, com **Parar** para recusar as próximas ações do agente.
- Navegador: **Regras dos agentes** define consultas e endereços internos liberados, downloads com a sua aprovação e a troca de CPF, CNPJ, e-mails e tokens no texto que chega ao agente.
- Agentes: opção **Claude in Chrome**, para o agente usar a extensão no seu Chrome (só no motor Claude).
- Aba **Escritório virtual**: cada agente ganha uma mesa e aparece trabalhando, esperando você, livre ou cochilando, em tempo real. Clique nele para conversar ali mesmo, ver os arquivos e mudar o visual.
- Escritório virtual: monte salas ligadas por corredores, uma por projeto se quiser, com plantas prontas, móveis, tamanho livre e câmera que gira em qualquer ângulo.
- Escritório virtual: **Quadro** de tarefas que os agentes executam e revisam, **Equipes**, **Conversas** em grupo com ata e o **Jornal** do dia.
- Escritório virtual: clique no quadro branco, no painel da equipe, na mesa ou no relógio e o quadro, as equipes, a daily ou a agenda abrem num popup em cima da planta, só com o que é daquela sala. Dá para arrastar, recolher e abrir na tela cheia.
- Escritório virtual: **tarefas com vários agentes**. Cada um tem a sua parte, um de cada vez ou ao mesmo tempo, e um deles junta tudo no fim. A parte que travar pode ser refeita sozinha.
- Escritório virtual: **Daily** por sala, com a gente dela, e a geral, na **mesa central** que você escolhe em **Editar**. Mostra o que cada um fez, faz e vai fazer, o que está travado e as anteriores.
- Escritório virtual: os agendamentos aparecem no quadro, na daily, na ficha do agente e em cima dele quando falta menos de uma hora.
- Escritório virtual: **Maestro**, uma conversa com o Claude ou o Codex que arruma o escritório por você. Peça "crie um revisor na sala do projeto X e uma tarefa usando o workflow Y" e acompanhe cada ação na planta, com **Ver na planta** e, na maioria, **Desfazer**. Apagar sempre pede a sua confirmação. A lista de agentes fica no ícone de pessoas do painel.
- Escritório virtual: **tarefas feitas por um workflow**. Em **Quem faz**, escolha **Agentes** ou **Workflow**. O cartão acompanha passo a passo e, se parar, **Continuar do passo N** segue de onde ficou.
- Escritório virtual: o workflow aparece na planta, com um trilho entre as mesas dos passos e um carrinho que leva o trabalho. Vale também para os das conversas e da agenda. O botão **Workflows** mostra as execuções.
- Escritório virtual: **fila por projeto e por agente**. Duas tarefas do quadro no mesmo projeto não rodam juntas, e um agente faz uma de cada vez. O cartão diz o que está na frente. As duas regras se desligam em **Ajustes**.
- **Um histórico só por agente**: as conversas com ele são as mesmas na aba Agentes, no escritório e em Projetos.
- **Time de suporte**: um assistente monta, na pasta escolhida, os agentes, as skills e os workflows que analisam chamados e levam a correção até o PR. O que é da sua equipe fica num perfil.
- **Hub do time** (opcional), nas abas Agentes e Skills: publique, avalie, comente e instale agentes e skills num servidor do próprio time (`npm run hub`). Cada pessoa tem o seu token, e o pacote é conferido antes de instalar.
- Skills como `/nome` rodam pelo próprio Claude Code, como no terminal, e as que você já tem na máquina (`~/.claude`) valem também nas contas do Cardume.
- Permissões: gravar ou ler fora das pastas da conversa e usar outras ferramentas agora pede a sua aprovação num cartão, em vez de ser recusado em silêncio. Cada aprovação vale só para aquele pedido. Arquivos de login, chaves, cookies e o `.env` de outros projetos continuam bloqueados, também por atalhos e links. O que a permissão recusou aparece na conversa, com o jeito de liberar.
- Permissões: no **Só leitura** e no **Editar**, uma skill não consegue mais liberar gravação ou comandos por conta própria.
- **Leitura liberada** em Contas: pastas que os agentes leem sem perguntar.
- A pergunta que uma skill faz no meio do trabalho aparece no cartão **O agente perguntou**, e a resposta volta direto para ela.
- Agentes: **Base de casos** (uma ficha por chamado, na pasta de agentes) e **Limite de ações por turno**.
- Workflows: cada passo pode rodar em outro motor que o do agente, e **+ Condição** explica o que falta quando ainda não dá para criar uma.
- Conversa: uso de cada resposta e o total, e **Nova fase**, que abre uma conversa nova já com o resumo da anterior.
- Uso das contas em tempo real, a cada resposta do Claude Code, e a última leitura fica guardada.
- Contas: **Renomear** no menu de cada conta.
- Voltar, avançar e recarregar no topo das telas (Alt+Seta, botões laterais do mouse e F5), e a lista da esquerda recolhe com Ctrl+B.
- Conversas longas abrem e respondem mais rápido, e o app abre lendo menos código.
- Uma cópia só do Cardume aberta por vez: abrir de novo traz a janela que já está aberta.
- Corrige a mensagem da fila que era enviada como resposta quando o agente fazia uma pergunta. Agora ela espera você responder.
- Corrige o **Refazer** de um workflow que tomava uma mensagem mandada com **Enviar agora** como o pedido original. Conversas em que isso já aconteceu continuam como estavam.
- Corrige a skill chamada com `/nome` que o Codex ignorava a partir da segunda mensagem da conversa. Por **Enviar agora** ou na resposta a uma pergunta, ainda não vale.
- Corrige o **Enviar** que falhava quando uma das pastas enviadas tinha ficado vazia (como `skills/` sem nenhuma skill).
- Corrige a janela que ficava preta quando uma tela dava erro. Agora aparece um aviso no lugar.
- Corrige a conta do Codex que aparecia como não logada mesmo depois do login, com uma versão antiga do programa.

## 0.14.2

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

