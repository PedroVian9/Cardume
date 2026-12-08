# Cardume

App desktop para times de devs trabalharem com agentes de IA versionados no Git.

Cada dev roda o Cardume na própria máquina, com as próprias contas do **Claude Code** e do **Codex**.
Agentes, skills e workflows ficam num repositório da equipe: um clique em **Carregar** (`git pull`)
e todo mundo está com a mesma versão.

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

## O que ele faz

- **Projetos e chats**: cada projeto aponta para uma pasta do computador, com chats separados.
  O agente roda naquela pasta pelo CLI oficial (`claude` ou `codex`) e a conversa continua de onde parou.
- **Agentes**: instruções, skills, motor e modelo, gravados como `agents/<nome>.md` no repositório da equipe.
- **Workflows**: sequências de agentes (`workflows/<nome>.yaml`), com respostas estruturadas e passos condicionais.
- **Várias contas**: quantas contas de Claude Code e Codex quiser, cada uma com sua pasta de login.
  O Cardume chama o login oficial e nunca lê os tokens.
- **Aprovação de comandos**: `git push`, abrir PR e outros prefixos que você escolher param e esperam sua aprovação no chat.
- **Tudo local**: sem servidor e sem nuvem. O compartilhamento é pelo Git.

Fora do escopo, de propósito: automações agendadas, conectores (e-mail, Slack…) e sincronização em nuvem.

## Instalar

Baixe o instalador do Windows na página de [Releases](https://github.com/PedroVian9/Cardume/releases).
O app se atualiza sozinho a partir das novas releases. No macOS e no Linux, por enquanto, rode a partir do código (abaixo).

Você precisa ter na máquina:

- Git, com acesso ao repositório da sua equipe.
- `claude` (Claude Code) e/ou `codex` instalados e logados.

Na primeira vez o Cardume pede a URL do repositório da equipe e clona em `~/.cardume/repos/`.

## Repositório da equipe

Este repositório tem só o código do Cardume. Agentes, skills e workflows ficam no repositório de cada equipe:

```
<repo-da-equipe>/
  agents/       backend.md, frontend.md, qa.md
  skills/       <nome>/SKILL.md
  workflows/    corrigir-tarefa.yaml
```

Um agente:

```markdown
---
nome: backend
motor: claude        # claude | codex
modelo: opus
skills: [backend, testes]
---
Instruções do agente...
```

Um workflow:

```yaml
nome: corrigir-tarefa
descricao: Corrige a tarefa e testa
passos:
  - agente: backend
    respostas:
      corrigido: sim/nao
  - agente: qa
    se: { corrigido: sim }
    instrucao: Teste a correção e descreva o que validou.
```

O formato completo (tipos de resposta, condições, `recebe`, overrides de modelo) está no [CLAUDE.md](CLAUDE.md).
Não coloque contas, tokens ou dados pessoais no repositório da equipe.

## Desenvolvimento

Requer Node 22.18 ou mais novo (testes e scripts rodam TypeScript direto).

```bash
npm install
npm run dev          # app com recarga automática
npm test             # testes offline, com CLIs falsos
npm run typecheck
npm run dist         # gera o instalador em dist/
```

Para testar o motor sem interface, usando a sua assinatura de verdade:

```bash
node scripts/try-engine.ts --engine claude --cwd ~/projetos/api "explique este projeto"
node scripts/try-engine.ts --engine claude --resume <id-da-sessão> "e os endpoints?"
node scripts/try-engine.ts --engine codex "rode os testes"
```

Contas pela linha de comando (ficam em `~/.cardume/accounts.json`, só na sua máquina):

```bash
node scripts/accounts.ts add claude conta-1 --dir ~/.claude   # reaproveita o login que você já tem
node scripts/accounts.ts add claude conta-2                   # conta nova
node scripts/accounts.ts login claude conta-2                 # abre o login oficial no navegador
node scripts/accounts.ts list
```

### Organização do código

| Pasta | O que tem |
| --- | --- |
| `src/engine` | Execução do `claude` e do `codex`: streaming, sessão, contas, login, aprovações |
| `src/core` | Repositório da equipe, workflows, runner, SQLite |
| `src/main`, `src/preload` | Processo principal do Electron e ponte com a interface |
| `src/renderer` | Interface em React + Tailwind |
| `test` | Testes com `node --test` e CLIs falsos em `test/fixtures` |

As decisões de produto e arquitetura estão no [CLAUDE.md](CLAUDE.md). As notas de versão ficam no [CHANGELOG.md](CHANGELOG.md).

## Contribuir

Issues e pull requests são bem-vindos. Veja o [CONTRIBUTING.md](CONTRIBUTING.md).
Para falhas de segurança, siga o [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE). Partes do código são adaptadas de outros projetos, com as licenças originais mantidas: ver [NOTICE](NOTICE).

O Cardume é um projeto independente, sem vínculo com a Anthropic ou a OpenAI.
Claude, Claude Code, Codex e as respectivas marcas pertencem aos seus donos.
O uso de cada CLI segue os termos da sua própria conta.
