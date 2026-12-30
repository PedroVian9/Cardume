// Usuário do sistema desta máquina, em forma normalizada. O app não pede login: isto só identifica o autor no hub do time.

export interface MachineEnv {
  USERNAME?: string;
  USERDOMAIN?: string;
  COMPUTERNAME?: string;
  USER?: string;
}

export interface SplitLogin {
  /** Nome que vai para o Windows (sem domínio, ou o UPN inteiro). */
  nome: string;
  /** Domínio; undefined quando o login é um UPN (usuario@empresa.com). */
  dominio?: string;
  /** Forma normalizada, para mostrar e guardar: DOMINIO\usuario ou usuario@empresa.com. */
  login: string;
}

export function defaultDomain(env: MachineEnv): string {
  return env.USERDOMAIN || env.COMPUTERNAME || '.';
}

/** Usuário da sessão atual do sistema: DOMINIO\usuario no Windows, o nome do usuário nos outros. */
export function machineUser(env: MachineEnv, windows: boolean, osUser = ''): string {
  if (!windows) return env.USER || osUser;
  return `${defaultDomain(env)}\\${env.USERNAME || osUser}`;
}

/** "DOM\joao" | "joao@dom.com" | "joao" (usa o domínio padrão) -> partes e forma normalizada. */
export function splitLogin(usuario: string, dominio?: string): SplitLogin {
  const u = (usuario ?? '').trim();
  if (!u) throw new Error('Informe o usuário.');
  if (u.includes('\\')) {
    const i = u.indexOf('\\');
    const dom = u.slice(0, i).trim() || (dominio ?? '.');
    const nome = u.slice(i + 1).trim();
    if (!nome) throw new Error('Informe o usuário depois da barra.');
    return { nome, dominio: dom, login: `${dom.toUpperCase()}\\${nome.toLowerCase()}` };
  }
  if (u.includes('@')) return { nome: u, login: u.toLowerCase() };
  const dom = (dominio ?? '.').trim() || '.';
  return { nome: u, dominio: dom, login: `${dom.toUpperCase()}\\${u.toLowerCase()}` };
}

/** Mesmo usuário? (sem diferenciar maiúsculas; "." vale como o nome do computador). */
export function sameUser(a: string, b: string, computador = ''): boolean {
  const norm = (s: string) => s.trim().toLowerCase().replace(/^\.\\/, `${computador.toLowerCase()}\\`);
  return !!a && !!b && norm(a) === norm(b);
}
