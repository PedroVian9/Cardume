# Plano: perguntas, modo Planejar e aprovações

## Objetivo

1. O agente consegue perguntar algo e esperar a resposta, inclusive no meio de um workflow.
2. Dá para chegar no Cardume com "tenho a tarefa X", escolher um workflow conversando e, se nenhum servir, criar um.
3. Ações sensíveis (push, abrir PR) só acontecem com a sua aprovação.

A ordem é essa porque a fase 1 corrige um problema atual (responder a uma pergunta reinicia o
workflow) e porque a fase 3 reaproveita a tela e a pausa da fase 1.

## Como está hoje

- Conversa com agente: ele pergunta em texto e a resposta retoma a sessão.
- Workflow: o passo que pergunta conta como feito, o próximo começa, e a resposta roda tudo de novo
  (`Runner.send` → `runWorkflow`). Os passos não guardam sessão.
- Nenhum agente recebe a lista de workflows nem o caminho do repositório da equipe.
- Os CLIs rodam sem ninguém para aprovar: o que o nível não libera é negado; o que libera roda direto.

---

## Fase 1: pergunta que pausa

### Comportamento

- O agente termina a resposta com uma pergunta estruturada.
- A conversa mostra um cartão com a pergunta, as opções (se houver) e o campo de texto normal.
- No workflow, o passo fica "aguardando você" e os seguintes não começam.
- A resposta retoma a mesma sessão daquele agente. Quando ele terminar, o workflow segue.
- A pausa sobrevive a fechar e abrir o app.

### Formato

Bloco no fim da resposta, com marcador próprio para não confundir com o bloco `json` das `respostas`:

````
```pergunta
{"pergunta": "Posso abrir o PR para a main?", "opcoes": ["Sim", "Não"]}
```
````

### Mudanças

| Arquivo | O que muda |
|---|---|
| `src/core/question.ts` (novo) | Texto que ensina o formato ao agente e leitura do bloco. Bloco inválido fica como texto normal. |
| `src/core/runner.ts` | Instrução entra nos turnos de agente e de passo. `turn` devolve a pergunta e os dados da sessão. `runWorkflow` grava a pausa e para. `send` com pausa pendente retoma em vez de recomeçar. |
| `src/core/db.ts` | `Message.pergunta`. Tabela `pausas` (uma por chat): workflow como estava ao rodar, passo, variáveis, saída anterior, pedido original, sessão, motor e conta. |
| `src/shared/api.ts`, `src/preload`, `src/main/index.ts` | Consultar e descartar a pausa. Notificação "precisa de você" na hora, sem esperar os 30 s das notificações de fim. |
| `src/renderer/src/components/ChatView.tsx` | Cartão da pergunta, estado `aguardando` na barra de passos, botão "Encerrar workflow", esconder o bloco durante o streaming. |
| `src/renderer/src/components/Sessions.tsx` | Marca na lista as conversas esperando resposta. |

### Regras

- Pergunta e `respostas` no mesmo passo: a pergunta vale primeiro; as `respostas` vêm no turno em que o passo termina.
- Retomada usa a conta da sessão pausada, sem a troca automática. Se a sessão sumiu, o passo recomeça
  recebendo o pedido, a pergunta e a resposta.
- "Carregar" durante a pausa não altera a execução em andamento: ela usa o workflow gravado na pausa.
- Trocar "Quem responde" ou refazer um passo descarta a pausa, com confirmação.
- Modo direto (sem agente) continua como está.
- Responder "sim" não aumenta a permissão. Se o agente roda com `leitura` ou `editar`, o cartão avisa
  que ele não vai conseguir rodar comandos como `gh pr create`.

### Testes (`test/runner.test.ts`, com `runTurn` falso)

- Passo que pergunta pausa o workflow e o seguinte não roda.
- Resposta retoma a mesma sessão e conta; o workflow termina.
- Pausa continua depois de reabrir o banco.
- Pergunta num passo com `respostas`.
- Sessão perdida na retomada.
- Cancelar e refazer limpam a pausa.

**Pronto quando:** um workflow de dois passos pergunta no primeiro, espera, e segue sem repetir nada, com Claude e com Codex.

---

## Fase 2: modo Planejar

### Comportamento

1. Em "Quem responde" há a opção **Planejar** (escolhe o motor).
2. Você descreve a tarefa. O agente olha o projeto, pergunta o que faltar e indica um workflow.
3. Se nenhum servir, propõe um novo, só com agentes que já existem. Se faltar um agente, ele diz qual.
4. Um cartão mostra os passos propostos e o resumo da tarefa (editável), com **Usar este** ou **Criar e usar**.
5. Ao confirmar, a conversa muda para o workflow e roda com o resumo como pedido.

### Mudanças

| Arquivo | O que muda |
|---|---|
| `src/core/planner.ts` (novo) | Instruções do planejador: catálogo de workflows e agentes, formato do workflow e da proposta. Leitura e validação da proposta. |
| `src/core/db.ts` | `ChatTarget` ganha `{ tipo: 'planejar', motor }`; `Message.proposta`. |
| `src/core/runner.ts` | Turno do planejador, sempre com permissão `leitura`, mantendo a sessão. |
| `src/main/index.ts` | "Criar e usar": valida de novo, grava com `saveWorkflow`, muda o alvo do chat e envia. |
| `Pickers.tsx`, `NewSession.tsx`, `ChatView.tsx` | Opção Planejar, cartão da proposta, recarregar a configuração depois de gravar. |

### Regras

- O planejador não grava nada: quem grava é o app, depois do seu clique.
- A proposta passa por `parseWorkflow` e `workflowProblems`. Se falhar, os erros voltam para ele uma vez.
- `saveWorkflow` não sobrescreve workflow existente.
- O workflow novo fica no repositório local sem commit; publicar segue o fluxo atual.
- As instruções do planejador são código do app, não um agente do repositório da equipe.
- O resumo da tarefa leva o que foi decidido, porque os passos não veem a conversa.

### Risco a testar antes

`leitura` no Claude é `--permission-mode plan`, que pode fazer o agente se comportar como "planejando
uma implementação". Se atrapalhar, usar outra forma de restringir as ferramentas (`--disallowedTools`).

### Testes

- Proposta válida, inválida e com agente inexistente.
- Nada é gravado sem confirmação.
- Confirmar grava o YAML, muda o alvo e envia o resumo.

**Pronto quando:** partindo de "tenho a tarefa X", dá para escolher ou criar um workflow e rodá-lo sem sair do chat.

---

## Fase 3: aprovação obrigatória

Na fase 1 o agente decide perguntar. Aqui o app barra o comando.

**Antes de começar:** o `CLAUDE.md` lista "aprovações" entre o que não trazer do Tucano. Esta fase
precisa dessa mudança de escopo. Dá para implementar do zero, sem trazer o código dele.

### Primeiro, um experimento (nada disto foi testado)

- **Claude Code** (instalado: 2.1.322): o `--help` mostra `--permission-prompts host`. Verificar se
  com `--input-format stream-json` o app recebe o pedido e responde; alternativas: `--permission-prompt-tool`
  ou hook `PreToolUse` via `--settings`.
- **Codex** (instalado: 0.174.0): `codex exec` não tem como perguntar ao app. Verificar os pedidos de
  aprovação do `codex app-server` (o Cardume já conversa com ele para listar modelos). Pode exigir um
  segundo adaptador, mantendo `runTurn` e `EngineEvent`.
- O nível `comandos` hoje libera Bash e PowerShell direto: ver se o comando sensível ainda é interceptado.

### Depois, se o experimento der certo

- Lista local, por máquina, do que pede aprovação. Padrão: `git push`, `gh pr create`, `az repos pr create`.
- Evento `approval` no motor e cartão **Aprovar / Negar** mostrando o comando exato.
- Sem resposta ou app fechado: negado.
- `total` continua sem checagem, e a tela diz isso.

Interceptar por texto do comando evita acidentes, mas não é barreira de segurança: um script pode
fazer o push por dentro. Para garantia real, proteger a branch no servidor Git.

---

## Entregas

| Entrega | Conteúdo | Tamanho |
|---|---|---|
| 1 | Fase 1 | médio |
| 2 | Fase 2 | médio |
| 3 | Experimento da fase 3 | pequeno |
| 4 | Fase 3 | grande, estimar depois do experimento |

Cada entrega termina com `npm run typecheck`, `npm test`, uso real no app e o `CLAUDE.md` atualizado.
