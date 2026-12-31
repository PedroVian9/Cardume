# Cardume

App desktop local para um time de devs trabalhar com agentes de IA versionados no Git.
Cada dev roda o Cardume na própria máquina, usando as próprias contas do Claude Code e do Codex.
Os agentes, as skills e os workflows ficam num repositório compartilhado: um `git pull` e todo mundo está com a mesma versão.

## Padrão obrigatório para toda mudança

Regras completas e checklist de pronto: [`docs/padroes.md`](docs/padroes.md). Toda mudança inclui, por padrão:

1. **Teste** em `test/*.test.ts`, offline, com os CLIs falsos de `test/fixtures`. `npm run typecheck` e `npm test` passando.
2. **CHANGELOG**: mudança que quem usa percebe ganha uma linha em `## Próxima versão`, escrita para o usuário
   (ela aparece em Ajuda → Histórico de versões). Refatoração, teste e CI não entram.
3. **Documentação no mesmo PR**: este arquivo, o README, a tela de Ajuda e o `NOTICE` acompanham o comportamento.
4. **Dados antigos continuam valendo**: banco só muda de forma aditiva; formato antigo de agente e workflow continua sendo lido.
5. **Português** na interface, nos comentários, na documentação e nos commits; nomes de código em inglês,
   exceto os campos que espelham os arquivos da equipe.
6. **Fora do escopo, pare e pergunte** (ver "Escopo" abaixo).

## Escopo

Dentro:
- Projetos ligados a pastas do computador, com chats separados por projeto (como o Claude).
- Aba de Agentes: criar e editar agentes (instruções, skills, motor e modelo), cada um numa pasta escolhida ao criar.
- Aba de Workflows: sequências simples de agentes.
- Botão "Carregar": atualiza agentes, skills e workflows de uma pasta com Git (`git pull`).
- Aba de Agenda: um agente ou workflow roda sozinho num projeto em horários escolhidos (só com o app aberto).
- Aba de Navegador: navegador embutido com os logins feitos nele (Zendesk, Jira...), usado pelos agentes com `navegador:` e aberto também ao lado de qualquer conversa.
- Aba Escritório virtual: a planta com cada agente numa mesa, em tempo real, e o que se faz a partir dela (quadro de tarefas, daily, equipes, reuniões e jornal do dia).
  Na esquerda, o **Maestro**: uma conversa com o Claude ou o Codex que arruma o escritório a pedido da pessoa.
- Time de suporte: assistente que monta, numa pasta de agentes, o time que analisa chamados (Zendesk, código, SQL) e leva a correção até o PR,
  com uma base igual para todas as equipes e um perfil com o que é de cada uma.
- Conta do GitHub: login do `gh`/`git` da máquina ou token pessoal, para clonar e escolher repositórios.
- Hub do time (subaba **Hub do time** das abas Agentes e Skills): pastas por produto onde o time publica, avalia, comenta e instala agentes e skills. Opcional, com servidor próprio (abaixo).

Fora (não implementar):
- Gatilhos por evento (webhook, push, e-mail). A agenda é só por horário.
- Conectores de e-mail, Slack e afins.
- Servidor próprio ou sincronização em nuvem para os dados do app. Tudo é local; o compartilhamento é pelo Git.
  Única exceção: o hub do time, opcional, que só guarda os agentes e as skills publicados, as notas, os comentários e o cadastro de quem pode usar.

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

## Stack

- Electron + TypeScript.
- Front: React + Tailwind + shadcn/ui + ícones Lucide.
- Dados locais: SQLite.

## Backend de agentes

- Os agentes rodam pelos CLIs oficiais já instalados e logados na máquina: `claude` (Claude Code) e `codex`.
- A camada de execução cuida de: iniciar o CLI, ler a saída em streaming, manter sessão por conversa, suporte a várias contas.
- Base: a camada de execução do Tucano (ver "Projetos de referência"). Ela fica em `src/engine`; ao mexer nela ou trazer código do Tucano,
  manter a mesma interface (`runTurn`, `EngineEvent`) e os testes passando.
- Código de terceiros só entra se a licença permitir uso comercial, mantendo os avisos de licença exigidos.
- NUNCA extrair ou reutilizar o token OAuth da assinatura do Claude para chamar a API diretamente. A assinatura só pode ser usada através do Claude Code oficial.
- Contas múltiplas: cada conta é um diretório de configuração separado do CLI (ex.: `CLAUDE_CONFIG_DIR`, `CODEX_HOME`).
  O caso de uso base é 2 contas do Claude + 1 do Codex por dev. O Cardume cadastra a conta, chama o login
  oficial (`claude auth login`, `codex login`) e checa o status, sem nunca ler os tokens (`src/engine/login.ts`).
  Na interface: uma tela de Contas com adicionar, renomear (só o nome; a pasta de login fica), logar, status e conta padrão de cada motor.

## Interface

- Visual moderno e limpo, estilo ferramenta de dev. Referência principal: a interface do OpenBot,
  recriada do zero (ver "Projetos de referência").
- Layout em duas colunas:
  - Esquerda: trilho de abas na ordem Projetos, Agentes, Skills, Workflows, Agenda, Escritório virtual e Navegador (o app abre em Agentes), lista do item selecionado abaixo, botão "Carregar" fixo no rodapé com indicador de atualização disponível.
  - Direita: conteúdo. Projetos → chat com seletor de agente ou workflow. Agentes → formulário. Workflows → lista de passos reordenável.
  - As abas Agentes e Skills têm duas subabas acima da lista: **Minhas pastas** (padrão) e **Hub do time** (`Selection.hubKey`).
  - A lista da esquerda recolhe por aba (`cardume:lista-recolhida` no `localStorage`; botão no `NavButtons` ou Ctrl+B); o trilho fica.
  - Topo do conteúdo (`ViewHeader`): voltar, avançar e recarregar (`src/renderer/src/lib/nav.tsx`, histórico no `App.tsx`). Alt+Seta e os botões laterais do
    mouse andam no histórico de telas; F5 relê os dados e monta de novo só as telas do hub (o Ctrl+R do Electron recarrega a janela).
- Um erro ao desenhar fica preso em `TelaSegura` (`components/ui/tela-segura.tsx`), em volta do conteúdo e do app: tela nova não precisa de outra, mas nunca a tire dali, senão a janela fica preta.
- Tema escuro por padrão, cores definidas como tokens (canvas, sidebar, surface, text, textMuted, border, accent, success, warning, danger).

## Pastas de agentes (versionadas em cada pasta)

O repositório do Cardume contém só o código da ferramenta. Agentes, skills e workflows NUNCA são commitados aqui.
Não existe um repositório único escolhido no começo: cada agente, skill e workflow mora numa **pasta**, escolhida
no formulário ao criar (a de um projeto, a de um repositório da equipe ou qualquer outra). Depois de criado, a pasta
fica fixa; para mudar, crie de novo na outra. Código em `src/core/library.ts` (leitura e junção das pastas).

- Numa pasta comum (um projeto) os arquivos ficam em `<pasta>/.cardume/agents|skills|workflows`. Se a pasta é um
  repositório Git, o `.cardume/` vai junto no repositório do projeto e qualquer um que clonar recebe os agentes.
- Repositório da equipe no formato antigo (`agents/`, `skills/` ou `workflows/` na raiz, sem `.cardume/`) continua
  sendo lido e gravado na raiz (`folderRoot`).
- A lista de pastas fica nos dados locais (`pastasAgentes`: caminho + URL de onde foi clonada). Entram nela:
  a pasta escolhida ao criar um item, uma pasta adicionada à mão ("Adicionar pasta"), um repositório clonado ou criado
  pelo Cardume (`cloneRepo`, `createRepo`, `useRepo`) e, sozinhos, os projetos que já têm `.cardume/` (ao abrir o app e ao
  adicionar o projeto). "Tirar da lista" não apaga arquivos.
- O antigo `configRepo` (um repositório só) vira a primeira pasta da lista na primeira vez que o app abre
  (`migrateConfigRepo`, `src/core/config-repo.ts`), e as conversas de agente dele passam a apontar para a pasta. Não tem volta: a 0.14.2 não acha
  mais essas conversas nem o que está em `.cardume/` (o CHANGELOG avisa).
- Mesmo nome em pastas diferentes é permitido. A resolução é sempre "da mesma pasta primeiro" (`scopedConfig`):
  o agente de um alvo com `pasta` vem dessa pasta; sem `pasta`, vem da pasta do projeto da conversa; as skills de um
  agente e os agentes dos passos de um workflow vêm primeiro da pasta dele, depois das outras.
- Na barra lateral, agentes, skills e workflows ficam agrupados por pasta (como as sessões), com Carregar, Enviar,
  Abrir pasta e Tirar da lista no menu do grupo.
- Quem ainda não tem repositório da equipe pode criar um do zero em "Adicionar pasta": `git init`,
  pastas `agents/`, `skills/` e `workflows/` e um README (`initRepo`, modelo em `src/shared/template.ts`),
  com a URL de um repositório vazio como remoto opcional. O primeiro envio cria o branch no remoto.
- Skill nova no formulário já começa com um esqueleto (Quando usar / Procedimento / Regras / Resultado esperado).

Estrutura de uma pasta (em `.cardume/` num projeto; na raiz num repositório da equipe no formato antigo):

```
<pasta>/.cardume/
  agents/       backend.md, frontend.md, qa.md
  skills/       <nome>/SKILL.md (ou <área>/<nome>/SKILL.md)
  plugins/<plugin>/skills/   opcional: skills no layout de plugin do Claude Code, lidas também
  workflows/    corrigir-tarefa.yaml, novo-projeto.yaml
```

Agente (frontmatter + instruções em markdown):

```markdown
---
nome: backend
motor: claude        # claude | codex
modelo: opus
skills: [backend, testes]
navegador: { sites: [empresa.zendesk.com] }  # opcional: navegador embutido (modo: leitura só abre e lê; `sim` libera qualquer site)
chrome: sim          # opcional: Claude in Chrome (extensão do Chrome do usuário; só no motor Claude)
casos: sim           # opcional: base de casos da pasta (casos_buscar, caso_ler, caso_gravar)
limite: { acoes: 80 }  # opcional: teto de ações por turno (5 a 1000)
---
Instruções do agente...
```

Ferramentas do Cardume para os agentes (servidor MCP `cardume_ferramentas`, mesmo esquema do navegador: HTTP em `127.0.0.1`,
token por turno, código em `src/core/agent-tools.ts`):
- `casos: sim`: base de casos em `casos/<id>.md` na raiz da pasta de agentes (vai junto no Enviar, a equipe vê os casos resolvidos;
  `src/core/cases.ts`). `caso_gravar` mascara dados pessoais e some no nível `leitura`.
- `limite: { acoes: N }`: conta cada ação do agente principal (subagentes não contam); passou, o Cardume para o turno e avisa
  ("continue" segue na mesma sessão).
- As pastas das skills do agente vão ao CLI como pastas extras (`--add-dir` no Claude): os arquivos de apoio são lidos sem pedir.
  A pasta `skills/` da pasta do agente também vai, para o agente criar ou editar uma skill nova ali.

Skills como `/nome` (ponte de skills, `src/core/skill-bridge.ts`, só no Claude):
- A cada turno o runner monta uma pasta temporária (`<tmp>/cardume-skills/<uuid>/.claude/skills/`) e a passa com `--add-dir`: o CLI carrega
  as skills de `.claude/skills` das pastas extras com o nome curto, então `/nome` roda pelo próprio Claude Code, como no terminal.
  Entram as skills das pastas de agentes (a da mesma pasta primeiro) e, quando o turno roda numa conta do Cardume (`CLAUDE_CONFIG_DIR`
  próprio, que não enxerga `~/.claude`), as de `~/.claude/skills` (fora as que a conta já tem), os comandos de `~/.claude/commands`
  (plugin `claude-da-maquina`) e os plugins de `~/.claude/plugins/installed_plugins.json` ligados para o usuário ou instalados para a pasta
  do projeto (`--plugin-dir`). Os plugins sincronizados da organização e os MCPs de `~/.claude.json` não entram (o arquivo guarda segredos).
- Cada skill é uma junção (Windows) ou link para a pasta real. Skill sem `description` não seria carregada pelo CLI: vai uma cópia do SKILL.md
  com nome e descrição e o caminho da pasta real. Apagar a pasta do turno remove só os links (`removeTree` usa `lstat`); pastas de turnos
  com mais de um dia são apagadas na próxima vez.
- A pasta real da skill chamada no começo da mensagem entra no `--add-dir` (arquivos de apoio sem pedir). O link não libera a pasta real:
  o CLI resolve o caminho, então ler o apoio de outra skill pede o cartão de leitura.
- No Codex a skill do Cardume chamada com `/nome` vai no próprio pedido (ele só recebe as instruções quando a sessão começa); no Claude sem a ponte,
  nas instruções do turno (`extraSkillsInstructions`).
- O evento `init` do CLI traz as skills carregadas: o runner guarda (`nativeSkills`) e o menu "/" da conversa lista as que não são do Cardume
  ("do Claude").

`logs:` e `sonar:` no frontmatter são chaves de outras ferramentas: não têm efeito aqui, mas `saveAgent` as mantém no arquivo
(`CHAVES_MANTIDAS` em `src/core/config.ts`), porque a pasta pode ser compartilhada com quem usa.

Permissão: é de quem usa a máquina, não do agente. Um único nível por máquina (tela de Contas, dados locais, padrão `editar`) vale para todos os agentes e workflows. O frontmatter do agente não tem esse campo; `permissao:` em arquivo antigo é ignorado.
- `leitura`: claude `--permission-mode dontAsk` + `--allowedTools` com as ferramentas de leitura (`CLAUDE_LEITURA_TOOLS`, com `Skill`) e as do Cardume
  (navegador, casos) + `--disallowedTools Write Edit MultiEdit NotebookEdit Bash PowerShell`, codex `--sandbox read-only`. Gravar e rodar
  comandos é negado sem perguntar. Não usar `plan`: o modo plan recusa as ferramentas MCP (navegador, casos), e o agente agendado não conseguia usar o navegador.
  O `--disallowedTools` é o que segura as skills: o `allowed-tools` de uma skill chamada com `/nome` libera ferramentas por cima do modo
  (testado: no `dontAsk`, uma skill com `allowed-tools: Write` gravava). Sem a ferramenta no turno, nada libera (`CLAUDE_BLOQUEADAS`).
- `editar`: claude `acceptEdits` + `--disallowedTools Bash PowerShell` (e uma nota nas instruções: sem terminal, peça o nível Comandos), codex `workspace-write`.
- `comandos`: claude `acceptEdits` + `--allowedTools Bash PowerShell` (no Windows os comandos vão pela PowerShell), codex `workspace-write`.
- `total`: claude `--dangerously-skip-permissions`, codex `--dangerously-bypass-approvals-and-sandbox`.
- Em `editar` e `comandos` o Claude roda com `--permission-prompts host --permission-prompt-tool stdio`: o que o Claude Code perguntaria no terminal
  chega ao Cardume como `can_use_tool` e vira um cartão no chat (regras puras em `src/engine/host-permissions.ts`, `claudeHostDecision`):
  - `AskUserQuestion` (pergunta de uma skill ou do agente): cartão **O agente perguntou**, com as opções e um campo livre; a resposta volta ao CLI
    (`updatedInput.answers`) e não vira mensagem da conversa (pode ter dado sensível). Espera 10 minutos; sem resposta ou "Dispensar", o agente
    recebe a negativa e pode encerrar com um bloco `pergunta`.
  - Gravação (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`) em caminho protegido (`.claude/skills`, `.claude/agents`...) ou fora das pastas da conversa:
    **Aprovar gravação**.
  - Leitura (`Read`, `Glob`, `Grep`, `LS`) fora das pastas da conversa: **Aprovar leitura**. Aprovar abre a pasta da sugestão de sessão do CLI
    até o fim do turno, só se a sugestão for de leitura e cobrir o que foi pedido (`readGrant`). A liberação fica no Cardume (`liberadas`): nenhuma regra volta para o
    CLI (`updatedPermissions` nunca vai), então cada leitura continua passando pela conferência, e aprovar uma leitura não libera comando nem MCP.
    Nunca abre inteira a pasta de usuário, a raiz do disco, `~/.claude`, `~/.codex`, `~/.cardume` ou uma pasta de chaves (`~/.ssh`, `~/.aws`...).
    **Leitura liberada** (Contas, `leituraLiberada` nos ajustes, só desta máquina; `parseReadFolders`): pastas lidas sem cartão, inclusive nos agendamentos
    (como `~/.claude/minha-skill`, a configuração de uma skill). Entram no turno como já aprovadas (`readDirs`); as mesmas pastas proibidas acima são
    recusadas ao salvar, e `isSensitivePath` continua valendo dentro delas. No `leitura` (`dontAsk` com `Read` liberado) o Claude já lê fora das pastas sem perguntar.
  - Outra ferramenta (MCP registrado na conta, web): **Aprovar ferramenta**, só aquela vez.
  - Comando (`Bash`, `PowerShell`): só no nível `comandos` (os da lista de aprovação e os que o próprio CLI ainda quer confirmar); no `editar`, negado.
  - Credenciais nunca, nem com aprovação (`isSensitivePath`): `.credentials.json`, `.claude.json`, arquivos da raiz de `~/.claude`, `~/.codex`, `~/.cardume`
    e da pasta da conta, as pastas das contas fora de `skills/` e `plugins/`, chaves e logins de outros programas (`SECRET_DIRS` e `SECRET_FILES`: `~/.ssh`, `~/.aws`,
    `~/.config/gh`, `~/.netrc`, perfis dos navegadores...), os dados do app (bancos, cofre e os cookies do navegador embutido) e, fora da pasta da conversa, `.env*` e
    chaves privadas; `Grep` na pasta de usuário ou de configuração também.
  - Todo caminho é conferido duas vezes, como foi escrito e para onde leva de verdade (`realpath`: links e junções), e o cartão mostra o destino quando difere.
    No `Glob` e no `Grep` valem também o `pattern` e o `glob` (`../../.ssh/**`); padrão que não dá para conferir é negado.
  - Isso vale onde o CLI pergunta (`editar` e `comandos`). No `leitura` (`dontAsk`) e no `total` o Claude Code decide sozinho, sem passar por aqui.
  Mesmo fluxo e mesma fila da aprovação de comandos (um cartão por vez por conversa; 2 minutos, ou 10 numa pergunta). No `leitura` não há cartões.
- O que a permissão recusou no turno (`permission_denials` do resultado) aparece numa mensagem da conversa, com a dica de como liberar (`denialText`).
  O que a pessoa negou ou dispensou num cartão não entra (o motor tira pelo `tool_use_id`): não foi a permissão da máquina.
- Enquanto um cartão espera, a linha de atividade da conversa diz "Esperando a sua resposta…".

Workflow:

```yaml
nome: corrigir-tarefa
descricao: Corrige a tarefa e testa   # opcional, aparece no chat
passos:
  - agente: backend
    respostas:                        # opcional: campos que o agente devolve num bloco JSON no fim
      corrigido: sim/nao              # tipos: sim/nao | numero | [opções] | texto
      arquivos: numero
      status: [aprovado, reprovado]
  - agente: qa
    se:                               # opcional: falsa → passo pulado
      todas:                          # ou "alguma"
        - corrigido: sim
        - arquivos: "> 0"
    motor: codex                      # override opcional: outro motor que o do agente
    modelo: sonnet                    # override opcional (também: esforco)
    instrucao: |                      # opcional: texto normal, sem variáveis
      Teste a correção e descreva o que validou.
    recebe: [pedido, anterior]        # opcional; este é o padrão
```

Workflow, campos do passo:
- `agente` (obrigatório), `motor`, `modelo`, `esforco`.
- `motor`: `claude` ou `codex`, só quando o passo deve rodar em outro motor que o do agente. Nesse caso o modelo e o
  esforço do agente não valem (são do motor dele): o passo usa os próprios ou o padrão do motor escolhido.
- `instrucao`: o que o agente faz no passo. O que ele recebe vai abaixo, cada parte com título.
- `recebe`: lista de `pedido` (mensagem do chat), `anterior` (saída do passo anterior) e
  `respostas` (respostas dos passos anteriores). Sem a chave: `[pedido, anterior]`.
- `respostas`: mapa `campo: tipo`. Tipos: `sim/nao`, `numero`, lista de opções (o agente escolhe
  uma; fora da lista, conta como sem resposta) e `texto` (não entra em condição).
  Nome do campo: minúsculas, números e `_`; `pedido`, `anterior` e `respostas` são reservados.
- `se`: `todas:` ou `alguma:` com regras `- campo: valor`. Valor sem operador = igual;
  com operador: `"!= x"`, `"> n"`, `">= n"`, `"< n"`, `"<= n"`. Mapa direto (`se: { corrigido: sim }`) = todas.
- Sem variáveis nem expressões digitadas: na interface, campos, operadores e valores saem de listas.
- O "Carregar" e o runner acusam regra com campo que nenhum passo anterior responde ou que não
  combina com o tipo dele (número com `>`, opção que não está na lista).
- Formato antigo ainda é lido: `tarefa` com `{{pedido}}`/`{{anterior}}` vira `instrucao` + `recebe`;
  `se` em texto (`a e b`, `x > 0`) vira regras. Expressão que mistura `e` com `ou` fica como texto
  até alguém refazer no editor. Salvar pelo editor grava no formato novo.

Regras:
- Nada de contas, tokens ou dados pessoais nas pastas de agentes.
- "Carregar" = `git pull --ff-only` na pasta + recarregar a lista + mostrar o que mudou. "Enviar" = commit só dos
  arquivos de agentes, skills e workflows da pasta + `git push`.
- Numa pasta de projeto (`.cardume/` dentro de um repositório de código), Enviar nunca leva o código: as alterações,
  os commits "não enviados" e os "novos no remoto" contam só o que está em `.cardume/`; Enviar recusa se o branch não
  existir no remoto ou se houver commits de código ainda não enviados (esses vão pelo fluxo normal do projeto).
  Carregar é o `git pull --ff-only` do branch (traz também o código do remoto) e recusa se houver arquivo rastreado
  alterado fora de `.cardume/`.
- O rodapé da conversa (Carregar/Enviar) aparece só quando a pasta do projeto está na lista de pastas e é um repositório Git.

## Primeiro acesso

- Sem senha e sem cadastro: o app só pergunta como a pessoa quer ser chamada (`Welcome.tsx`) e abre. Não voltar a pedir a senha do Windows
  (quem entra com PIN não sabe qual senha usar). O nome fica em `perfil` nos ajustes (`src/main/profile.ts`, regras em `src/shared/profile.ts`),
  muda em Contas → Você e aparece na saudação da sessão nova e no hub.
- O autor no hub sai do token da pessoa; só num hub desta própria máquina é o usuário do sistema (`hubIdentity`, `src/core/machine-login.ts`). Nunca o nome digitado: ele pode mudar ou se repetir.
  `sessao:lembrado`, das versões de teste com login (nunca publicadas), ainda é lido só para isso.
- Depois do nome, `FirstRun.tsx` instala o Claude Code e o Codex e faz o login ali mesmo (o mesmo botão em Contas, `EngineSetup.tsx`). Texto para quem nunca usou um terminal.
  `src/engine/install.ts` roda só os instaladores oficiais (endereços fixos em `INSTALLERS`, nunca vindos da interface), no clique da pessoa, sem Node nem administrador.
  A tela mostra antes o endereço e o comando (`installPlan`), e o script roda só com as variáveis de `cleanEnv` (sistema, pastas do usuário, proxy e certificados):
  é código baixado, e nenhum token do ambiente chega nele.
  Terminou, `widenPath` põe a pasta nova no PATH e `cliVersion` confere se o programa abre. O andamento fica em `lib/install.ts`, fora das janelas.
  Teste sempre com instalador falso: o do Codex mexe no PATH do usuário (registro).

## Dados locais (não versionados)

- Lista de pastas de agentes (`pastasAgentes`): caminho e, se foi clonada pelo Cardume, a URL.
- Mapeamento motor → conta, por máquina (ex.: `claude → conta-1`).
- Uso das contas: a última leitura boa de cada conta em `usoLido` nos ajustes (só porcentagens e datas). Durante um turno, o `rate_limit_event`
  do Claude Code atualiza essa leitura (`src/engine/usage-gate.ts`); a consulta `get_usage` vale 4 minutos e, falhando, espera de 5 min a 1 h.
- Projetos: nome + caminho da pasta.
- Chats: mensagens no SQLite + ID da sessão do CLI, para continuar a conversa depois.
- Perguntas pendentes ficam em `pausas`, uma por chat. A pausa guarda a sessão, o motor, a conta e, em workflows, a definição e o contexto da execução.
- Agenda: tabelas `agendamentos` e `agendamento_execucoes` no banco do app (últimas 50 execuções por agendamento).
- Segredos (token do GitHub, token do hub): cifrados com o `safeStorage` do Electron em `segredo:<nome>` nos ajustes.
  Nunca voltam para a interface, nunca vão para log nem para o ambiente dos agentes.

## Regras de execução

- Prioridade de modelo:
  1. Rodando workflow: override do passo; senão o modelo do agente, ou o padrão do motor quando o passo usa outro motor.
  2. Agente chamado direto no chat: modelo selecionado no chat; o agente entra só com instruções e skills.
     O chat também pode trocar o motor do agente (`chats.motor`): aí o modelo e o esforço do agente não valem
     e a sessão do outro motor não continua. Trocar de alvo descarta o motor escolhido.
- Workflow é sequencial: cada passo recebe o pedido original + a saída do passo anterior (ou a própria `tarefa`).
  Um passo com `se` falso é pulado; fora isso, sem desvios nem laços: a fila é sempre a mesma.
- Dá para refazer o último pedido a partir de um passo: os passos anteriores valem como estão.
- Workflow concluído (o último pedido chegou ao último passo, feito ou pulado) não recomeça com mensagem solta: a interface trava o envio e pede para escolher quem responde (o runner também recusa, só avisando, como segurança para mensagens da fila). Seguem valendo `@agente`, trocar de workflow no seletor e "Refazer". Um workflow parado, com erro ou com pergunta pendente continua aceitando a mensagem como antes.
- Os agentes rodam na pasta do projeto do chat. Na aba Agentes (conversa sem projeto), rodam na pasta do agente
  (conversas de antes das pastas continuam na pasta própria em `agent-chats/<id>`).
- O uso de cada resposta (contexto = entrada + cache, saída e ações) e o total da conversa aparecem no chat. **Nova fase** abre uma
  conversa nova no mesmo projeto e alvo, com o rascunho de passagem (último texto do agente e o pedido para ler a ficha com `caso_ler`).
- A sessão do CLI fica na pasta da conta. Se a conta muda (troca automática por limite) ou a sessão some, o turno de conversa começa uma sessão nova levando no prompt as últimas mensagens do chat (`historicoDaConversa`). Passos de workflow não usam isso: já recebem pedido e saída anterior.
- `@nome` no começo da mensagem chama aquele agente só para aquele pedido. `@nome` no meio do texto é só referência: quem responde continua sendo o alvo do chat, que pode delegar. Ele vem da pasta da conversa primeiro (`scoped`) e usa o modelo, as skills e o navegador dele e a sessão `agente:<nome>` da conversa, e recebe a última resposta de outro autor como contexto. A conta do chat vale só quando o motor é o mesmo. No Planejar, o agente chamado roda em leitura. A mensagem guarda o agente em `chamado` e não conta como pedido do workflow (barra de passos e refazer). Uma pausa pendente tem prioridade, e a conversa de um agente só (aba Agentes) ignora `@`.
- Agentes e passos podem encerrar o turno com um bloco `pergunta` contendo JSON com `pergunta` e `opcoes` opcionais (cada opção é um texto ou `{rotulo, descricao}`; `multipla: true` permite marcar várias). Texto depois do bloco é aceito e mantido. No Claude, a pergunta sai pela ferramenta `perguntar` (servidor MCP local em `src/engine/ask.ts`, só nos turnos que aceitam pergunta): o Cardume intercepta a chamada e a transforma no mesmo bloco; o Codex segue pelo bloco de texto. A configuração dele vai no mesmo `--mcp-config` dos outros servidores do Cardume. O mesmo servidor traz a ferramenta `plano`: a lista de tarefas do Claude (o `claude -p` não tem o TodoWrite) vira o mesmo cartão que o Codex já usava, e as duas ferramentas não aparecem na lista de ações. O app mostra o cartão e deixa a fila aguardando. A resposta retoma a sessão e a conta da pausa. Se a sessão se perdeu, recomeça o passo com o pedido, a pergunta e a resposta. As `respostas` estruturadas só entram nas variáveis quando o passo termina.
- A `perguntar` encerra o turno e fica guardada na conversa; a `AskUserQuestion` do Claude Code, usada por skills, responde no meio do turno (cartão **O agente perguntou**). As duas convivem.
- O modo **Planejar** em **Quem responde** usa Claude ou Codex em leitura na pasta do projeto, com o catálogo e os caminhos das pastas de agentes. Um bloco `proposta` pode indicar um workflow ou propor um novo usando os agentes do catálogo. O clique em **Usar este** ou **Criar e usar** revalida a proposta, grava o YAML novo (em `.cardume/` da pasta do projeto) sem commit quando necessário e roda o workflow com o resumo editado.

## Agenda

- Regra por horários fixos (`09:00`, `14:00`) ou intervalo (5 min a 12 h, com faixa do dia opcional), nos dias escolhidos.
  As regras puras ficam em `src/shared/schedule-rule.ts`; o relógio (`Scheduler`, `src/core/schedule.ts`) confere a cada 20 s.
- Cada disparo abre uma conversa nova no projeto ("nome · dd/mm HH:MM") e manda o pedido pelo runner.
- Horário perdido com o app fechado roda uma vez ao abrir (`recuperar`), nunca a fila toda. Se a execução anterior ainda roda, a nova é pulada.
- Comando que pede aprovação numa execução agendada espera os mesmos 2 minutos e é negado sem ninguém para aprovar.

## Escritório virtual

- Código: tipos e regras puras em `src/shared/office.ts`; móveis, colisão, caminhos e plantas em `src/shared/office-layout.ts`; estado e dados em
  `src/core/office/` (`life.ts` ao vivo, `board.ts` quadro, `rooms.ts` reuniões, `paper.ts` jornal, daily e torneio, `files.ts` arquivos em leitura, `store.ts` tabelas);
  ponte em `src/main/office.ts`; interface em `src/renderer/src/components/office/` e `src/renderer/src/lib/office*.ts(x)`.
- Inspirado no my-virtual-office (AGPL-3.0). É uma reimplementação: nenhum código, desenho, som ou música de lá entra aqui. Os móveis são desenhados
  em código (`furniture.ts`), os sons são sintetizados (`office-sound.ts`) e os personagens são os rostos dos agentes (`AgentFace`).
- Chave de um agente: `nome|pasta` (`agentKey`), a mesma grafia para a mesma pasta. Conversa direta com Claude ou Codex é um visitante.
- Aparência, equipes, tarefas, planta, placar e ajustes são dados locais; nada disso vai para as pastas de agentes.
- O escritório só lê o que o runner já emite. Trabalho novo sai apenas do quadro, das conversas em grupo e do Maestro, sempre pelo runner (contas, permissão e aprovações
  de sempre), dentro de `simultaneas` e `turnosHora` (e do limite da equipe) e nunca com `pausado`. Daily, jornal, torneio e a vida na planta não gastam turno.
- Os agentes pedem ajuda, travam ou passam adiante por um bloco `escritorio` com JSON no fim da resposta (`extractWork`). O pedido a um colega espera o OK da
  pessoa, a menos que a equipe tenha `autonomia: auto`. A revisão segue a equipe (ninguém, um colega ou você) e o revisor da tarefa vale por cima.
- Um agente tem um histórico só (`src/renderer/src/lib/agent-chats.ts`): as conversas diretas com ele abertas na aba Agentes, num projeto ou no escritório são as mesmas,
  lidas da mesma tabela, sem cópia. A aba Agentes, o Histórico dela e a ficha do escritório usam `agentHistory`; em Projetos cada uma continua no seu projeto.
- A aba **Conversa** da ficha (`AgentCard.tsx`) é o próprio `ChatView` com `painel` (sem barra do topo, navegador e painel lateral) e `fixo` (quem responde não muda).
  Não criar outro chat: aprovação, pergunta, fila e anexos vêm dele. As conversas chegam pelo `OfficeProvider` (`conversas`).
- Movimento (`crew.ts`) escreve direto no DOM, fora do React; o loop só existe com a planta aberta e dorme quando nada se mexe (`acorda` religa).
- Cenário (`cena.ts`): piso, paredes, vidros e móveis são pintados num canvas só. Uma peça de móvel que passa da divisa de um quadrado do piso é cortada nela (`split` em `office-iso.ts`), senão o tampo do vizinho a cobre. Mover a câmera só desloca o canvas; ele é repintado quando a folga em volta da tela
  acaba, quando o zoom para e a cada grau do giro. Bonecos, placas e alças continuam no DOM; `tapa` repinta por cima do boneco os móveis que estão na frente dele.
  Zoom e ângulo ficam fora do estado do React (`camera` em `OfficeView.tsx`): não redesenhar a planta inteira por causa deles.
- O que está no chão (bonecos, bicho, linhas) é reposicionado no mesmo efeito que pinta o cenário no giro, nunca no quadro seguinte: atrasado, ele salta longe.
  O bicho não anda enquanto a vista muda (`mexeuEm`) e segue o caminho quando ela para.
- O pulinho de um móvel clicado tem uma altura só por quadro (`crew.salto`), lida pelo cenário, pelo `tapa` e por quem está sentado nele (`Dest.em`): quem desenha móvel
  fora do cenário precisa ler dali, senão um pedaço fica parado no lugar antigo.
- O processo principal manda só o que mudou (`Office.delta`, `applyDelta`), e a interface reaproveita os objetos iguais (`reaproveita`): o `memo` depende disso.
- Tarefa com workflow: `fluxo` em `OfficeTask` (nome, pasta e a situação de cada passo) no lugar de `responsavel` e `etapas`. Roda numa conversa só com o workflow, pelo runner, e gasta um
  turno por passo. Parada ou com erro, continua do primeiro passo que falta (`rerun`); mudar título, detalhes ou condições, ou devolver na revisão, refaz tudo. Workflow sumido ou com problema não começa.
  O quadro manda com `novoPedido` (`Runner.submit`): devolvida ou refeita, a tarefa roda mesmo com o workflow já concluído na conversa. A mensagem solta da pessoa ali continua recusada.
- Execução de workflow ao vivo: `OfficeSnapshot.fluxos` (`follow` em `life.ts`), de qualquer origem (quadro, conversa, agenda). Sem texto de conversa: o resumo de cada passo fica só na tarefa.
  - Os passos saem de `flowSteps` (`src/shared/office-flow.ts`) no processo principal e na interface. `findFlow` acha o workflow como o runner. Um agente chamado com `@` depois do fim não é outra execução.
  - Na planta: trilho no piso entre as mesas dos passos (`flowRoute`, desviando dos móveis), pintado dentro do cenário (`trilho.ts`, chamado por `pintaCena`) para os móveis o cobrirem, e o carrinho
    (`Carros`), que anda no `step` da `Crew`. O trilho só muda quando `fluxos` ou a planta mudam: objeto novo repinta o cenário inteiro. Quem é o próximo passo espera na mesa (`proximos`).
    A placa mostra grande o passo da vez do agente (`FlowStop.vez`) e pequenos os outros; o carrinho parado fica ao lado dela (`estaciona`), nunca em cima do número.
  - `Flow.tsx` tem o resto: fila de rostos, passo a passo, escolha no formulário, faixa no alto e o popup **Workflows**. Ajuste `trilhos` desliga só o trilho e o carrinho.
- Filas, só nas tarefas do quadro (conversas e agenda nunca esperam nem seguram ninguém; a planta avisa quando dividem a pasta, `OfficeSnapshot.juntos`):
  - Por projeto (`umPorProjeto`, `holder` em `board.ts`): uma tarefa por vez na mesma pasta. Partes e pedidos de ajuda contam como a tarefa de origem (`root`). Pergunta em aberto continua com a pasta;
    travada ou esperando a revisão da pessoa, libera. Quem continua uma conversa (devolvida, resposta de colega) passa por `goOn`: com a pasta ocupada, o texto espera em `recado`.
  - Por agente (`umPorAgente`, `src/core/office/queue.ts`): o Runner chama `turnGate` antes de cada turno e emite `vez` enquanto espera; `inicio` só quando a vez chega. O passo fica `fila` e não gasta turno.
    Solto o agente, quem está no meio de uma tarefa passa na frente de quem ainda não começou.
  - O motivo de cada espera sai de `waits()` (`OfficeSnapshot.filas`) e o texto, de `waitText`. Lugar 1 é quem está sendo atendido.
- Maestro (a conversa que cuida do escritório): regras puras em `src/shared/office-maestro.ts`, ferramentas em `src/core/office/maestro.ts`, painel em `Maestro.tsx`, cena na planta em `Batuta.tsx` e
  `src/renderer/src/lib/maestro.ts`. Tudo o que ele faz também se faz à mão; ferramenta nova usa as mesmas funções das telas (`Office`, `saveAgent`, `saveWorkflow`, `Scheduler`), nunca outro caminho.
  - Conversa com alvo `{ tipo: 'maestro', motor }` e `repo_agente` `@maestro`, sempre pelo runner. O CLI roda em `leitura` (sem gravar arquivo nem rodar comando); o escritório muda só pelas ferramentas do servidor
    `cardume_ferramentas` (escopo `escritorio`). O motor é escolhido ao começar e não muda. Ele não é visitante na planta nem entra nas filas.
  - Permissão: vale o nível da máquina. No `leitura` somem as ferramentas de `GRAVAM` (agente, workflow e apagar). `apagar` sempre pede o cartão, inclusive no `total`. A autonomia de uma equipe não sai daqui.
  - Cada turno leva o resumo do escritório e o que a pessoa está vendo (`maestroLook`: "nesta sala"). Com o editor da planta aberto (`editando`), ele não mexe na planta.
  - Tempo de uma ferramenta: `MCP_TIMEOUT_MS` (150 s) no Claude e no Codex, mais que os 2 minutos do cartão (sem ele o Claude Code desiste em 60 s). Se o CLI desistir, o pedido HTTP fecha e o cartão some.
    As ferramentas levam `anthropic/alwaysLoad`, senão o Claude Code as deixa para a busca de ferramentas.
  - A tela não troca enquanto a pessoa escreve ou tem um formulário aberto fora do painel (`ocupada`).
  - Nomes são achados por `findNamed`, que recusa o ambíguo e lista o que existe. Texto de tarefa volta marcado como dado, nunca instrução.
  - Cada ação vira um `MaestroAction` (`maestro-action`), com `foco` para a tela mostrar e, quando dá, desfazer (`Volta`: confere se nada mudou depois, senão recusa). As ações ficam só na memória do app.
  - A tela acompanha uma ação por vez (`maestro.mostra`); desligado o olho, só o `mostrar` leva a tela. O popup que ele abriu sai da frente na próxima ação; o que a pessoa abriu fica.
  - A mesa posta sozinha pela interface usa `officeFitLayout` (grava só se a planta ainda é a que ela leu), para não apagar o que o Maestro acabou de mudar. `novos` são os agentes recém-criados que a interface ainda não leu.
- `office()` é só para a interface ao abrir: ele zera o que já foi mandado, e outra chamada faz a tela perder diferenças.
- Parar ou apagar uma tarefa descarta também a pergunta em aberto da conversa dela (`dropPause`).
- Tarefa com vários agentes: `etapas` (até `MAX_ETAPAS`) em `OfficeTask`, uma por agente, com `ritmo` `ordem` ou `juntos`. Ao começar, cada etapa vira uma tarefa filha (`etapa` e `pai`),
  que nunca aparece solta no quadro; no fim, o `responsavel` tem um turno para juntar tudo. Parte travada é retomada sozinha (`officeStartTask` na filha). Criar e começar é uma chamada só
  (`officeAddTask(t, true)`): se não der para começar, a tarefa não fica criada.
- Popups da planta (`Popup.tsx`): quadro, equipes, daily e agenda abrem no meio, sem escurecer nem parar a planta, com a altura do conteúdo até um teto. Nunca trocar por uma navegação: a tela
  cheia é só pelo botão. Janelas dentro deles usam `Janela` (`bits.tsx`), que ocupa o popup; fora dele é um diálogo comum. Uma placa que não é botão em cima da planta não pode segurar o clique.
- O recorte de uma sala (`src/shared/office-scope.ts`, `roomScope`) vale igual no popup e na tela cheia (`officeEspaco`). Planta de uma sala só e sala comum sem equipe mostram o escritório inteiro.
- Daily: a de uma sala reúne só a gente dela, na mesa clicada, e não conta como a do dia; a geral acontece na mesa `central` (uma por planta, `setCentral`) e conta desde a última geral.
- Agendamentos no escritório: `OfficeSnapshot.agenda` (`src/core/office/agenda.ts`), relida quando a agenda muda (`agendaChanged`). O escritório só mostra; quem dispara é o `Scheduler`.
- Várias salas numa planta (`src/shared/office-spaces.ts`, regras puras): `espacos` (até `MAX_SPACES`, cada um com nome, piso, parede e tamanho de
  `minSide` a `MAX_SIZE`) e `ligacoes` (pares de ids). Planta sem `espacos` é uma sala só (`spacesOf`), então as plantas antigas valem como estão.
  - `corredor: true` é um corredor: pode ser estreito (`MIN_HALL`), nunca recebe mesa e não entra na lista de salas (`roomsOf`). `projeto` liga a sala a um
    projeto: o pedido rápido a quem tem mesa nela começa nele. Na interface as palavras são **sala** e **corredor**.
  - Encostadas e ligadas ganham uma porta que desvia dos móveis; afastadas, um corredor traçado sozinho pelo vazio (`passages`, `passarela` no código). Essa porta
    e esse corredor são calculados, nunca gravados. Parede e vazio não se atravessam (`walkGrid`): sem ligação não há caminho a pé.
  - Plantas prontas com uma sala por projeto em `src/shared/office-plans.ts`: `projectRooms` junta projetos, equipes de mesmo nome e pastas dos agentes;
    `buildProjects` monta os três desenhos. O teste confere que tudo cabe e que se chega a pé a cada móvel.
  - Esticar uma sala empurra as vizinhas daquele lado; encolher puxa. Nunca em cima de outro nem deixando móvel de fora. A origem da planta fica sempre
    em 0,0: quem guarda posição (câmera, personagens) corrige com `originShift`.
- Câmera (`src/renderer/src/lib/office-iso.ts`): para de 15 em 15°, passando por todos os graus no caminho (`viewAt`; 0 = de frente, 45 = diagonal) e vista de cima. `project` e
  `unproject` são inversas em todos os ângulos; móvel, parede e piso saem do mesmo desenho, sem arte por ângulo.
- Fora: provedores além do Claude Code e do Codex, mensageiros e SMS, servidor web próprio e acesso pelo celular.

## Desempenho

- A interface só é avisada quando algo mudou (o relógio da agenda fica quieto sem disparo). Aviso novo no IPC manda a diferença, não o estado inteiro.
- Conversa: `History` é `memo`, abre pelas últimas 40 mensagens e traz as antigas ao subir; o texto ao vivo entra em lotes de 70 ms e só o último bloco é relido
  (`LiveMarkdown`, `src/renderer/src/lib/markdown-blocks.ts`). Não passar função nova a cada render para ele.
- Telas pesadas entram por `lazy` no `App.tsx`; não importar nada delas na barra lateral ou no chat (só tipos).
- `allConfig()` lê as pastas do disco: um turno sempre lê; quem só quer nomes a cada evento usa `recentConfig()` (até 5 s).
- Busca nas conversas em pedaços de 2.000 mensagens (`searchMessagesSoon`), sem prender o processo principal. Índice de texto (FTS5) foi medido e descartado: triplicava o banco.

## Navegador embutido

- Código: regras puras em `src/shared/browser.ts`; servidor MCP e ferramentas em `src/core/browser/` (`mcp.ts`, `tools.ts`); abas, scripts da página
  e IPC em `src/main/browser.ts` e `src/main/browser-scripts.ts`; interface em `src/renderer/src/components/browser/BrowserPane.tsx` e `src/renderer/src/lib/browser.tsx`.
- As abas moram no processo principal: cada uma é um `WebContentsView` na partição `persist:navegador` (logins guardados neste computador, separados do
  navegador do sistema). A interface mede a área da página e manda a posição (`browserLayout`); a view fica por cima dessa área.
- A view nativa fica por cima de todo o DOM. Menu, diálogo ou paleta que cruzam a área (portais no `body`) chamam `browserCover`: a página vira uma foto
  e a view sai da frente até fecharem. Arrastar a borda do painel usa o mesmo caminho (uma camada no `body`).
- Sessão: user agent sem `Electron/` e sem o nome do app (SSO), permissões negadas (fora copiar e tela cheia), pop-ups `window.open` na mesma sessão
  (login por janela) e os outros viram abas. Ctrl+L/T/W/R, F5, Alt+setas e Ctrl+Shift+I funcionam com o foco na página.
- Agentes: frontmatter `navegador: { sites: [empresa.zendesk.com] }` (o domínio vale para os subdomínios). A lista falha fechada: vazia ou só com itens inválidos
  (um TLD, `com.br`, uma hospedagem compartilhada) não abre nada, e o Carregar acusa o que não valeu. Só `navegador: sim`, escrito assim, libera qualquer site;
  no formulário isso é uma chave à parte, com aviso.
  A cada turno de um agente com navegador, o runner pede um acesso (`browserAccess`) e o libera no fim do turno, inclusive em pausa e workflow.
  O acesso é um servidor MCP HTTP em `127.0.0.1` (porta aleatória, JSON-RPC, uma resposta JSON por pedido) com um token por turno, só no ambiente do CLI
  (`CARDUME_MCP_CARDUME_NAVEGADOR_TOKEN`). Pedido com `Origin` ou com `Host` errado é recusado.
  - Claude: `--mcp-config` com `Authorization: Bearer ${...}` e `mcp__cardume_navegador` em `--allowedTools` (no nível total não precisa).
  - Codex: `-c mcp_servers.cardume_navegador.url=...` e `bearer_token_env_var` (depois de `exec`; antes de `app-server`). **Ainda não testado com o CLI de verdade.**
- Ferramentas (nomes em português). Leitura: `abas`, `abrir`, `ler`, `elementos`, `captura`, `rolar`, `historico`, `anexo`, `esperar`, `fechar_aba`. Fora do nível
  `leitura`: `clicar`, `digitar`, `escolher`, `tecla`, `requisicao` (GET com a sessão), `consulta` e `baixar`. No nível `leitura` estas nem aparecem e são recusadas no servidor.
  Texto da página vai marcado como dado, nunca instrução; saídas são cortadas (com `inicio` para continuar). Campos de senha são recusados.
  Os scripts rodam num mundo isolado; cookies e tokens nunca voltam para o agente.
- Aprovação por ação: `clicar`, `digitar`, `escolher` e `tecla` pedem o cartão **Aprovar ação no site** a cada vez, com o elemento e o endereço, também nos sites
  da lista (no nível `total`, passam). `requisicao` pede quando o agente não tem lista de sites ou quando o endereço parece uma ação (`looksLikeAction`). Depois de Parar ou do fim do turno, a aprovação não vale.
- Abas do agente: só as que ele abriu nesta conversa. As da pessoa, as de outro agente e as de outra conversa não aparecem nem são alcançadas; uma aba em que a
  pessoa navega pela barra de endereço passa a ser dela. `ler` sem aba usa a última dele, `abrir` sem aba cria uma.
- Endereços: o site é conferido antes da ação, a cada redirecionamento e pelo IP resolvido. Localhost, rede privada e nomes de intranet (`isInternalUrl`) são recusados
  e bloqueados também dentro da página (`webRequest`), a menos que a pessoa libere em Regras dos agentes.
- Interface: "Mostrar a aba que o agente usa" (`seguir`, padrão ligado) troca a aba visível e abre o painel na conversa do agente. "Parar" recusa as
  próximas ações daquele acesso até o turno acabar. Favoritos e `seguir` ficam em `navegador` nos ajustes. "Limpar dados de navegação" apaga cookies e cache da partição.
- Claude in Chrome: `chrome: sim` no agente passa `--chrome` ao Claude e libera `mcp__claude-in-chrome` (no nível `leitura`, só as ferramentas
  de leitura: abas, navegar, ler a página, procurar, console e rede). Usa a extensão no Chrome do usuário, com os logins dele, então o Chrome
  precisa estar aberto com a extensão. No Codex não existe: o turno roda sem ele e avisa na conversa.
- O frontmatter só restringe: `navegador: leitura` (ou `modo: leitura`) deixa só as ferramentas de leitura mesmo fora do nível `leitura`.
- Regras da máquina (menu do navegador, **Regras dos agentes...**, em `navegador.regras` nos ajustes; nunca no frontmatter):
  - `internos`: endereços internos (localhost, rede privada, intranet) que os agentes podem abrir. Vazio, nenhum.
  - `consultas`: endereços onde o agente pode fazer POST de leitura com a sessão (`consulta`: Grafana, WIQL do Azure DevOps).
    Só caminho exato (o `*` vale um trecho), sem parâmetros fora de uma lista segura (`QUERY_SAFE_PARAMS`). Qualquer outro POST é recusado.
  - `baixar`: `baixar` grava um arquivo do site (até 50 MB) dentro da pasta da conversa (padrão `downloads/`), com aprovação no chat a cada arquivo
    (mesmo cartão da aprovação de comandos; nível mínimo `editar`, total aprova sozinho, leitura nega; 2 minutos sem resposta = negado).
  - `mascarar`: troca CPF, CNPJ, PIS, e-mails e tokens no texto que o navegador devolve (`sanitize`, em `src/core/sanitize.ts`). Imagens e arquivos não são mascarados.
- `anexo` lê um arquivo do site (até 15 MB): imagem volta como imagem, HTML vira texto com as imagens embutidas, texto em partes; binário pede `baixar`.

## Time de suporte (do chamado ao PR)

- "Montar o time de suporte" (barra lateral de Agentes e Workflows) abre um assistente em 6 passos (`SupportTeamDialog.tsx`): pasta e ponto de partida
  (o perfil já gravado na pasta, um perfil pronto ou em branco) e motor; Chamados e consultas; Código e versão; Correção e PR; Ferramentas (ferramentas
  da equipe e catálogo de produtos); Revisar (o que é novo, o que atualiza, o que já existe e fica, com a opção de substituir item a item, e as lacunas
  do perfil). Sem commit.
- Base genérica, igual para todas as equipes (`src/core/support-kit.ts`): skills `analise-de-chamado` (com `fontes/`, `metodo/` e `modelos/`),
  `sql-de-suporte` (com `dialetos.md`), `versao-da-correcao`, `parecer-tecnico`, `correcao-de-bug`, `revisao-de-codigo` e `pull-request`.
  O que é de cada equipe fica no **perfil** (`src/shared/support-profile.ts`): vira a skill `perfil-da-equipe`, com o `perfil.yaml` ao lado (de onde
  o assistente relê os valores). Ao atualizar, o `SKILL.md` do perfil é gerado de novo e a seção "Notas da equipe" fica como está.
  Ferramentas próprias de uma equipe sem modelo no Cardume entram nas notas do perfil ou como skills extras na pasta dela.
- **Ferramentas da equipe** (`src/shared/support-tools.ts`, modelos em `resources/support-tools/<id>/`, lidos por `src/core/support-tools.ts`):
  skills opcionais com scripts, guias e dados (`verificador-de-sql`, `comparar-extracoes`, `validar-xml-api`,
  `consultar-requisitos`). A escolhida (`ferramentas:` no perfil) vira a skill `<id>` na pasta e entra só nos agentes de `agentes`;
  agente que já existe ganha a skill sem perder as edições (estado `atualiza` no plano). Desmarcar não apaga nada.
  O `SKILL.md` dos modelos não tem frontmatter (o Cardume gera, com a `descricao` do catálogo) e usa `<pasta desta skill>` nos comandos.
  Os scripts rodam só no nível Comandos; o passo Ferramentas mostra o Python achado (`pythonStatus`, `src/main/python.ts`) e pode pôr
  `python`, `python3` e `py` na aprovação de comandos (aplicado só ao montar). Sem texto de cliente nem caminho de outra máquina nos modelos.
  O que é de uma equipe nas ferramentas fica em arquivos ao lado dos scripts, que começam vazios (`daEquipe` no catálogo): `config.json` e
  `colunas_confirmadas.txt` (verificador de SQL), `repositorios.json` e `pastas.md` (requisitos), `servicos/` e `dados/` (XML; o serviço
  `exemplo-pedidos` é fictício). Substituir a skill troca os scripts e nunca regrava esses arquivos.
- **Catálogo de produtos** (`produtos:` no perfil, equipes que atendem vários produtos): código, nome, apelidos, onde ficam os logs, repositório,
  dependências e notas. Vira a seção Produtos do `perfil-da-equipe` e o arquivo `produtos.md` ao lado; o método de contexto da análise manda
  achar o produto pelos apelidos.
- Perfis prontos em `src/shared/support-presets.ts`: em branco (`DEFAULT_PRESET`), um produto no GitHub e vários produtos no Azure DevOps. Só
  convenções (branch, commit, PR): nenhum endereço, organização, produto, conta, token ou login de pessoa. Um perfil de uma
  equipe de verdade fica no `perfil.yaml` da pasta dela, nunca aqui.
- Agentes (`src/core/support-team.ts`), todos com `perfil-da-equipe`: `analista-de-chamados`, `verificador-de-versao`, `revisor-de-parecer`,
  `redator-de-parecer`, `implementador-de-correcao` e `revisor-de-codigo` (mais as skills das ferramentas escolhidas, em quem as usa).
- O navegador do analista abre só os sites do perfil (`supportSites`); perfil sem endereço, nenhum.
- Scripts: o id de `--servico` vira pasta e é conferido (`pasta_do_servico`); CSV gravado neutraliza o que o Excel leria como fórmula (`celula`).
- Workflows: `analise-de-chamado`, `chamado-ate-pr`, `corrigir-e-abrir-pr`, `parecer-de-bug` e `triagem-de-chamados`.
  `chamado-ate-pr`: análise, versão (`correcao_existe`), revisão (e uma volta se devolvida), implementação com o plano confirmado por `pergunta`,
  revisão de código (e uma volta), commit/push/PR e, se não implementou, o parecer. Implementa só `desfecho: bug` revisado e sem correção existente
  (campo sem resposta conta como diferente).
- Implementar e abrir o PR pedem uma conversa num projeto cuja pasta é o repositório do código e o nível **Comandos**: push e `gh pr create` /
  `az repos pr create` passam pela aprovação. As skills mandam `git add` por caminho (nada de `chamados/`, `downloads/` ou `.cardume/` no commit),
  nunca criar issue, nunca commitar em branch protegida e nenhuma marca de IA no commit, no PR e no branch.

## Hub do time (agentes e skills)

- Subaba **Hub do time** das abas Agentes e Skills, um hub para cada tipo no mesmo servidor. `Selection.hubKey`: `inicio` (vitrine), `meus`, `p:<produto>` ou
  `a:<id>`. A aba continua `agentes` ou `skills`, então o histórico e o F5 valem; um item (`a:`) abre sempre na aba do tipo dele (`tipoOfId`), e a
  lateral lembra a última tela do hub de cada aba. Sem servidor cadastrado ou sem conexão, a subaba avisa e nada mais no app muda.
- Tipos (`HubTipo`): `agente` e `skill`. Ids: agente `<produto>--<nome>`; skill `skill:<produto>--<chave>` (`skillKey`: minúsculas, sem acento, `-`).
  As telas são as mesmas, parametrizadas pelo tipo (`HUB_TXT` em `src/renderer/src/lib/hub.tsx` guarda os textos com o gênero de cada um).
  A skill não tem rosto: usa um ladrilho com o ícone do assunto e a cor do nome (`SkillGlyph` em `parts.tsx`).
- Código: protocolo e regras puras em `src/shared/hub.ts` (`HUB_PROTOCOLO`, limites, `packageProblems`, `scanSecrets`, ordem e selos); servidor em `src/hub/`
  (`store.ts` e `server.ts`, `node:http` e `node:sqlite`; de `src/core/hub.ts` vêm a leitura do pacote e o hash, com o `yaml`; TypeScript que o Node roda direto); entrada `scripts/hub.ts`;
  pacote e instalação em `src/core/hub.ts`; ponte em `src/main/hub.ts`; interface em `src/renderer/src/components/hub/` e `src/renderer/src/lib/hub.tsx`.
- Servidor: `npm run hub`. Variáveis `HUB_PORTA` (4317), `HUB_HOST` (127.0.0.1; `0.0.0.0` abre para a rede), `HUB_DADOS` (`~/.cardume-hub`, banco `hub.db`)
  e `HUB_TOKEN` (só num hub local sem pessoas cadastradas). Tetos por minuto e cotas por pessoa (`POR_MINUTO`, `HUB_LIMITES`): passou, 429.
- Servidor cadastrado por cada pessoa na janela **Servidor do hub** (`HubServerDialog`, `hubSaveServer`/`hubForgetServer`): o endereço fica em `hub.url`
  nos ajustes (`normalizeHubUrl`) e o token no cofre (`segredo:hub`), nunca de volta para a interface. Trocar o endereço sem informar token apaga o
  anterior: o token de um servidor nunca vai para outro. Outra máquina sem HTTPS só com o aceite da pessoa (`semTls`), conferido também a cada chamada. Sem endereço (`configurado: false`), nada vai à rede. Nenhum endereço nem token no código.
  Só pelo código (`npm run dev`), `CARDUME_HUB_URL` e `CARDUME_HUB_TOKEN` valem por cima do cadastrado (`devHub`, `fixo` no status).
  Conexão que não chega a abrir é tentada mais uma vez (uma VPN às vezes perde uma); queda no meio do pedido, só nas leituras.
  API JSON em `/api`: `saude`, `produtos`, `destaques?tipo=`, `agentes` e `skills` (busca, ordem, autor; motor só em agentes), `agentes/:id` e `skills/:id`
  (+ `pacote`, `instalacoes`, `avaliacao`, `comentarios`) e `comentarios/:id`. Id de skill na rota de agentes (ou o contrário) dá 404.
  Pedido com cabeçalho `Origin` é recusado (página web não fala com o hub). Protocolo 3: app e servidor de versões diferentes não se falam.
- Banco: tabela `itens` (com `tipo`, único por tipo, produto e nome) e as filhas (`versoes`, `avaliacoes`, `comentarios`, `instalacoes`) pela coluna `item`;
  mais `pessoas` (login, nome e o hash do token) e `ajustes`. `PRAGMA user_version = 3`. Os esquemas e protocolos 1 e 2 só existiram em desenvolvimento, nunca numa versão
  publicada: o 2 é migrado (`migrarDa2`), e o 1 (tabela `agentes`) é recusado com o aviso de apontar outro `HUB_DADOS`.
- Identidade: um token por pessoa (`npm run hub -- pessoa criar|revogar|listar`), de onde sai quem ela é (`authenticate()` em `src/hub/server.ts`, o ponto único para
  trocar por um SSO). O banco guarda só o SHA-256 do token. Fora do loopback o servidor não sobe sem pessoas cadastradas, e a partir da primeira (mesmo
  que todas sejam revogadas) nenhum cabeçalho vale. Sem ninguém cadastrado, em `127.0.0.1`, vale o que o app declara em `x-hub-usuario` e `x-hub-nome`,
  e pedido vindo de proxy ou com outro `Host` é recusado. O app só manda esses cabeçalhos a um hub da própria máquina: o usuário do sistema não sai dela.
  Para os outros, o autor é um identificador opaco (`publicId`) e o nome cadastrado; o login nunca sai do servidor.
- Conferência do pacote: cada versão tem o SHA-256 do texto canônico (`packageText`, `packageHash`). O app confere o que baixou com o hash do pacote e o da lista de versões, e
  instalar exige o mesmo hash do plano que a pessoa viu.
- Pastas de produto: as mesmas para agentes e skills. Começam com os produtos de `HUB_PRODUTOS_INICIAIS`; qualquer pessoa cria outra ("Nova pasta de produto").
  A contagem vem por tipo (`HubProduct.por`), e a pasta de um produto avisa quando também tem itens do outro tipo.
- Pacote de agente: `agents/<nome>.md` (o arquivo do agente como está) e `skills/<skill>/...` das skills que ele usa (da mesma pasta primeiro).
  Pacote de skill: só `skills/<pasta>/...`, com o SKILL.md (uma pasta, sem agente; ao instalar, o SKILL.md tem de ter o mesmo nome). Só texto,
  até 150 arquivos, 512 KB por arquivo e 2 MB no total; o caminho é conferido no servidor e de novo ao instalar. Antes de enviar, `scanSecrets` bloqueia
  tokens e senhas e avisa CPF, CNPJ e e-mail; o servidor roda a mesma varredura e recusa segredo no pacote, nos textos e nos comentários.
  O que a vitrine mostra (motor, skills, `recursos`, título) o servidor lê do arquivo (`packageMeta`), nunca do que o app declara, e skill no pacote que o agente não usa é recusada. Item com script aparece marcado no card e no plano de instalação.
- Relacionados (`relacionados` no detalhe): a página de um agente liga às skills dele publicadas no hub (pelo nome, a mesma pasta de produto primeiro);
  a de uma skill mostra os agentes publicados que a usam.
- Versões: só quem publicou manda versão nova ou tira do hub; o mesmo nome no mesmo produto e tipo, de outra pessoa, é recusado.
  **Remover do hub** fica à vista para o autor: no menu de cada card de "Publicados por você" e no topo da página do item, com um diálogo que diz o
  que some (versões, notas, comentários e contagem de instalações) e que as cópias instaladas e a do autor ficam.
  Nota de 1 a 5 (uma por pessoa; 0 tira), comentários com um nível de resposta (só o autor apaga). Instalação conta uma vez por pessoa, versão e dia.
- Vitrine (uma por tipo): **Em alta** (`trendScore`: instalações da semana, nota bayesiana, comentários e novidade), **Mais bem avaliados** (`bayesNota`, média com
  3,5 de partida e peso 3) e **Chegaram agora**, sem repetir item entre as prateleiras. Selos de `badgesOf`: em alta, novo, bem avaliado, atualizado.
- Instalar, em dois passos como o time de suporte: plano (cada item novo, igual ou diferente) e gravação. Grava em `.cardume/` da pasta escolhida
  (na raiz num repositório no formato antigo), sem commit; o que é diferente só é trocado se marcado, e nada vem marcado, nem numa atualização.
  O destino é conferido pelo caminho de verdade antes da primeira gravação: link simbólico que leva para fora da pasta é recusado. O registro fica em `hub:instalados` nos ajustes
  (id, tipo, versão, pasta e o endereço do hub; a lista mostra só os do hub configurado), que liga o "versão nova disponível". O instalado é um arquivo
  comum: o frontmatter não ganha campo do hub. Depois de instalar, o agente abre na conversa e a skill no editor.
- Ajustes: `hub` guarda o endereço e o nome mostrado (sem ele, vale o nome do perfil).

## GitHub

- Modo `maquina`: usa o `gh` já logado (lista contas, conta ativa, repositórios) e o autor do `git config`. O Cardume nunca lê o token do `gh`.
- Modo `token`: o token é validado no GitHub antes de salvar e fica no cofre. Um clássico com escopos além de ler e gravar repositórios e listar os da
  organização (`excessScopes`) é recusado, e um gravado antes disso para de ser usado. O `git` do Cardume o recebe por `GIT_CONFIG_*`
  (cabeçalho de autorização só para `https://github.com/`), nunca na linha de comando. Os agentes não recebem o token.

## Aprovação de comandos

- Em **Contas → Aprovação de comandos**, os prefixos locais começam com `git push`, `gh pr create` e `az repos pr create`. No nível **Comandos**, o CLI interrompe o comando que corresponde a uma regra e o chat mostra o comando inteiro e a pasta de trabalho.
- **Aprovar** libera uma tentativa. **Negar**, cancelar, fechar a janela ou deixar passar dois minutos envia uma negativa. Os níveis **Só leitura** e **Editar arquivos** bloqueiam comandos que correspondem à lista. No nível **Total**, o Cardume executa sem suas regras de aprovação.
- O Claude recebe regras `ask` ou `deny` para Bash e PowerShell, e conversa com o host em streaming no nível **Comandos**. O Codex usa `app-server` com a categoria de aprovação de regras habilitada. O Cardume cria um arquivo `cardume-*.rules` na pasta `rules` da conta durante o carregamento da sessão e o remove em seguida.
- Uma aprovação do Codex pode liberar o comando fora do sandbox. O cartão aceita comandos simples. Envie uma publicação por vez e use `--body-file` para textos de PR com várias linhas. Regras de prefixo cobrem invocações que o CLI reconhece. A garantia contra publicações indiretas depende de permissões no servidor Git e de credenciais de publicação controladas por uma pessoa.
- Para testar com CLIs autenticados, rode `node scripts/try-approvals.ts claude` e `node scripts/try-approvals.ts codex`. O teste usa `git push -h` em uma pasta temporária e nega todos os pedidos.

## Ordem de construção

1. Motor do chat sem interface: rodar `claude` e `codex` numa pasta, ler o streaming, retomar sessão, alternar conta.
2. Pastas de agentes + leitura de agentes, skills e workflows + botão "Carregar".
3. Interface: layout de duas colunas, projetos e chats.
4. Aba de Agentes (formulário que grava o arquivo).
5. Aba de Workflows e execução sequencial.
