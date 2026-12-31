# Padrões de desenvolvimento

Regras que valem para toda mudança no Cardume, feita por pessoa ou por agente.
O [CLAUDE.md](../CLAUDE.md) diz **o que** o Cardume é e como ele se comporta; este arquivo diz **como** mexer nele.
Se uma regra daqui mudar, mude aqui e no resumo do CLAUDE.md no mesmo commit.

1. [Testes](#1-testes)
2. [CHANGELOG](#2-changelog)
3. [Documentação junto com o código](#3-documentação-junto-com-o-código)
4. [Escopo](#4-escopo)
5. [Código](#5-código)
6. [Dados do usuário e compatibilidade](#6-dados-do-usuário-e-compatibilidade)
7. [Segurança](#7-segurança)
8. [Código de terceiros](#8-código-de-terceiros)
9. [Commits, branches e PRs](#9-commits-branches-e-prs)
10. [Versão e release](#10-versão-e-release)
11. [Checklist de pronto](#11-checklist-de-pronto)

---

## 1. Testes

- Comportamento novo ou alterado em `src/engine`, `src/core` ou `src/shared` ganha teste em `test/*.test.ts`.
  Correção de bug ganha um teste que falhava antes da correção.
- Os testes rodam **offline**: o `claude` e o `codex` são simulados pelos CLIs falsos de `test/fixtures`.
  Nenhum teste depende de CLI instalado, conta logada, rede ou do repositório de uma equipe.
- O CI roda em Windows, Linux e macOS. Use `node:path` para caminhos, pasta temporária real
  (`realpathSync(mkdtempSync(...))`) e não assuma `\n` nem `/` na saída.
- A interface (`src/renderer`) não tem teste automatizado: confira a tela no `npm run dev` antes de abrir o PR
  e diga no PR o que foi conferido.
- Mudança no motor que só dá para validar com o CLI de verdade: rode `npm run try` ou
  `node scripts/try-approvals.ts <motor>` e conte o resultado no PR.
- Antes de commitar: `npm run typecheck` e `npm test` passando.

## 2. CHANGELOG

O [CHANGELOG.md](../CHANGELOG.md) é lido dentro do app, em **Ajuda → Histórico de versões**. Ele é escrito para quem usa o Cardume.

- Toda mudança que quem usa consegue perceber (recurso, correção, texto, tela) acrescenta uma linha em
  `## Próxima versão`, no topo do arquivo. Se a seção não existir, crie.
- Uma linha por recurso ou correção, começando pelo que mudou para a pessoa:
  "Chamada de agente com `@nome` no chat: ...". Sem nome de arquivo, função ou tabela.
- Correção começa com "Corrige" e diz o sintoma que sumiu, não a causa.
- Refatoração, teste, CI e documentação interna não entram.
- Autor e data ficam no Git; não vão no CHANGELOG.
- Só quem publica a versão troca `## Próxima versão` pelo número (ver [Versão e release](#10-versão-e-release)).

## 3. Documentação junto com o código

A documentação muda no mesmo PR que o comportamento. PR que muda comportamento sem atualizar o que o descreve está incompleto.

| Mudou | Atualize |
| --- | --- |
| Formato de agente, skill ou workflow, regra de execução, permissões, aprovação, dados locais | `CLAUDE.md` |
| Estrutura das pastas de agentes | `CLAUDE.md`, seção do README e o modelo em `src/shared/template.ts` |
| Fluxo que a pessoa segue na tela | Passos ou dúvidas da tela de Ajuda (`HelpPage.tsx`) e, se for o caso, o README |
| Comando de desenvolvimento, pasta nova em `src` | Seção Desenvolvimento do README |
| API do hub do time (`src/hub`) | `CLAUDE.md`, seção Hub do README e `HUB_PROTOCOLO` se quebrar a versão anterior |
| Código de terceiros | `NOTICE` |
| Uma tela que aparece num print do README | O print em `docs/images` |

Plano de uma mudança grande pode ir para `docs/plano-<assunto>.md`. Quando a mudança terminar, o que ficou valendo
passa para o `CLAUDE.md` e o plano é apagado ou marcado como concluído.

## 4. Escopo

- Antes de começar, confira se o pedido cabe no escopo do `CLAUDE.md` e do [escopo.md](escopo.md).
- Gatilhos por evento (webhook, push, e-mail), conectores (e-mail, Slack...) e nuvem ficam fora. A agenda é só por horário,
  e o único servidor é o hub do time, opcional.
  Se o pedido for nessa direção, pare e pergunte antes de implementar.
- Antes de criar algo do zero, veja como o Tucano resolveu (backend) e como o OpenBot apresenta (só visual).

## 5. Código

- **TypeScript estrito.** Nada de `any` nem `as` para calar o compilador; estreite o tipo.
- **Camadas:** `src/engine` não conhece banco nem interface; `src/core` e `src/hub` não importam Electron;
  `src/renderer` não importa código do Node. A interface fala com o processo principal só pelo
  contrato tipado de `src/shared/api.ts`.
- **Interface do motor estável:** `runTurn` e `EngineEvent` não mudam de forma sem atualizar todos os usos e os testes.
- **Idioma:** textos da interface, mensagens de erro mostradas ao usuário, comentários, documentação e
  commits em português. Nomes no código em inglês, exceto os campos que espelham os arquivos da equipe
  e os dados do usuário (`nome`, `motor`, `skills`, `respostas`, `pergunta`, `opcoes`, `pausas`...), que mantêm o nome em português.
- **Textos da interface:** frases curtas, diretas, sem jargão de implementação. Botão diz a ação ("Carregar", "Criar e usar").
- **Visual:** cores só pelos tokens do tema em `styles.css` (nenhuma cor fixa em componente), ícones do
  Lucide, componentes base de `components/ui`. Cor nova vira token antes de ser usada.
- **Windows primeiro:** o time usa Windows. Comandos passam pela PowerShell, caminhos podem ter espaço,
  acento e letra de unidade. Teste o caminho com espaço.
- Comentário explica o porquê que o código não mostra. Não comente o óbvio.

## 6. Dados do usuário e compatibilidade

Cada dev tem conversas, contas e configurações guardadas na máquina. Uma versão nova não pode perder nada disso.

- **SQLite:** coluna ou tabela nova entra de forma aditiva na abertura do banco (`src/core/db.ts`),
  verificando se já existe. Nunca apague coluna nem dado sem migração testada.
- **Arquivos da equipe:** o formato antigo de agente e workflow continua sendo lido. Ao mudar o formato,
  o leitor aceita os dois e o editor grava no novo. Teste com um arquivo no formato antigo.
- **Pastas de agentes:** o Cardume só escreve nelas quando a pessoa pede (salvar, criar, instalar do hub, Criar e usar, um pedido ao Maestro) ou quando um agente com
  `casos: sim` grava um caso, e não commita por conta própria.

## 7. Segurança

Estas regras não têm exceção.

- Nunca extrair, ler nem reutilizar o token OAuth das assinaturas. O Cardume só usa os CLIs oficiais.
  Login e status passam pelos comandos oficiais (`src/engine/login.ts`).
- Nada de contas, tokens, e-mails ou dados pessoais em commits, fixtures, exemplos e prints.
- Segredos (token do GitHub, token do hub) ficam cifrados no cofre (`safeStorage`) e nunca voltam para a interface, para log nem para o ambiente dos agentes.
- Mudança em nível de permissão ou aprovação de comandos exige teste em `test/permissions.test.ts` ou
  `test/approvals.test.ts` e uma rodada de `scripts/try-approvals.ts` com os dois motores.
- Na dúvida, o padrão é o mais restrito: negar, ler em vez de escrever, pedir aprovação.
- Falha de segurança é reportada como diz o [SECURITY.md](../SECURITY.md), não em issue pública.

## 8. Código de terceiros

- Só entra código com licença que permite uso comercial (MIT, Apache-2.0, BSD, ISC...).
- Arquivo copiado ou adaptado mantém o cabeçalho da licença original, diz que foi modificado e é registrado no `NOTICE`.
- OpenBot: nenhum código, componente ou estilo. Só referência visual.
- Dependência nova precisa de motivo. Prefira o que já está no projeto.

## 9. Commits, branches e PRs

- Trabalhe numa branch a partir da `main` e abra PR. O merge é feito como squash.
- Mensagem de commit em português, dizendo o resultado, sem prefixo: "Menu do agente na lista com Configurar e Apagar".
  O corpo explica o porquê quando ele não é óbvio.
- Um assunto por commit. Ajuste de revisão pode ir em commit separado na mesma branch.
- O PR descreve o que mudou para quem usa, como foi testado e o que foi conferido na tela.
- Agentes, skills e workflows de equipe nunca são commitados aqui (`cardume-config/` está no `.gitignore`).

## 10. Versão e release

Versão segue [SemVer](https://semver.org/lang/pt-BR/): recurso novo sobe o minor, correção sobe o patch.

1. Na `main` atualizada, troque `## Próxima versão` por `## X.Y.Z` no CHANGELOG e commite como `Notas da versão X.Y.Z`.
2. `npm version minor` (ou `patch`): atualiza o `package.json`, cria o commit `vX.Y.Z` e a tag.
3. `git push --follow-tags`. O workflow de release confere tag e versão, roda os testes e cria a release como rascunho.
4. Confira o rascunho (o `.exe`, o `.blockmap` e o `latest.yml`) e publique. O app instalado se atualiza a partir dela.

## 11. Checklist de pronto

- [ ] `npm run typecheck` e `npm test` passando.
- [ ] Teste para o comportamento novo ou para o bug corrigido.
- [ ] Tela conferida no `npm run dev`, se mexeu na interface.
- [ ] Linha em `## Próxima versão` no CHANGELOG, se quem usa percebe a mudança.
- [ ] `CLAUDE.md`, README, Ajuda e `NOTICE` atualizados, se a mudança toca o que eles descrevem.
- [ ] Dados e arquivos antigos continuam funcionando.
- [ ] Nenhum token, conta ou dado pessoal no diff.
