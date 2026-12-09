import { ArrowLeft, ChevronDown, CircleHelp } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { version } from '../../../../package.json';
import changelog from '../../../../CHANGELOG.md?raw';
import { Markdown } from './Markdown';
import { Group } from './ui/settings';
import { HeaderTab, ViewHeader } from './ViewHeader';

const steps = [
  ['Conecte uma conta', 'Em Contas, verifique se o Claude Code ou o Codex está instalado e faça login no motor que você quer usar. Uma conta já basta para começar.'],
  ['Abra o projeto', 'Em Projetos, adicione a pasta onde o agente vai trabalhar. Use Nova sessão para começar uma conversa nessa pasta.'],
  ['Escolha quem responde', 'Selecione Claude Code ou Codex para conversar direto, um agente para usar as instruções da equipe ou um workflow para executar uma sequência de passos.'],
  ['Envie o pedido', 'Descreva o que você quer fazer. Use o clipe para anexar arquivos, arraste arquivos para o campo ou cole um print. Clique na miniatura para ampliar a imagem antes de enviar.'],
] as const;

const questions = [
  ['Como atualizo os agentes e workflows da equipe?', 'Clique em Carregar. O Cardume atualiza o clone do repositório da equipe e recarrega agentes, skills e workflows.'],
  ['Como uso uma skill no chat?', 'Digite / no campo de mensagem e escolha uma skill da lista. O agente selecionado também recebe as skills vinculadas a ele.'],
  ['Como chamo outro agente no meio da conversa?', 'Digite @ no campo de mensagem e escolha um agente. Ele responde só aquela mensagem, com a última resposta da conversa como contexto. A conversa continua com quem foi escolhido em Quem responde.'],
  ['Por que o agente parou no meio do workflow?', 'Confira se o chat mostra uma pergunta ou um pedido de aprovação. Responda no cartão para continuar. Você também pode conferir o resultado e a situação de cada passo no chat.'],
  ['Por que o agente não consegue editar ou executar um comando?', 'Abra Contas e confira o nível de permissão da máquina. Esse nível vale para os chats e workflows. Se aparecer um pedido de aprovação, confira o comando antes de decidir.'],
  ['Posso usar outro modelo com um agente?', 'Sim. No seletor de modelo do chat, escolha qualquer modelo do Claude Code ou do Codex. O agente mantém as instruções e as skills, e a escolha vale só para aquela conversa. Ao trocar de agente, volta o modelo definido nele.'],
  ['Onde ficam minhas conversas e contas?', 'As conversas ficam no banco local do Cardume. As contas usam os logins oficiais do Claude Code e do Codex nesta máquina. O repositório da equipe guarda a configuração compartilhada de agentes, skills e workflows.'],
] as const;

export function HelpPage({ onBack }: { onBack: () => void }) {
  const tabClass = 'rounded-lg px-3 py-2 text-sm font-medium text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-text data-[state=active]:bg-surface-hover data-[state=active]:text-text';
  const panelClass = 'mt-4 rounded-md focus-visible:outline-2 focus-visible:outline-text';
  return (
    <>
      <ViewHeader><HeaderTab title="Ajuda" icon={<CircleHelp className="size-3.5 text-text-muted" />} /></ViewHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-7 sm:px-8">
        <div className="mx-auto max-w-3xl">
          <button type="button" onClick={onBack}
            className="mb-5 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-text-muted hover:bg-surface-hover hover:text-text">
            <ArrowLeft className="size-4" /> Voltar
          </button>
          <h1 className="text-2xl font-semibold tracking-tight text-text">Ajuda</h1>
          <p className="mb-5 mt-1 text-sm text-text-muted">Cardume · versão {version}</p>
          <Tabs.Root defaultValue="guia">
            <Tabs.List aria-label="Seções da ajuda" className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
              <Tabs.Trigger value="guia" className={tabClass}>Como usar</Tabs.Trigger>
              <Tabs.Trigger value="faq" className={tabClass}>Dúvidas frequentes</Tabs.Trigger>
              <Tabs.Trigger value="versoes" className={tabClass}>Histórico de versões</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="guia" className={panelClass}>
              <Group>
                <ol className="divide-y divide-border px-4">
                  {steps.map(([title, text]) => (
                    <li key={title} className="py-3 text-sm">
                      <h3 className="font-medium text-text">{title}</h3>
                      <p className="mt-1 leading-relaxed text-text-secondary">{text}</p>
                    </li>
                  ))}
                </ol>
              </Group>
            </Tabs.Content>
            <Tabs.Content value="faq" className={panelClass}>
              <Group className="divide-y divide-border">
                {questions.map(([question, answer]) => (
                  <details key={question} className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-text hover:bg-surface-hover focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-text">
                      {question}
                      <ChevronDown aria-hidden className="size-4 shrink-0 text-text-muted group-open:rotate-180" />
                    </summary>
                    <p className="px-4 pb-3 text-sm leading-relaxed text-text-secondary">{answer}</p>
                  </details>
                ))}
              </Group>
            </Tabs.Content>
            <Tabs.Content value="versoes" className={panelClass}>
              <Markdown text={changelog.replace(/^# Changelog\r?\n+/, '')} />
            </Tabs.Content>
          </Tabs.Root>
        </div>
      </div>
    </>
  );
}
