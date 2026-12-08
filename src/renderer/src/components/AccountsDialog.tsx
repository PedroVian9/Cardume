import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, LogIn, MoreHorizontal, Plus, RefreshCw, Star, Trash2, XCircle } from 'lucide-react';
import type { AccountInfo, AccountStatusInfo, EngineName, EnginesInfo } from '../../../shared/api';
import { cn, errMsg } from '@/lib/utils';
import { Dialog } from './ui/dialog';
import { Input } from './ui/input';
import { Group, Section } from './ui/settings';
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from './ui/menu';
import { EngineIcon, ENGINE_LABEL } from './EngineDot';

type StatusMap = Record<string, AccountStatusInfo | 'checking'>;
const k = (a: { motor: string; nome: string }) => `${a.motor}/${a.nome}`;

/** Contas: adicionar, logar, status e conta padrão de cada motor. */
export function AccountsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [status, setStatus] = useState<StatusMap>({});
  const [engines, setEngines] = useState<EnginesInfo>();
  const [error, setError] = useState<string>();

  const check = useCallback(async (a: AccountInfo) => {
    setStatus((s) => ({ ...s, [k(a)]: 'checking' }));
    const st = await window.orca.accountStatus(a.motor, a.nome).catch((err) => ({ loggedIn: false, detail: errMsg(err) }));
    setStatus((s) => ({ ...s, [k(a)]: st }));
  }, []);

  const reload = useCallback(async () => {
    try {
      const list = await window.orca.accounts();
      setAccounts(list);
      for (const a of list) void check(a);
    } catch (err) {
      setError(errMsg(err));
    }
  }, [check]);

  useEffect(() => {
    if (!open) return;
    setError(undefined);
    void reload();
    void window.orca.engines().then(setEngines);
  }, [open, reload]);

  // Ao voltar para a janela depois do login no terminal, confere de novo.
  useEffect(() => {
    if (!open) return;
    const h = () => accounts.forEach((a) => void check(a));
    window.addEventListener('focus', h);
    return () => window.removeEventListener('focus', h);
  }, [open, accounts, check]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await fn();
      await reload();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Contas" className="w-[min(580px,calc(100vw-32px))]"
      description="Cada conta é uma pasta de login separada do CLI. O Orca só chama o login oficial e nunca lê os tokens. Fica só nesta máquina.">
      {error && <p className="mb-3 rounded-lg bg-danger/12 px-3 py-2 text-sm text-danger-text">{error}</p>}
      <div className="flex flex-col gap-6">
        {(['claude', 'codex'] as EngineName[]).map((motor) => (
          <EngineSection
            key={motor}
            motor={motor}
            installed={engines?.[motor]}
            accounts={accounts.filter((a) => a.motor === motor)}
            status={status}
            onCheck={check}
            onAdd={(nome, pasta) => act(() => window.orca.addAccount(motor, nome, pasta))}
            onLogin={(a) => act(() => window.orca.loginAccount(a.motor, a.nome))}
            onDefault={(a) => act(() => window.orca.setDefaultAccount(a.motor, a.nome))}
            onRemove={(a) => confirm(`Tirar a conta "${a.nome}" do Orca? A pasta de login continua no disco.`) && act(() => window.orca.removeAccount(a.motor, a.nome))}
          />
        ))}
      </div>
    </Dialog>
  );
}

function EngineSection({ motor, installed, accounts, status, onCheck, onAdd, onLogin, onDefault, onRemove }: {
  motor: EngineName;
  installed?: boolean;
  accounts: AccountInfo[];
  status: StatusMap;
  onCheck: (a: AccountInfo) => void;
  onAdd: (nome: string, pasta?: string) => Promise<void>;
  onLogin: (a: AccountInfo) => void;
  onDefault: (a: AccountInfo) => void;
  onRemove: (a: AccountInfo) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [nome, setNome] = useState('');
  const [pasta, setPasta] = useState('');
  const home = motor === 'claude' ? '~/.claude' : '~/.codex';

  return (
    <Section
      title={ENGINE_LABEL[motor]}
      action={
        <button onClick={() => setAdding(!adding)} className="flex h-6 items-center gap-1 rounded-md px-1.5 text-xs text-text-muted hover:bg-surface-hover hover:text-text">
          <Plus className="size-3.5" /> Conta
        </button>
      }
    >
      {installed === false && <p className="rounded-lg bg-danger/12 px-3 py-2 text-sm text-danger-text">O CLI “{motor}” não foi encontrado no PATH.</p>}
      <Group>
        {!accounts.length && !adding && (
          <div className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-text-muted">
            <EngineIcon motor={motor} />
            Sem contas cadastradas: usa o login padrão do <code className="font-mono text-xs">{motor}</code> desta máquina.
          </div>
        )}
        {accounts.map((a) => {
          const st = status[k(a)];
          return (
            <div key={a.nome} className="flex min-h-12 items-center gap-2.5 border-b border-border px-3 py-1.5 last:border-b-0">
              <EngineIcon motor={motor} className="size-4" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  {a.nome}
                  {a.padrao && <Star className="size-3 fill-warning text-warning" />}
                </div>
                <div className="selectable truncate font-mono text-[11px] text-text-dim" title={a.pasta}>{a.pasta}</div>
              </div>
              <span className="flex max-w-[170px] shrink-0 items-center gap-1.5 text-xs">
                {st === 'checking' || st === undefined ? (
                  <><Loader2 className="size-3.5 animate-spin text-text-muted" /><span className="text-text-muted">verificando</span></>
                ) : st.loggedIn ? (
                  <><CheckCircle2 className="size-3.5 shrink-0 text-success" /><span className="truncate text-success" title={st.detail}>{st.detail}</span></>
                ) : (
                  <button onClick={() => onLogin(a)} className="flex items-center gap-1.5 rounded-full bg-light px-2.5 py-1 font-semibold text-light-fg hover:bg-white">
                    <LogIn className="size-3.5" /> Fazer login
                  </button>
                )}
              </span>
              <MenuRoot>
                <MenuTrigger asChild>
                  <button className="flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text"><MoreHorizontal className="size-4" /></button>
                </MenuTrigger>
                <MenuContent align="end">
                  {!a.padrao && <MenuItem icon={<Star />} onSelect={() => onDefault(a)}>Usar como padrão</MenuItem>}
                  <MenuItem icon={<LogIn />} onSelect={() => onLogin(a)}>Fazer login de novo</MenuItem>
                  <MenuItem icon={<RefreshCw />} onSelect={() => onCheck(a)}>Verificar status</MenuItem>
                  <MenuSeparator />
                  <MenuItem icon={<Trash2 />} danger onSelect={() => onRemove(a)}>Tirar do Orca</MenuItem>
                </MenuContent>
              </MenuRoot>
            </div>
          );
        })}
        {adding && (
          <form
            className={cn('flex flex-col gap-2 p-3', accounts.length > 0 && 'border-t border-border')}
            onSubmit={async (e) => {
              e.preventDefault();
              await onAdd(nome.trim(), pasta.trim() || undefined);
              setNome('');
              setPasta('');
              setAdding(false);
            }}
          >
            <div className="flex gap-2">
              <Input autoFocus value={nome} onChange={(e) => setNome(e.target.value.toLowerCase().replace(/\s+/g, '-'))} placeholder="nome (ex.: conta-2)" className="h-8 w-40 text-sm" />
              <Input value={pasta} onChange={(e) => setPasta(e.target.value)} placeholder={`pasta (vazio = nova · ${home} = login atual)`} className="h-8 flex-1 font-mono text-xs" />
            </div>
            <div className="flex justify-end gap-1.5">
              <button type="button" onClick={() => setAdding(false)} className="h-7 rounded-full px-3 text-xs text-text-muted hover:bg-surface-hover hover:text-text">Cancelar</button>
              <button type="submit" disabled={!nome.trim()} className="h-7 rounded-full bg-light px-3 text-xs font-semibold text-light-fg hover:bg-white disabled:opacity-35">Adicionar</button>
            </div>
          </form>
        )}
      </Group>
      {accounts.length > 1 && <p className="px-1 text-xs text-text-dim">A estrela marca a conta padrão. Trocar de conta começa uma sessão nova nas conversas.</p>}
    </Section>
  );
}
