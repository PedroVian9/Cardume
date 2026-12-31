import { ArrowLeft, ChevronDown, CircleHelp } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { Markdown } from './Markdown';
import changelog from '../../../../CHANGELOG.md?raw';
import { version } from '../../../../package.json';
import { Group } from './ui/settings';
import { HeaderTab, ViewHeader } from './ViewHeader';

const steps = [
  ['Conecte uma conta', 'Em Contas, verifique se o Claude Code ou o Codex está instalado e faça login no motor que você quer usar. Uma conta já basta para começar.'],
  ['Abra o projeto', 'Em Projetos, adicione a pasta onde o agente vai trabalhar. Use Nova sessão para começar uma conversa nessa pasta.'],
  ['Escolha quem responde', 'Selecione Claude Code ou Codex para conversar direto, um agente para usar as instruções da equipe ou um workflow para executar uma sequência de passos.'],
  ['Envie o pedido', 'Descreva o que você quer fazer. Use o clipe para anexar arquivos, arraste arquivos para o campo ou cole um print. Clique na miniatura para ampliar a imagem antes de enviar.'],
] as const;

const questions = [
  ['Preciso de senha ou cadastro para usar o Cardume?', 'Não. No primeiro acesso ele só pergunta o seu nome ou apelido e abre. O nome fica neste computador, e dá para mudar em Contas.'],
  ['Como instalo o Claude Code ou o Codex?', 'Abra Contas (a chave no pé da barra lateral) e clique em Instalar. O Cardume roda o instalador oficial (a tela mostra o endereço e o comando antes) e acompanha o andamento. Depois, clique em Entrar e faça o login no navegador. Basta um dos dois. O Claude Code precisa de um plano pago do Claude.'],
  ['Preciso de um repositório para usar o Cardume?', 'Não. Cada agente, skill e workflow mora numa pasta que você escolhe ao criar: a de um projeto (em .cardume/ dentro dela), uma pasta qualquer ou um repositório da equipe. Para trazer um repositório da equipe, use Adicionar pasta na barra lateral de Agentes.'],
  ['Onde o agente trabalha?', 'Numa conversa de projeto, na pasta do projeto. Pela aba Agentes, na pasta onde o agente mora. Se dois agentes têm o mesmo nome em pastas diferentes, a conversa de projeto usa o da pasta do projeto.'],
  ['Como atualizo os agentes e workflows da equipe?', 'No menu da pasta na barra lateral (ou no rodapé da conversa do projeto), clique em Carregar: o Cardume faz git pull e recarrega a lista. Num projeto, Enviar leva só o que está em .cardume/, para o branch atual. Carregar é o git pull do branch do projeto (traz também o código do remoto) e não roda se houver código alterado localmente.'],
  ['Como uso uma skill no chat?', 'Digite / no campo de mensagem e escolha uma skill da lista. O agente selecionado também recebe as skills vinculadas a ele. No motor Claude, a skill roda pelo próprio Claude Code, como no terminal: valem as skills das pastas de agentes e as que você já tem no Claude Code da máquina (as dela aparecem como "do Claude" no menu depois da primeira resposta).'],
  ['O agente fez uma pergunta ou pediu para ler um arquivo fora da pasta. E agora?', 'Nos níveis Editar arquivos e Comandos, o que o Claude Code perguntaria no terminal aparece como um cartão na conversa: O agente perguntou (escolha uma opção ou escreva a resposta), Aprovar leitura (libera a pasta do arquivo até o fim da resposta), Aprovar gravação ou Aprovar ferramenta. A resposta de uma pergunta vai direto para o agente; não digite senhas nem tokens nela. Aprovar libera só aquele pedido. Arquivos de login, chaves (~/.ssh, ~/.aws...), cookies e o .env de outros projetos nunca são lidos, nem com aprovação. Para um agendamento, em que ninguém aprova, cadastre em Contas > Leitura liberada as pastas que o agente lê fora do projeto (como a configuração de uma skill). No nível Editar não há terminal: se a skill precisa rodar um script ou um comando, suba para Comandos na tela de Contas.'],
  ['Como chamo outro agente no meio da conversa?', 'Digite @ no campo de mensagem e escolha um agente. Ele responde só aquela mensagem, com a última resposta da conversa como contexto. A conversa continua com quem foi escolhido em Quem responde.'],
  ['Por que o agente parou no meio do workflow?', 'Confira se o chat mostra uma pergunta ou um pedido de aprovação. Responda no cartão para continuar. Você também pode conferir o resultado e a situação de cada passo no chat.'],
  ['Por que o agente não consegue editar ou executar um comando?', 'Abra Contas e confira o nível de permissão da máquina. Esse nível vale para os chats e workflows. Se aparecer um pedido de aprovação, confira o comando antes de decidir.'],
  ['Posso usar outro modelo com um agente?', 'Sim. No seletor de modelo do chat, escolha qualquer modelo do Claude Code ou do Codex. O agente mantém as instruções e as skills, e a escolha vale só para aquela conversa. Ao trocar de agente, volta o modelo definido nele.'],
  ['O que é o Hub do time?', 'É a subaba Hub do time, nas abas Agentes e Skills: um lugar compartilhado, com uma pasta por produto, onde o time publica os agentes e as skills que funcionam, dá nota de 1 a 5, comenta e instala os dos colegas. Publicar um agente leva as skills que ele usa; publicar uma skill leva a pasta dela inteira (o Cardume recusa tokens e senhas e avisa sobre dados pessoais antes de enviar). Instalar copia os arquivos para uma pasta de agentes sua, sem commit, e avisa quando sai uma versão nova; arquivo que você já tem diferente só é trocado se você marcar Substituir. O plano mostra o que o agente pede (navegador, Claude in Chrome, casos), lido do próprio arquivo. A página de uma skill mostra os agentes que a usam. O hub é opcional e roda num servidor do próprio time: em Hub do time, clique em Conectar a um hub e informe o endereço e o seu token (guardado cifrado neste computador). O token é pessoal: é ele que diz ao hub quem você é, então não empreste. Quem ainda não tem um hub sobe um com npm run hub, na pasta do código do Cardume; o README explica como cadastrar as pessoas e deixar num servidor.'],
  ['Como tiro do hub um agente ou uma skill que publiquei?', 'Em Hub do time, abra Meus no hub e use o menu (os três pontos) do card, ou abra a página do item e clique em Remover do hub no topo. Só quem publicou vê a opção. Saem do hub as versões, as notas, os comentários e a contagem de instalações; quem já instalou continua com os arquivos na pasta, e a sua cópia também fica.'],
  ['Como um agente usa sites como o Zendesk?', 'Abra a aba Navegador e entre no site com a sua conta: o login fica guardado neste computador, separado do seu navegador. No agente, ligue a seção Navegador e liste os sites que ele pode abrir: sem nenhum site na lista, ele não abre nada (dá para liberar qualquer site, com um aviso). Numa conversa com esse agente, ele abre e lê as páginas com a sua sessão; para clicar, digitar, escolher ou apertar uma tecla, pede a sua aprovação num cartão a cada ação, e o navegador aparece ao lado do chat para você acompanhar. O botão do globo no topo da conversa (ou Ctrl+Shift+B) abre o navegador a qualquer hora. Ele só mexe nas abas dele, nunca nas que você abriu. Campos de senha são recusados, e endereços internos (localhost, rede da empresa) só abrem se você liberar em Regras dos agentes. Com a permissão Só leitura, ele só abre e lê páginas.'],
  ['E o Claude in Chrome?', 'No agente, na seção Navegador, ligue Claude in Chrome (chrome: sim). O agente passa a usar a extensão Claude in Chrome no seu Chrome, com os logins de lá. Só funciona no motor Claude, e o Chrome precisa estar aberto com a extensão ligada. Com a permissão Só leitura, ele só lê: abre abas, navega e lê as páginas.'],
  ['Como deixo um agente trabalhando em horários marcados?', 'Na aba Agenda, crie um agendamento: escolha o projeto, quem responde (um agente ou um workflow), o pedido e os horários (fixos, como 09:00 e 14:00, ou de tempos em tempos) e os dias. Cada execução abre uma conversa nova no projeto. Só funciona com o Cardume aberto: um horário perdido roda uma vez quando você abrir o app, se a opção estiver ligada. Ninguém está ali para aprovar, então um pedido de aprovação é negado depois de dois minutos: deixe o que o agente precisa já liberado em Contas.'],
  ['O que o Maestro faz?', 'É a conversa na esquerda do Escritório virtual. Peça em linguagem comum e ele cria e muda agentes, salas, tarefas, equipes, workflows, agendamentos e reuniões, mostrando cada ação na planta. A maioria das ações tem Desfazer enquanto o app está aberto, e apagar sempre pede a sua confirmação. Ele não edita arquivos do projeto nem roda comandos, e em Só leitura também não cria agentes nem workflows. Usa a conta do motor que você escolher ao começar.'],
  ['Por que uma tarefa do quadro está na fila?', 'Duas tarefas no mesmo projeto mexeriam nos mesmos arquivos, então a segunda espera a primeira. Um agente também faz uma tarefa por vez. O cartão diz o que está na frente, e as duas regras se desligam em Ajustes do escritório. Conversas e agendamentos não entram na fila: quando dividem a pasta com outro trabalho, a planta avisa.'],
  ['Para que serve o Escritório virtual?', 'É a planta onde cada agente tem uma mesa e aparece em tempo real: trabalhando, esperando você, livre ou cochilando. Clique num agente para conversar com ele, ver os arquivos e mudar o visual; a conversa é a mesma da aba Agentes. No Quadro você cria tarefas para um agente, vários ou um workflow, que executam e revisam; na Daily vê o que cada um fez, faz e vai fazer; em Equipes junta quem trabalha junto; em Conversas faz uma reunião com ata; e o Jornal resume o dia. Clicar no quadro branco, no painel da equipe ou na mesa de uma sala abre isso ali mesmo, só com o que é dela. Em Editar, você escolhe a mesa central, onde acontece a daily de todas as equipes. Olhar a planta não gasta nada das suas contas: só as tarefas e as conversas em grupo usam os agentes, com a permissão e as aprovações de sempre e com o limite que você definir. Pausar para o trabalho novo.'],
  ['Como monto o time que analisa chamados e abre o PR?', 'Na barra lateral de Agentes, clique em Montar o time de suporte. Escolha a pasta da equipe e um ponto de partida (em branco, um modelo pronto ou o perfil que a equipe já gravou na pasta), confira os endereços, a versão, o banco e as convenções de branch, commit e PR, e veja na última etapa o que vai ser criado. A base é a mesma para todas as equipes; o que é da sua fica na skill perfil-da-equipe, que vai junto no Enviar. Para ir do chamado ao PR, use o workflow chamado-ate-pr numa conversa do projeto do código, com o nível Comandos: o plano da correção, o push e o PR passam pela sua aprovação.'],
  ['Como ligo o verificador de SQL, a comparação de extrações, a validação de XML ou os requisitos?', 'No assistente Montar o time de suporte, passo Ferramentas: ligue as que a sua equipe usa. Cada uma vira uma skill na pasta, com os scripts ao lado, e entra só no agente que a usa (o analista ou o revisor de parecer). O passo mostra se o Python foi encontrado e o nível atual: os scripts rodam no nível Comandos, e você pode pedir aprovação antes de cada script Python. Quem atende vários produtos cadastra o Catálogo de produtos no mesmo passo.'],
  ['Que token do GitHub eu uso?', 'Se você já entra pelo gh, escolha Login desta máquina em Contas: o Cardume nem vê o token. Se preferir um token, crie um token fino com acesso só ao repositório da equipe e Contents: ler e escrever. Um token clássico que pode mais do que ler e gravar repositórios (administrar a organização, apagar repositórios) é recusado.'],
  ['Posso voltar para a 0.14.2 depois de atualizar?', 'Não sem perder coisas de vista: a 0.14.2 não encontra as conversas com agentes nem os agentes guardados em .cardume/. Nada é apagado, e tudo volta a aparecer quando você atualizar de novo. Se quiser poder voltar, copie antes a pasta de dados do Cardume (no Windows, %APPDATA%\\Cardume).'],
  ['Onde ficam minhas conversas e contas?', 'As conversas ficam no banco local do Cardume. As contas usam os logins oficiais do Claude Code e do Codex nesta máquina. Os agentes, skills e workflows ficam nas pastas escolhidas, e o Git dessas pastas é o que compartilha com a equipe.'],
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
