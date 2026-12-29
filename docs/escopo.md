# Cardume

App desktop local para um time de devs trabalhar com agentes de IA versionados no Git.
Cada dev roda o Cardume na própria máquina, usando as próprias contas do Claude Code e do Codex.
Os agentes, as skills e os workflows ficam num repositório compartilhado: um `git pull` e todo mundo está com a mesma versão.

## Escopo

Dentro:
- Projetos ligados a pastas do computador, com chats separados por projeto (como o Claude).
- Aba de Agentes: criar e editar agentes (instruções, skills, motor e modelo), cada um numa pasta escolhida ao criar.
- Aba de Workflows: sequências simples de agentes.
- Botão "Carregar": atualiza agentes, skills e workflows de uma pasta com Git (`git pull`).
- Aba de Agenda: um agente ou workflow roda sozinho num projeto em horários escolhidos (só com o app aberto).
- Aba de Navegador: navegador embutido com os logins feitos nele (Zendesk, Jira...), usado pelos agentes com `navegador:` e aberto também ao lado de qualquer conversa.
- Aba Escritório virtual: a planta com cada agente numa mesa, em tempo real, e o que se faz a partir dela (quadro de tarefas, equipes, reuniões e jornal do dia).
- Time de suporte: assistente que monta, numa pasta de agentes, o time que analisa chamados (Zendesk, código, SQL) e leva a correção até o PR,
  com uma base igual para todas as equipes e um perfil com o que é de cada uma.
- Conta do GitHub: login do `gh`/`git` da máquina ou token pessoal, para clonar e escolher repositórios.
- Hub do time (subaba **Hub do time** das abas Agentes e Skills): pastas por produto onde o time publica, avalia, comenta e instala agentes e skills. Opcional, com servidor próprio (abaixo).

Fora (não implementar):
- Gatilhos por evento (webhook, push, e-mail). A agenda é só por horário.
- Conectores de e-mail, Slack e afins.
- Servidor próprio ou sincronização em nuvem para os dados do app. Tudo é local; o compartilhamento é pelo Git.
  Única exceção: o hub do time, opcional, que só guarda os agentes e as skills publicados, as notas e os comentários.

## Projetos de referência

O Cardume não é um fork de nenhum deles: é um projeto próprio que vai adaptando e trazendo só o que precisa.
Antes de implementar algo, olhe como estes projetos resolveram:

### Tucano — base do backend
- Repositório: https://github.com/eduwxyz/tucano
- Licença: Apache-2.0. Pode copiar e adaptar código, inclusive para uso comercial.
- Ao copiar um arquivo ou trecho: manter o cabeçalho de licença original, anotar que foi modificado,
  e registrar a origem no arquivo NOTICE na raiz do Cardume.
- O que reaproveitar:
  - Execução do Claude Code e do Codex (iniciar o CLI, ler o streaming, sessão por agente e conversa,
    processo aberto entre respostas).
  - Suporte a várias contas de Claude Code e Codex.
  - Export/import do time em arquivo Markdown (PR #136) como referência para o botão "Carregar".
- O que NÃO trazer: canais, rotinas, conectores MCP, aprovações, memória, computador em Docker, browser.
  A agenda, o navegador e a base de casos do Cardume são próprios, sem código de lá.

### OpenBot — referência de interface
- Repositório: https://github.com/nightly-labs/openbot
- Licença: PolyForm Noncommercial 1.0.0. NÃO copiar código, componentes nem arquivos de estilo dele:
  o Cardume é usado no trabalho, o que conta como uso comercial.
- O que reaproveitar: o visual e a experiência, recriados do zero. Layout, hierarquia, espaçamentos,
  tipografia e a ideia de tema por tokens de cor (o README dele lista os tokens).
- As bibliotecas que ele usa por baixo são livres e podem ser usadas: Kobalte (MIT) e Lucide (ISC).

### AgentOps — projeto irmão
- Repositório: https://github.com/Raikyr4/AgentOps
- Licença: MIT. Partiu do Cardume 0.10.0, e o que cresceu lá voltou para cá: pastas de agentes, agenda, navegador, escritório virtual,
  time de suporte, hub do time e a instalação dos CLIs pelo app. Origem registrada no `NOTICE`.
- Ao trazer algo de lá: nomes do Cardume em tudo (`.cardume/`, `~/.cardume`, `CARDUME_*`, `cardume_*`) e a marca daqui.
- O que NÃO trazer: Logs (Kibana), Ambientes e Qualidade (SonarQube). `logs:` e `sonar:` no frontmatter não têm efeito, mas `saveAgent` mantém as duas
  chaves no arquivo (`CHAVES_MANTIDAS` em `src/core/config.ts`): a pasta pode ser compartilhada com quem usa.

## Stack

- Electron + TypeScript.
- Front: React + Tailwind + shadcn/ui + ícones Lucide.
- Dados locais: SQLite.

## Backend de agentes

- Os agentes rodam pelos CLIs oficiais já instalados e logados na máquina: `claude` (Claude Code) e `codex`.
- A camada de execução cuida de: iniciar o CLI, ler a saída em streaming, manter sessão por conversa, suporte a várias contas.
- Base: a camada de execução do Tucano (ver "Projetos de referência"). O `src/engine` atual é uma versão
  mínima e testada; ao trazer código do Tucano, manter a mesma interface (`runTurn`, `EngineEvent`) e os testes passando.
- Código de terceiros só entra se a licença permitir uso comercial, mantendo os avisos de licença exigidos.
- NUNCA extrair ou reutilizar o token OAuth da assinatura do Claude para chamar a API diretamente. A assinatura só pode ser usada através do Claude Code oficial.
- Contas múltiplas: cada conta é um diretório de configuração separado do CLI (ex.: `CLAUDE_CONFIG_DIR`, `CODEX_HOME`).
  O caso de uso base é 2 contas do Claude + 1 do Codex por dev. O Cardume cadastra a conta, chama o login
  oficial (`claude auth login`, `codex login`) e checa o status, sem nunca ler os tokens (`src/engine/login.ts`).
  Na interface: uma tela de Contas com adicionar, logar, status e conta padrão de cada motor.

## Interface, formatos e regras

A interface, as pastas de agentes, os formatos de agente e workflow, os dados locais e as regras de execução estão no
[CLAUDE.md](../CLAUDE.md), que é o que vale. Este arquivo fica só com o que o projeto é e o que fica de fora.
