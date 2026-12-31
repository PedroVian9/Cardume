<p align="center">
  <img src="resources/icon.png" alt="Cardume" width="96">
</p>

<h1 align="center">Cardume</h1>

<p align="center">
  App desktop para times de devs trabalharem com agentes de IA versionados no Git.
</p>

<p align="center">
  <a href="https://github.com/PedroVian9/Cardume/releases/latest"><img src="https://img.shields.io/github/v/release/PedroVian9/Cardume?label=vers%C3%A3o" alt="Versão"></a>
  <a href="https://github.com/PedroVian9/Cardume/actions/workflows/ci.yml"><img src="https://github.com/PedroVian9/Cardume/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg" alt="Licença: MIT"></a>
  <img src="https://img.shields.io/badge/Windows-0078D6?logo=windows&logoColor=white" alt="Windows">
  <img src="https://img.shields.io/badge/Claude%20Code-D97757?logo=claude&logoColor=white" alt="Claude Code">
  <img src="https://img.shields.io/badge/Codex-000000?logo=openai&logoColor=white" alt="Codex">
</p>

<p align="center">
  <a href="https://github.com/PedroVian9/Cardume/releases/latest"><b>Baixar para Windows</b></a> ·
  <a href="#pastas-de-agentes">Pastas de agentes</a> ·
  <a href="#desenvolvimento">Desenvolvimento</a>
</p>

![Um workflow com três agentes corrigindo um bug: back-end no Claude Code, QA e revisão no Codex](docs/images/workflow.png)

Cada dev roda o Cardume na própria máquina, com as próprias contas do **Claude Code** e do **Codex**.
Cada agente, skill e workflow mora numa pasta que você escolhe ao criar: a do próprio projeto ou a de um
repositório da equipe. Se a pasta está no Git, um clique em **Carregar** (`git pull`) e todo mundo está com a mesma versão.

## O que ele faz

- 💬 **Projetos e chats**: cada projeto aponta para uma pasta do computador, com chats separados.
  O agente roda naquela pasta pelo CLI oficial (`claude` ou `codex`) e a conversa continua de onde parou.
- 🤖 **Agentes**: instruções, skills, motor e modelo, gravados como `.cardume/agents/<nome>.md` na pasta escolhida.
  Chame qualquer um no meio da conversa com `@nome`.
- 🔀 **Workflows**: sequências de agentes (`.cardume/workflows/<nome>.yaml`), com respostas estruturadas e passos condicionais.
- 🏢 **Escritório virtual**: uma planta com cada agente numa mesa, em tempo real, com quadro de tarefas (um agente, vários ou um workflow), daily, equipes, reuniões
  entre agentes e o jornal do dia. O **Maestro** arruma tudo por você: é só pedir numa conversa.
- 👥 **Várias contas**: quantas contas de Claude Code e Codex quiser, cada uma com sua pasta de login.
  O Cardume chama o login oficial e nunca lê os tokens.
- 🛡️ **Aprovação de comandos**: `git push`, abrir PR e outros prefixos que você escolher param e esperam sua aprovação no chat.
- 🎧 **Time de suporte**: um assistente monta os agentes que analisam chamados e levam a correção até o PR. O que é da sua
  equipe (sistemas, versão, commit, PR) fica num perfil, na pasta de agentes dela.
- 🏪 **Hub do time** (opcional): um servidor do próprio time para publicar, avaliar e instalar agentes e skills.
- 💾 **Tudo local**: sem nuvem. O compartilhamento é pelo Git; o hub, se o time quiser um, roda onde ele escolher.

Fora do escopo, de propósito: gatilhos por evento (webhook, push, e-mail), conectores (e-mail, Slack…) e sincronização em nuvem.

## Como funciona

```mermaid
flowchart LR
  subgraph equipe["Pasta de agentes (projeto ou repositório da equipe, no Git)"]
    A[".cardume/agents/*.md"]
    S[".cardume/skills/*/SKILL.md"]
    W[".cardume/workflows/*.yaml"]
  end
  subgraph maquina["Máquina de cada dev"]
    C["Cardume"]
    CL["claude<br/>(suas contas)"]
    CX["codex<br/>(suas contas)"]
    P["Pasta do projeto"]
  end
  equipe -- "Carregar (git pull)" --> C
  C -- "salvar agente ou workflow" --> equipe
  C --> CL --> P
  C --> CX --> P
```

Um workflow é uma fila fixa de agentes. Cada passo pode devolver respostas (`sim/nao`, `numero`, opções)
e os passos seguintes usam essas respostas para decidir se rodam:

```mermaid
flowchart LR
  pedido(["Pedido no chat"]) --> b["backend<br/>corrigido? arquivos?"]
  b -- "corrigido = sim e arquivos > 0" --> q["qa<br/>status?"]
  b -. "senão: pulado" .-> fim(["Fim"])
  q -- "status = aprovado" --> r["revisor"]
  q -. "senão: pulado" .-> fim
  r --> fim
```

## Telas

<table>
  <tr>
    <td width="50%"><img src="docs/images/chat-agente.png" alt="Chat com um agente, com a lista de tarefas e os arquivos alterados"></td>
    <td width="50%"><img src="docs/images/agente.png" alt="Formulário do agente: rosto, nome, motor, modelo e instruções"></td>
  </tr>
  <tr>
    <td><b>Chat com um agente.</b> A lista de tarefas, as ações e os arquivos que ele alterou no turno.</td>
    <td><b>Agentes.</b> Rosto, motor, modelo, esforço, skills e instruções, gravados em <code>.cardume/agents/&lt;nome&gt;.md</code> na pasta escolhida.</td>
  </tr>
  <tr>
    <td><img src="docs/images/workflow-editor.png" alt="Editor de workflow com passos, respostas e condições"></td>
    <td><img src="docs/images/contas.png" alt="Contas do Claude Code e do Codex, permissão e aprovação de comandos"></td>
  </tr>
  <tr>
    <td><b>Workflows.</b> Passos reordenáveis, respostas e condições escolhidas em listas, sem digitar expressão.</td>
    <td><b>Contas.</b> Várias contas por CLI, a padrão de cada motor, o nível de permissão e os comandos que pedem aprovação.</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/images/escritorio.png" alt="Escritório virtual com três salas e seis agentes nas mesas"></td>
  </tr>
  <tr>
    <td colspan="2"><b>Escritório virtual.</b> Cada agente numa mesa, em tempo real. Clique nele para conversar, ou no quadro e na mesa de uma sala para ver as tarefas e a daily dela.</td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/boas-vindas.png" alt="Primeira abertura: botões para instalar o Claude Code e o Codex" width="70%"><br>
  <sub>Na primeira abertura, o Cardume instala o Claude Code e o Codex e leva até o login, sem terminal.</sub>
</p>

> Os prints usam dados de demonstração (time "Acme").

## Instalar

Baixe o instalador do Windows na página de [Releases](https://github.com/PedroVian9/Cardume/releases).
O app se atualiza sozinho a partir das novas releases. No macOS e no Linux, por enquanto, rode a partir do código (abaixo).

Você precisa ter na máquina:

- Git, para compartilhar agentes pelo repositório do projeto ou da equipe (opcional).
- Uma conta do Claude com plano pago ou uma conta do ChatGPT. O Cardume instala o Claude Code e o Codex para você.

### Primeiro acesso

O Cardume pergunta o seu nome ou apelido e abre. Não há senha nem cadastro. O nome fica neste computador, e dá para mudar
em **Contas → Você**.

### Sem repositório obrigatório

Para usar o app e criar agentes não é preciso escolher repositório nenhum. No formulário de um agente, skill ou
workflow você escolhe a pasta onde ele mora: a de um projeto, uma pasta qualquer ou um repositório da equipe
(**Adicionar pasta** clona pela URL, usa uma pasta já clonada ou cria um do zero).

## Pastas de agentes

Este repositório tem só o código do Cardume. Agentes, skills e workflows ficam nas pastas de quem usa:

```
<pasta-do-projeto>/.cardume/
  agents/       backend.md, qa.md
  skills/       <nome>/SKILL.md
  workflows/    corrigir-tarefa.yaml
```

- Num projeto com Git, o `.cardume/` vai junto no repositório: quem clonar o projeto já recebe os agentes dele.
- Um repositório só de agentes da equipe também serve, inclusive no formato antigo (`agents/` na raiz).
- Pela aba Agentes, o agente trabalha na pasta dele. Numa conversa de projeto, vale o agente da pasta do projeto
  quando houver dois com o mesmo nome.
- Num projeto, **Enviar** leva só o que está em `.cardume/` (para o branch atual; os colegas recebem quando o branch
  entrar). **Carregar** é um `git pull` do branch do projeto: traz também os commits de código do remoto, mas
  recusa rodar se houver código alterado localmente.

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
Não coloque contas, tokens ou dados pessoais nas pastas de agentes.

## Hub do time (opcional)

O hub é um servidor pequeno onde o time publica agentes e skills para os colegas instalarem.
Sem ele, o resto do Cardume funciona igual. Para subir um, com o código do Cardume, o Node 22.18 ou mais novo e `npm install`:

```bash
npm run hub                    # http://127.0.0.1:4317, só nesta máquina
```

Assim ele serve para testar: **só atende esta máquina**, e quem publica é quem o app disser que é, sem conferência.

### Abrir para o time

Cada pessoa precisa de um token próprio. É dele que sai a identidade: ninguém publica, comenta ou remove no nome de outro.
Sem ninguém cadastrado, o servidor se recusa a escutar fora desta máquina.

```bash
npm run hub -- pessoa criar maria "Maria Souza"   # mostra o token uma vez; repetir troca o token
npm run hub -- pessoa listar
npm run hub -- pessoa revogar maria               # para de valer na hora
```

O banco guarda só o hash do token. Entregue cada um por um canal seguro.

| Variável | Para quê | Padrão |
| --- | --- | --- |
| `HUB_HOST` | `0.0.0.0` abre para a rede (exige pessoas cadastradas) | `127.0.0.1` |
| `HUB_PORTA` | Porta | `4317` |
| `HUB_DADOS` | Pasta do banco (`hub.db`) | `~/.cardume-hub` |
| `HUB_TOKEN` | Token único de um hub local sem pessoas cadastradas; com pessoas, não vale | sem token |

No app, cada pessoa abre **Agentes → Hub do time → Conectar a um hub** e informa o endereço e o token dela, que fica cifrado no computador.

- **Use HTTPS.** O servidor fala HTTP: ponha um proxy com certificado (Caddy, nginx) na frente e deixe o hub escutando só para ele.
  Sem HTTPS, o token passa aberto e quem estiver no caminho pode trocar os pacotes; o app só conecta assim se a pessoa aceitar o risco.
- O app confere o SHA-256 de cada pacote com o que o hub publica e grava exatamente o que a pessoa viu no plano. Isso pega
  corrupção e troca no meio, não um servidor invadido: quem controla o hub controla os pacotes e os hashes.
- O que a vitrine mostra (skills, navegador, Chrome) sai do arquivo do agente, e pacote com token ou senha é recusado no servidor.
- Agentes e skills rodam na máquina de quem instala. O plano de instalação mostra o que vem no pacote: leia antes de aceitar.
- O login das pessoas não sai do servidor; os colegas veem só o nome cadastrado.

## Desenvolvimento

Requer Node 22.18 ou mais novo (testes e scripts rodam TypeScript direto).

```bash
npm install
npm run dev          # app com recarga automática
npm test             # testes offline, com CLIs falsos
npm run typecheck
npm run hub          # hub do time, para testar nesta máquina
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
| `src/core` | Pastas de agentes, workflows, runner, SQLite |
| `src/hub` | Servidor do hub do time (`npm run hub`) |
| `resources/support-tools` | Modelos das ferramentas do time de suporte (skills com scripts em Python) |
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
