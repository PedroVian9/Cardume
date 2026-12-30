// Sobe o servidor do hub de agentes nesta máquina ou num servidor do time, e cuida de quem pode usar.
//
//   npm run hub                                      sobe o servidor
//   npm run hub -- pessoa criar <login> "<nome>"     cadastra a pessoa e mostra o token dela (uma vez só; repetir troca o token)
//   npm run hub -- pessoa revogar <login>            o token dela para de valer na hora
//   npm run hub -- pessoa listar
//
// Variáveis (todas opcionais):
//   HUB_PORTA  porta (padrão 4317)
//   HUB_HOST   endereço de escuta (padrão 127.0.0.1; outro endereço abre para a rede e exige pessoas cadastradas)
//   HUB_DADOS  pasta do banco (padrão ~/.cardume-hub)
//   HUB_TOKEN  token único de um hub local sem pessoas cadastradas (com pessoas, vale o token de cada uma)

import { homedir } from 'node:os';
import { join } from 'node:path';
import { isLoopback, startHubServer } from '../src/hub/server.ts';
import { HubStore } from '../src/hub/store.ts';
import { HUB_PORTA_PADRAO } from '../src/shared/hub.ts';

const env = process.env;
const porta = Number(env.HUB_PORTA) || HUB_PORTA_PADRAO;
const host = env.HUB_HOST?.trim() || '127.0.0.1';
const dados = env.HUB_DADOS?.trim() || join(homedir(), '.cardume-hub');

const [grupo, acao, login, ...nome] = process.argv.slice(2);
if (grupo) people();
else await serve();

function people(): void {
  const store = new HubStore(join(dados, 'hub.db'));
  try {
    if (grupo === 'pessoa' && acao === 'criar' && login && nome.length) {
      const token = store.addPerson(login, nome.join(' '));
      console.log(`${nome.join(' ')} (${login}) pode usar o hub. Token, que não será mostrado de novo:\n\n${token}\n\nEntregue por um canal seguro. A pessoa informa em Hub do time > Servidor do hub.`);
    } else if (grupo === 'pessoa' && acao === 'revogar' && login) {
      console.log(store.revokePerson(login) ? `O token de ${login} não vale mais.` : `${login} não tem acesso a este hub.`);
    } else if (grupo === 'pessoa' && acao === 'listar') {
      for (const p of store.people()) console.log(`${p.login}\t${p.nome}${p.revogadoEm ? '\trevogado' : ''}`);
    } else {
      console.error('Use: npm run hub -- pessoa criar <login> "<nome>" | revogar <login> | listar');
      process.exitCode = 1;
    }
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  } finally {
    store.close();
  }
}

async function serve(): Promise<void> {
  let hub: Awaited<ReturnType<typeof startHubServer>>;
  try {
    hub = await startHubServer({ dados, porta, host, token: env.HUB_TOKEN?.trim() || undefined, log: (l) => console.log(l) });
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
    return;
  }
  const porPessoa = hub.store.hasPeople();
  console.log(`Hub de agentes no ar em ${hub.url}`);
  console.log(`Dados em ${join(dados, 'hub.db')} · ${porPessoa ? 'token por pessoa' : `só esta máquina, com a identidade declarada pelo app${env.HUB_TOKEN ? ' (token exigido)' : ''}`}`);
  if (!isLoopback(host)) console.log(`Aberto para a rede na porta ${porta}, sem criptografia: ponha um proxy com HTTPS na frente, senão os tokens passam abertos.`);

  const sair = () => {
    void hub.close().then(() => process.exit(0));
  };
  process.on('SIGINT', sair);
  process.on('SIGTERM', sair);
}
