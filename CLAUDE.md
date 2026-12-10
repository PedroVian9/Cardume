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
- Aba de Agentes: criar e editar agentes (instruções, skills, motor e modelo).
- Aba de Workflows: sequências simples de agentes.
- Botão "Carregar": atualiza agentes, skills e workflows a partir do repositório de configuração.

Fora (não implementar):
- Automações, rotinas, gatilhos agendados.
- Conectores de e-mail, Slack e afins.
- Servidor próprio ou sincronização em nuvem. Tudo é local; o compartilhamento é pelo Git.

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
- Base: a camada de execução do Tucano (ver "Projetos de referência"). O `src/engine` atual é uma versão
  mínima e testada; ao trazer código do Tucano, manter a mesma interface (`runTurn`, `EngineEvent`) e os testes passando.
- Código de terceiros só entra se a licença permitir uso comercial, mantendo os avisos de licença exigidos.
- NUNCA extrair ou reutilizar o token OAuth da assinatura do Claude para chamar a API diretamente. A assinatura só pode ser usada através do Claude Code oficial.
- Contas múltiplas: cada conta é um diretório de configuração separado do CLI (ex.: `CLAUDE_CONFIG_DIR`, `CODEX_HOME`).
  O caso de uso base é 2 contas do Claude + 1 do Codex por dev. O Cardume cadastra a conta, chama o login
  oficial (`claude auth login`, `codex login`) e checa o status, sem nunca ler os tokens (`src/engine/login.ts`).
  Na interface: uma tela de Contas com adicionar, logar, status e conta padrão de cada motor.

## Interface

- Visual moderno e limpo, estilo ferramenta de dev. Referência principal: a interface do OpenBot,
  recriada do zero (ver "Projetos de referência").
- Layout em duas colunas:
  - Esquerda: abas Projetos / Agentes / Workflows no topo, lista do item selecionado abaixo, botão "Carregar" fixo no rodapé com indicador de atualização disponível.
  - Direita: conteúdo. Projetos → chat com seletor de agente ou workflow. Agentes → formulário. Workflows → lista de passos reordenável.
- Tema escuro por padrão, cores definidas como tokens (canvas, sidebar, surface, text, textMuted, border, accent, success, warning, danger).

## Repositório de configuração (versionado)

O repositório do Cardume contém só o código da ferramenta. Agentes, skills e workflows NUNCA são commitados aqui.
Cada equipe tem o próprio repositório de configuração, no GitHub da equipe. Na primeira vez, o Cardume pede a URL
desse repositório, clona numa pasta local e guarda o caminho nos dados locais. Equipes diferentes podem usar
repositórios diferentes. Quem ainda não tem repositório pode criar um do zero na mesma tela: `git init`,
pastas `agents/`, `skills/` e `workflows/` e um README (`initRepo`, modelo em `src/shared/template.ts`),
com a URL de um repositório vazio como remoto opcional. O primeiro envio cria o branch no remoto.
Skill nova no formulário já começa com um esqueleto (Quando usar / Procedimento / Regras / Resultado esperado).

Estrutura esperada no repositório da equipe:

```
<repo-da-equipe>/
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
permissao: comandos  # opcional: leitura | editar | comandos | total
---
Instruções do agente...
```

Permissão: é de quem usa a máquina, não do agente. Um único nível por máquina (tela de Contas, dados locais, padrão `editar`) vale para todos os agentes e workflows. O frontmatter do agente não tem esse campo; `permissao:` em arquivo antigo é ignorado.
- `leitura`: claude `--permission-mode plan`, codex `--sandbox read-only`.
- `editar`: claude `acceptEdits`, codex `workspace-write`.
- `comandos`: claude `acceptEdits` + `--allowedTools Bash PowerShell` (no Windows os comandos vão pela PowerShell), codex `workspace-write`.
- `total`: claude `--dangerously-skip-permissions`, codex `--dangerously-bypass-approvals-and-sandbox`.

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
    modelo: sonnet                    # override opcional (também: esforco)
    instrucao: |                      # opcional: texto normal, sem variáveis
      Teste a correção e descreva o que validou.
    recebe: [pedido, anterior]        # opcional; este é o padrão
```

Workflow, campos do passo:
- `agente` (obrigatório), `modelo`, `esforco`.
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
- Nada de contas, tokens ou dados pessoais no repositório de configuração.
- "Carregar" = `git pull` no repositório de configuração + recarregar a lista + mostrar o que mudou.

## Dados locais (não versionados)

- URL e caminho local do repositório de configuração da equipe.
- Mapeamento motor → conta, por máquina (ex.: `claude → conta-1`).
- Projetos: nome + caminho da pasta.
- Chats: mensagens no SQLite + ID da sessão do CLI, para continuar a conversa depois.
- Perguntas pendentes ficam em `pausas`, uma por chat. A pausa guarda a sessão, o motor, a conta e, em workflows, a definição e o contexto da execução.

## Regras de execução

- Prioridade de modelo:
  1. Rodando workflow: override do passo, senão o modelo do agente.
  2. Agente chamado direto no chat: modelo selecionado no chat; o agente entra só com instruções e skills.
     O chat também pode trocar o motor do agente (`chats.motor`): aí o modelo e o esforço do agente não valem
     e a sessão do outro motor não continua. Trocar de alvo descarta o motor escolhido.
- Workflow é sequencial: cada passo recebe o pedido original + a saída do passo anterior (ou a própria `tarefa`).
  Um passo com `se` falso é pulado; fora isso, sem desvios nem laços: a fila é sempre a mesma.
- Dá para refazer o último pedido a partir de um passo: os passos anteriores valem como estão.
- Workflow concluído (o último pedido chegou ao último passo, feito ou pulado) não recomeça com mensagem solta: a interface trava o envio e pede para escolher quem responde (o runner também recusa, só avisando, como segurança para mensagens da fila). Seguem valendo `@agente`, trocar de workflow no seletor e "Refazer". Um workflow parado, com erro ou com pergunta pendente continua aceitando a mensagem como antes.
- Os agentes rodam na pasta do projeto do chat.
- A sessão do CLI fica na pasta da conta. Se a conta muda (troca automática por limite) ou a sessão some, o turno de conversa começa uma sessão nova levando no prompt as últimas mensagens do chat (`historicoDaConversa`). Passos de workflow não usam isso: já recebem pedido e saída anterior.
- `@nome` no começo da mensagem chama aquele agente só para aquele pedido. `@nome` no meio do texto é só referência: quem responde continua sendo o alvo do chat, que pode delegar. O agente usa o modelo e as skills dele e a sessão `agente:<nome>` da conversa, e recebe a última resposta de outro autor como contexto. A conta do chat vale só quando o motor é o mesmo. No Planejar, o agente chamado roda em leitura. A mensagem guarda o agente em `chamado` e não conta como pedido do workflow (barra de passos e refazer). Uma pausa pendente tem prioridade, e a conversa de agente do repositório ignora `@`.
- Agentes e passos podem encerrar o turno com um bloco `pergunta` contendo JSON com `pergunta` e `opcoes` opcionais (cada opção é um texto ou `{rotulo, descricao}`; `multipla: true` permite marcar várias). Texto depois do bloco é aceito e mantido. No Claude, a pergunta sai pela ferramenta `perguntar` (servidor MCP local em `src/engine/ask.ts`, só nos turnos que aceitam pergunta): o Cardume intercepta a chamada e a transforma no mesmo bloco; o Codex segue pelo bloco de texto. O mesmo servidor traz a ferramenta `plano`: a lista de tarefas do Claude (o `claude -p` não tem o TodoWrite) vira o mesmo cartão que o Codex já usava, e as duas ferramentas não aparecem na lista de ações. O app mostra o cartão e deixa a fila aguardando. A resposta retoma a sessão e a conta da pausa. Se a sessão se perdeu, recomeça o passo com o pedido, a pergunta e a resposta. As `respostas` estruturadas só entram nas variáveis quando o passo termina.
- O modo **Planejar** em **Quem responde** usa Claude ou Codex em leitura na pasta do projeto, com o catálogo e o caminho local do repositório da equipe. Um bloco `proposta` pode indicar um workflow ou propor um novo usando os agentes do catálogo. O clique em **Usar este** ou **Criar e usar** revalida a proposta, grava o YAML novo sem commit quando necessário e roda o workflow com o resumo editado.

## Aprovação de comandos

- Em **Contas → Aprovação de comandos**, os prefixos locais começam com `git push`, `gh pr create` e `az repos pr create`. No nível **Comandos**, o CLI interrompe o comando que corresponde a uma regra e o chat mostra o comando inteiro e a pasta de trabalho.
- **Aprovar** libera uma tentativa. **Negar**, cancelar, fechar a janela ou deixar passar dois minutos envia uma negativa. Os níveis **Só leitura** e **Editar arquivos** bloqueiam comandos que correspondem à lista. No nível **Total**, o Cardume executa sem suas regras de aprovação.
- O Claude recebe regras `ask` ou `deny` para Bash e PowerShell, e conversa com o host em streaming no nível **Comandos**. O Codex usa `app-server` com a categoria de aprovação de regras habilitada. O Cardume cria um arquivo `cardume-*.rules` na pasta `rules` da conta durante o carregamento da sessão e o remove em seguida.
- Uma aprovação do Codex pode liberar o comando fora do sandbox. O cartão aceita comandos simples. Envie uma publicação por vez e use `--body-file` para textos de PR com várias linhas. Regras de prefixo cobrem invocações que o CLI reconhece. A garantia contra publicações indiretas depende de permissões no servidor Git e de credenciais de publicação controladas por uma pessoa.
- Para testar com CLIs autenticados, rode `node scripts/try-approvals.ts claude` e `node scripts/try-approvals.ts codex`. O teste usa `git push -h` em uma pasta temporária e nega todos os pedidos.

## Ordem de construção

1. Motor do chat sem interface: rodar `claude` e `codex` numa pasta, ler o streaming, retomar sessão, alternar conta.
2. Repositório de configuração + leitura de agentes, skills e workflows + botão "Carregar".
3. Interface: layout de duas colunas, projetos e chats.
4. Aba de Agentes (formulário que grava o arquivo).
5. Aba de Workflows e execução sequencial.
