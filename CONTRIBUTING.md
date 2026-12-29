# Contribuindo com o Cardume

Obrigado pelo interesse! Algumas combinações para a contribuição andar rápido.

## Antes de começar

- Leia o [CLAUDE.md](CLAUDE.md): ele tem o escopo, as decisões de arquitetura e o que fica de fora.
- Siga os [padrões de desenvolvimento](docs/padroes.md): testes, CHANGELOG, documentação, commits e o checklist de pronto.
  Recursos fora do escopo (gatilhos por evento, conectores ou nuvem) não serão aceitos.
- Para mudanças grandes, abra uma issue antes para combinar a abordagem.

## Ambiente

```bash
npm install
npm run dev
```

Requer Node 22.18 ou mais novo e Git. Para usar o app de verdade, `claude` e/ou `codex` logados (o próprio app instala os dois).

## Antes de abrir o PR

```bash
npm run typecheck
npm test
```

- Os testes rodam offline, com CLIs falsos em `test/fixtures`. Inclua testes para comportamento novo.
- Acrescente uma linha em **Próxima versão** no [CHANGELOG.md](CHANGELOG.md) quando a mudança for visível para quem usa.
- Mantenha a interface do motor (`runTurn`, `EngineEvent`) estável.

## Código de terceiros

- Só entra código com licença que permita uso comercial (MIT, Apache-2.0, BSD, ISC…).
- Ao copiar ou adaptar um arquivo: mantenha o cabeçalho de licença original, anote que foi modificado
  e registre a origem no [NOTICE](NOTICE).
- Não copie código, componentes nem estilos do OpenBot (licença não comercial). Ele serve só como referência visual.

## Regras que não mudam

- Nunca extrair ou reutilizar o token OAuth das assinaturas para chamar as APIs diretamente.
  O Cardume só usa os CLIs oficiais.
- Nada de contas, tokens ou dados pessoais em commits, fixtures ou exemplos.

## Licença

Ao contribuir, você concorda que sua contribuição é licenciada sob a [MIT License](LICENSE) do projeto.
