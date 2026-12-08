# Plano

Próximos passos do Cardume, em ordem de prioridade. Tudo dentro do escopo de `CLAUDE.md` / `docs/escopo.md`.

## Pendências

- [ ] Atualizar o Codex (0.107.0 é antigo: não lista modelos nem limites direito).
- [ ] Commitar o trabalho atual (login sem terminal, limites, workflows com condições, estilos, logo).
- [ ] Documentar no `CLAUDE.md` o formato novo de workflow (`descricao`, `tarefa`, `respostas`, `se`).
      O arquivo está marcado como somente leitura no Windows.
- [ ] Rostos dos agentes: decisão em andamento em outra sessão.

## Mais impacto

1. ✅ **Troca automática de conta perto do limite.** Se a conta padrão de um motor passar de ~90% na
   janela de 5 horas, o próximo turno roda na outra conta logada do mesmo motor e o chat avisa.
   Usa os limites que já lemos (`src/engine/usage.ts`).
2. ✅ **Instalador** (`npm run dist` → `dist/Cardume Setup x.y.z.exe`) (electron-builder) com o ícone em `resources/`, para o time instalar sem buildar.
3. ✅ **Validação no "Carregar".** Apontar agente com skill inexistente, workflow com agente apagado,
   condição `se` inválida e YAML quebrado, antes de rodar.

## Chat e workflows

4. ✅ **O que o agente mexeu:** arquivos alterados e diff resumido no fim de cada resposta.
5. ✅ **Andamento do workflow:** passos feito / rodando / pulado, parar e refazer a partir de um passo.
6. ✅ **Notificação do sistema** quando um workflow longo termina com a janela em segundo plano.

## Acabamento

7. ✅ Paleta de comandos (Ctrl+K): projeto, chat, agente.
8. ✅ Busca dentro das mensagens, não só nos títulos.
9. ✅ Tela de primeiro uso que checa `claude` e `codex` instalados e logados.

## Achados do uso real (Cardume implementando o Cardume)

- Agentes `claude` rodam com `--permission-mode acceptEdits`: editam arquivos, mas no modo `-p`
  comandos (testes, build) são negados. Quem precisa rodar comando hoje é o motor `codex`
  (`--sandbox workspace-write`). Decidir se o agente ganha um campo de permissão.
