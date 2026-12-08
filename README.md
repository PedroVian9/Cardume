# Cardume

App desktop para times trabalharem com agentes de IA versionados no Git.
As decisões de produto e arquitetura estão no [CLAUDE.md](CLAUDE.md).
As notas de versão ficam no [CHANGELOG.md](CHANGELOG.md) e na tela de Ajuda do app.

> Este repositório tem só o código do Cardume. Agentes, skills e workflows ficam no repositório de cada equipe.

## Status

Os 5 passos estão de pé:

1. Motor (`src/engine`): roda o `claude` (Claude Code) e o `codex` na pasta do projeto, em streaming,
   retoma a sessão pelo ID e troca de conta pelo diretório de configuração do CLI.
2. Repositório da equipe (`src/core/config.ts`, `src/core/git.ts`): lê agentes, skills e workflows; "Carregar" = `git pull`.
3. Interface (Electron + React): projetos e chats, com o chat guardado em SQLite (`src/core/db.ts`).
4. Aba de Agentes: formulário que grava `agents/<nome>.md`.
5. Aba de Workflows: passos reordenáveis, gravados em `workflows/<nome>.yaml`, rodados em sequência (`src/core/runner.ts`).

## Requisitos

- Node 22.18 ou mais novo (testes e scripts rodam TypeScript direto).
- Git.
- `claude` e/ou `codex` instalados e logados.

## Rodar o app

```bash
npm install
npm run dev      # app com recarga automática
npm run build && npm start
```

Na primeira vez o Cardume pede a URL do repositório da equipe e clona em `~/.cardume/repos/`.

## Testar

```bash
npm test                       # testes offline, com CLIs falsos
npm run typecheck
node scripts/try-engine.ts --engine claude --cwd ~/projetos/api "explique este projeto"
node scripts/try-engine.ts --engine claude --resume <id-da-sessão> "e os endpoints?"
node scripts/try-engine.ts --engine codex "rode os testes"
```

O `try-engine` usa a sua assinatura de verdade.

## Várias contas

Cada conta tem a própria pasta de login, então dá pra ter quantas quiser de cada CLI.
As contas ficam em `~/.cardume/accounts.json`, na sua máquina, e nunca vão para o Git.

Exemplo com 2 contas do Claude e 1 do Codex:

```bash
node scripts/accounts.ts add claude conta-1 --dir ~/.claude   # reaproveita o login que você já tem
node scripts/accounts.ts add claude conta-2                   # conta nova
node scripts/accounts.ts login claude conta-2                 # abre o login oficial no navegador
node scripts/accounts.ts add codex pessoal --dir ~/.codex
node scripts/accounts.ts list                                 # mostra quais estão logadas
```

Depois é só escolher na hora de rodar: `node scripts/try-engine.ts --account conta-2 "oi"`.
Sem `--account`, vale a conta padrão de cada motor (`node scripts/accounts.ts default claude conta-2`).
