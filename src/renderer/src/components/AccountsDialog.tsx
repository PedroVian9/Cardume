import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle, CheckCircle2, Globe, KeyRound, Loader2, LogOut, MoreHorizontal, Pencil, Plus, RefreshCw, Star, Trash2, UserRound,
} from 'lucide-react';
import { PERMISSIONS, PERMISSION_HINT, PERMISSION_LABEL } from '@/lib/permissions';
import type { PermissionLevel } from '../../../shared/api';
import type { AccountInfo, AccountStatusInfo, AutoSwitchConfig, CliVersionInfo, EngineName } from '../../../shared/api';
import { cleanName, MAX_NAME } from '../../../shared/profile';
import { cn, errMsg } from '@/lib/utils';
import { useInstalls } from '@/lib/install';
import { loadModels } from '@/lib/models';
import { Dialog } from './ui/dialog';
import { Input } from './ui/input';
import { Group, Row, Section, Switch } from './ui/settings';
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from './ui/menu';
import { EngineIcon, ENGINE_LABEL } from './EngineDot';
import { InstallEngine, LoginButtons, LoginPanel, type LoginState } from './EngineSetup';
import { GithubSection } from './GithubSection';

type StatusMap = Record<string, AccountStatusInfo | 'checking'>;
const k = (a: { motor: string; nome: string }) => `${a.motor}/${a.nome}`;
const accountName = (a: AccountInfo) => (a.maquina ? 'Login desta máquina' : a.nome);

/**
 * Contas: adicionar, renomear, logar, status e conta padrão de cada motor. O login roda o CLI oficial
 * em segundo plano: o navegador abre sozinho e aqui aparece o endereço, o código do
 * dispositivo e, se o CLI pedir, um campo para colar o código. O Cardume nunca vê os tokens.
 */
export function AccountsDialog({ open, onOpenChange, nome, onRenameMe }: { open: boolean; onOpenChange: (o: boolean) => void; nome?: string; onRenameMe: (nome: string) => Promise<void> }) {
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [status, setStatus] = useState<StatusMap>({});
  const [versions, setVersions] = useState<Partial<Record<EngineName, CliVersionInfo>>>({});
  const [updating, setUpdating] = useState<EngineName>();
  const [logins, setLogins] = useState<Record<string, LoginState>>({});
  const [error, setError] = useState<string>();
  const { concluidas } = useInstalls();

  const check = useCallback(async (a: AccountInfo) => {
    setStatus((s) => ({ ...s, [k(a)]: 'checking' }));
    const st = await window.cardume.accountStatus(a.motor, a.nome).catch((err) => ({ loggedIn: false, detail: errMsg(err) }));
    setStatus((s) => ({ ...s, [k(a)]: st }));
  }, []);

  const reload = useCallback(async () => {
    try {
      const list = await window.cardume.accounts();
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
    void window.cardume.cliVersions().then(setVersions).catch(() => {});
  }, [open, reload, concluidas]);

  useEffect(() => window.cardume.onLoginProgress((ev) => {
    setLogins((l) => (l[k(ev)] ? { ...l, [k(ev)]: { ...l[k(ev)]!, progress: ev } } : l));
  }), []);

  const act = async (fn: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await fn();
      await reload();
    } catch (err) {
      setError(errMsg(err));
    }
  };

  const login = async (a: AccountInfo, dispositivo = false) => {
    setError(undefined);
    setLogins((l) => ({ ...l, [k(a)]: { dispositivo } }));
    try {
      await window.cardume.loginAccount(a.motor, a.nome, { dispositivo });
      void loadModels(true);
    } catch (err) {
      const msg = errMsg(err);
      if (!/cancelado/i.test(msg)) setError(msg);
    } finally {
      setLogins((l) => {
        const { [k(a)]: _, ...rest } = l;
        return rest;
      });
      void check(a);
    }
  };

  const update = async (motor: EngineName) => {
    setError(undefined);
    setUpdating(motor);
    try {
      const v = await window.cardume.updateCli(motor);
      setVersions((s) => ({ ...s, [motor]: v }));
      void loadModels(true);
      void reload();
    } catch (err) {
      setError(`Não deu para atualizar o ${ENGINE_LABEL[motor]}: ${errMsg(err)}`);
    } finally {
      setUpdating(undefined);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Contas" className="w-[min(620px,calc(100vw-32px))]"
      description="Cada conta é uma pasta de login separada do CLI. O Cardume só chama o login oficial e nunca lê os tokens dos CLIs. Fica só nesta máquina.">
      {error && <p className="selectable mb-3 whitespace-pre-wrap rounded-lg bg-danger/12 px-3 py-2 text-sm text-danger-text">{error}</p>}
      <div className="flex flex-col gap-6">
        {nome && <MySection nome={nome} onRename={onRenameMe} />}
        {(['claude', 'codex'] as EngineName[]).map((motor) => (
          <EngineSection
            key={motor}
            motor={motor}
            version={versions[motor]}
            updating={updating === motor}
            onUpdate={() => update(motor)}
            accounts={accounts.filter((a) => a.motor === motor)}
            status={status}
            logins={logins}
            onCheck={check}
            onAdd={async (nome, pasta) => {
              // Erro volta para o formulário, que mostra a mensagem ali mesmo.
              setError(undefined);
              await window.cardume.addAccount(motor, nome, pasta);
              await reload();
              // Pasta nova: já abre o login no navegador. Pasta existente: só confere se já está logada.
              if (!pasta) void login({ motor, nome, pasta: '', padrao: false });
            }}
            onRename={async (a, novo) => {
              setError(undefined);
              await window.cardume.renameAccount(a.motor, a.nome, novo);
              await reload();
            }}
            onLogin={login}
            onSubmitCode={(a, code) => void window.cardume.loginSubmit(a.motor, a.nome, code)}
            onCancelLogin={(a) => void window.cardume.loginCancel(a.motor, a.nome)}
            onLogout={(a) => confirm(`Sair da conta "${accountName(a)}" do ${ENGINE_LABEL[motor]}?`) && act(() => window.cardume.logoutAccount(a.motor, a.nome))}
            onDefault={(a) => act(() => window.cardume.setDefaultAccount(a.motor, a.nome))}
            onRemove={(a) => confirm(`Tirar a conta "${a.nome}" do Cardume? A pasta de login continua no disco.`) && act(() => window.cardume.removeAccount(a.motor, a.nome))}
          />
        ))}
        <GithubSection />
        <PermissionSection />
        <ApprovalSection />
        <ReadFoldersSection />
        <AutoSwitchSection />
      </div>
    </Dialog>
  );
}

/**
 * Teto de permissão dos agentes nesta máquina. O agente pode pedir menos no arquivo dele;
 * vale sempre o menor. Fica só aqui, nunca nas pastas de agentes.
 */
function PermissionSection() {
  const [nivel, setNivel] = useState<PermissionLevel>();
  useEffect(() => { void window.cardume.permissionCeiling().then(setNivel); }, []);
  const choose = async (p: PermissionLevel) => {
    if (p === 'total' && !confirm('Permissão total: os agentes rodam sem nenhuma checagem e podem mexer em qualquer arquivo ou programa deste computador, seguindo instruções que vêm do repositório da equipe. Continuar?')) return;
    setNivel(await window.cardume.setPermissionCeiling(p));
  };
  if (!nivel) return null;
  return (
    <Section title="Permissão dos agentes nesta máquina">
      <Group>
        {PERMISSIONS.map((p) => (
          <button key={p} onClick={() => void choose(p)}
            className="flex w-full items-start gap-2.5 border-b border-border px-3 py-2 text-left last:border-b-0 hover:bg-surface-hover">
            <span className={cn('mt-1 flex size-3.5 shrink-0 items-center justify-center rounded-full border', nivel === p ? 'border-accent' : 'border-border-strong')}>
              {nivel === p && <span className="size-2 rounded-full bg-accent" />}
            </span>
            <span className="min-w-0">
              <span className={cn('block text-sm font-medium', p === 'total' ? 'text-warning' : 'text-text')}>{PERMISSION_LABEL[p]}</span>
              <span className="block text-xs text-text-muted">{PERMISSION_HINT[p]}</span>
            </span>
          </button>
        ))}
      </Group>
      <p className="px-1 text-xs text-text-dim">Vale para todos os agentes e chats desta máquina. A permissão é de quem usa, não vem do arquivo do agente.</p>
    </Section>
  );
}

function ApprovalSection() {
  const [saved, setSaved] = useState<string>();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void window.cardume.approvalCommands().then((commands) => {
      const text = commands.join('\n');
      setSaved(text);
      setDraft(text);
    }).catch((err) => setError(errMsg(err)));
  }, []);

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const commands = await window.cardume.setApprovalCommands(draft.split('\n').map((line) => line.trim()).filter(Boolean));
      const text = commands.join('\n');
      setSaved(text);
      setDraft(text);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Aprovação de comandos">
      <p className="px-1 text-xs text-text-muted">No nível Comandos, cada execução com um desses prefixos pede sua aprovação. A lista vale nesta máquina.</p>
      <textarea aria-label="Prefixos de comando que pedem aprovação" rows={3} value={draft}
        placeholder="Um prefixo por linha" disabled={saved === undefined || saving} onChange={(e) => setDraft(e.target.value)}
        className="w-full rounded-md border border-border-strong bg-canvas px-3 py-2 font-mono text-sm text-text" />
      {error && <p role="alert" className="px-1 text-xs text-danger-text">{error}</p>}
      <button onClick={() => void save()} disabled={saving || saved === undefined || draft === saved}
        className="ml-auto block rounded-md border border-border-strong px-3 py-1.5 text-sm hover:bg-surface-hover disabled:opacity-50">Salvar prefixos</button>
    </Section>
  );
}

/**
 * Pastas que os agentes leem sem o cartão Aprovar leitura (Editar e Comandos), inclusive nos agendamentos,
 * em que ninguém aprova. Só desta máquina; os arquivos de login e de credenciais continuam bloqueados.
 */
function ReadFoldersSection() {
  const [saved, setSaved] = useState<string>();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void window.cardume.readFolders().then((pastas) => {
      const text = pastas.join('\n');
      setSaved(text);
      setDraft(text);
    }).catch((err) => setError(errMsg(err)));
  }, []);

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const pastas = await window.cardume.setReadFolders(draft.split('\n').map((line) => line.trim()).filter(Boolean));
      const text = pastas.join('\n');
      setSaved(text);
      setDraft(text);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  const add = async () => {
    const pasta = await window.cardume.pickFolder('Pasta que os agentes podem ler sem pedir');
    if (pasta) setDraft((d) => (d.trim() ? `${d.trimEnd()}\n${pasta}` : pasta));
  };

  return (
    <Section title="Leitura liberada">
      <p className="px-1 text-xs text-text-muted">
        Nos níveis Editar e Comandos, os agentes leem estas pastas sem o cartão Aprovar leitura, inclusive nos agendamentos.
        Use para a configuração que uma skill lê fora do projeto (como ~/.claude/minha-skill). Arquivos de login e de credenciais continuam bloqueados. Vale nesta máquina.
      </p>
      <textarea aria-label="Pastas que os agentes leem sem pedir" rows={3} value={draft}
        placeholder="Uma pasta por linha (caminho completo)" disabled={saved === undefined || saving} onChange={(e) => setDraft(e.target.value)}
        className="w-full rounded-md border border-border-strong bg-canvas px-3 py-2 font-mono text-sm text-text" />
      {error && <p role="alert" className="px-1 text-xs text-danger-text">{error}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={() => void add()} disabled={saving || saved === undefined}
          className="rounded-md border border-border-strong px-3 py-1.5 text-sm hover:bg-surface-hover disabled:opacity-50">Escolher pasta…</button>
        <button onClick={() => void save()} disabled={saving || saved === undefined || draft === saved}
          className="rounded-md border border-border-strong px-3 py-1.5 text-sm hover:bg-surface-hover disabled:opacity-50">Salvar pastas</button>
      </div>
    </Section>
  );
}

/** Como a pessoa quer ser chamada: pedido no primeiro acesso, mudado aqui. */
function MySection({ nome, onRename }: { nome: string; onRename: (nome: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  const save = async () => {
    if (draft === undefined || !cleanName(draft)) return;
    try { await onRename(draft); setDraft(undefined); setError(undefined); } catch (err) { setError(errMsg(err)); }
  };
  return (
    <Section title="Você">
      <Group>
        {draft === undefined
          ? <Row icon={<UserRound />} label={nome} sub="É assim que o Cardume chama você, aqui e no hub do time." chevron={false}
              value={<button onClick={() => setDraft(nome)}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-text-muted hover:bg-surface-hover hover:text-text">
                <Pencil className="size-3.5" /> Mudar
              </button>} />
          : <form className="flex items-center gap-2 px-3 py-2.5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
              <Input aria-label="Seu nome ou apelido" value={draft} maxLength={MAX_NAME} autoFocus onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setDraft(undefined); setError(undefined); } }} />
              <button type="button" onClick={() => { setDraft(undefined); setError(undefined); }} className="shrink-0 rounded-md px-3 py-1.5 text-sm text-text-muted hover:bg-surface-hover hover:text-text">Cancelar</button>
              <button type="submit" disabled={!cleanName(draft)} className="shrink-0 rounded-md border border-border-strong px-3 py-1.5 text-sm hover:bg-surface-hover disabled:opacity-50">Salvar</button>
            </form>}
      </Group>
      {error && <p role="alert" className="px-1 text-xs text-danger-text">{error}</p>}
    </Section>
  );
}

/** Troca automática de conta perto do limite da janela de 5 horas (vale para os dois motores). */
function AutoSwitchSection() {
  const [cfg, setCfg] = useState<AutoSwitchConfig>();
  const [limite, setLimite] = useState('');
  useEffect(() => {
    void window.cardume.autoSwitch().then((c) => { setCfg(c); setLimite(String(c.limite)); });
  }, []);
  const save = async (patch: Partial<AutoSwitchConfig>) => {
    const c = await window.cardume.setAutoSwitch(patch);
    setCfg(c);
    setLimite(String(c.limite));
  };
  if (!cfg) return null;
  return (
    <Section title="Troca automática">
      <Group>
        <Row
          label="Trocar de conta perto do limite"
          sub="Passou do limite nas 5 horas: roda noutra conta logada do motor."
          chevron={false}
        >
          <Switch checked={cfg.ativo} onChange={(v) => void save({ ativo: v })} label="Troca automática" />
        </Row>
        <Row label="Limite" sub="Porcentagem da janela de 5 horas (50 a 99)." chevron={false} className={cn(!cfg.ativo && 'opacity-50')}>
          <span className="flex items-center gap-1 text-sm text-text-muted">
            <input
              type="number" min={50} max={99} value={limite} disabled={!cfg.ativo}
              onChange={(e) => setLimite(e.target.value)}
              onBlur={() => void save({ limite: Number(limite) })}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              className="h-7 w-14 rounded-md border border-border bg-canvas px-2 text-right text-text outline-none focus:border-text-dim"
            />
            %
          </span>
        </Row>
      </Group>
    </Section>
  );
}

/** Nome de conta: minúsculas e hífen no lugar de espaço, como o cadastro exige. */
const slug = (s: string) => s.toLowerCase().replace(/\s+/g, '-');

function EngineSection({ motor, version, updating, onUpdate, accounts, status, logins, onCheck, onAdd, onRename, onLogin, onSubmitCode, onCancelLogin, onLogout, onDefault, onRemove }: {
  motor: EngineName;
  version?: CliVersionInfo;
  updating: boolean;
  onUpdate: () => void;
  accounts: AccountInfo[];
  status: StatusMap;
  logins: Record<string, LoginState>;
  onCheck: (a: AccountInfo) => void;
  onAdd: (nome: string, pasta?: string) => Promise<void>;
  onRename: (a: AccountInfo, novo: string) => Promise<void>;
  onLogin: (a: AccountInfo, dispositivo?: boolean) => void;
  onSubmitCode: (a: AccountInfo, code: string) => void;
  onCancelLogin: (a: AccountInfo) => void;
  onLogout: (a: AccountInfo) => void;
  onDefault: (a: AccountInfo) => void;
  onRemove: (a: AccountInfo) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [nome, setNome] = useState('');
  const [pasta, setPasta] = useState('');
  const [usarPasta, setUsarPasta] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [renameError, setRenameError] = useState<{ key: string; msg: string }>();
  // Escolheu "Renomear": o foco fica no campo, e não volta para o botão do menu ao fechar.
  const renameChosen = useRef(false);
  const home = motor === 'claude' ? '~/.claude' : '~/.codex';
  const registered = accounts.some((a) => !a.maquina);

  // "+ Conta" abre o formulário já com um nome livre, que dá para trocar antes de entrar.
  const openForm = () => {
    if (adding) return setAdding(false);
    const taken = new Set(accounts.map((a) => a.nome));
    let n = 1;
    while (taken.has(`conta-${n}`)) n++;
    setNome(`conta-${n}`);
    setPasta('');
    setUsarPasta(false);
    setFormError(undefined);
    setAdding(true);
  };

  const submit = async () => {
    setSaving(true);
    setFormError(undefined);
    try {
      await onAdd(nome.trim(), (usarPasta && pasta.trim()) || undefined);
      setAdding(false);
    } catch (err) {
      setFormError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const finishRename = async (a: AccountInfo, novo?: string) => {
    setEditing(undefined);
    const nomeNovo = novo?.trim();
    if (!nomeNovo || nomeNovo === a.nome) return;
    setRenameError(undefined);
    try {
      await onRename(a, nomeNovo);
    } catch (err) {
      setRenameError({ key: k(a), msg: errMsg(err) });
    }
  };

  return (
    <Section
      title={ENGINE_LABEL[motor]}
      action={
        <div className="flex items-center gap-1">
          {version?.versao && (
            <span className="font-mono text-[11px] text-text-dim" title={version.ultima ? `Última versão: ${version.ultima}` : undefined}>v{version.versao}</span>
          )}
          <button onClick={openForm} title={`Adicionar uma conta do ${ENGINE_LABEL[motor]}`} aria-expanded={adding}
            className={cn('flex h-6 items-center gap-1 rounded-md px-1.5 text-xs text-text-muted hover:bg-surface-hover hover:text-text', adding && 'bg-surface-hover text-text')}>
            <Plus className="size-3.5" /> Conta
          </button>
        </div>
      }
    >
      {version && !version.instalado && <div className="rounded-lg border border-border bg-surface p-3"><InstallEngine motor={motor} /></div>}
      {version?.desatualizado && (
        <div className="flex items-center gap-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm">
          <ArrowUpCircle className="size-4 shrink-0 text-warning" />
          <span className="flex-1">
            Versão {version.versao} instalada; a mais nova é {version.ultima}.
            {motor === 'codex' && <span className="text-text-muted"> Versões antigas não listam os modelos atuais da conta.</span>}
          </span>
          <button onClick={onUpdate} disabled={updating} className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-light px-3 text-xs font-semibold text-light-fg hover:bg-white disabled:opacity-60">
            {updating ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            {updating ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
      )}
      <Group>
        {accounts.map((a) => {
          const st = status[k(a)];
          const lg = logins[k(a)];
          const renaming = editing === k(a);
          return (
            <div key={k(a)} className="border-b border-border last:border-b-0">
              <div className="flex min-h-12 items-center gap-2.5 px-3 py-1.5">
                <EngineIcon motor={motor} className="size-4" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    {renaming ? <RenameInput initial={a.nome} onDone={(novo) => void finishRename(a, novo)} /> : accountName(a)}
                    {a.padrao && registered && !renaming && <Star className="size-3 fill-warning text-warning" />}
                  </div>
                  <div className="selectable truncate font-mono text-[11px] text-text-dim" title={a.pasta}>{a.pasta}</div>
                </div>
                <span className="flex max-w-[220px] shrink-0 items-center gap-1.5 text-xs">
                  {lg ? (
                    <><Loader2 className="size-3.5 animate-spin text-text-muted" /><span className="text-text-muted">entrando…</span></>
                  ) : st === 'checking' || st === undefined ? (
                    <><Loader2 className="size-3.5 animate-spin text-text-muted" /><span className="text-text-muted">verificando</span></>
                  ) : st.loggedIn ? (
                    <><CheckCircle2 className="size-3.5 shrink-0 text-success" /><span className="truncate text-success" title={st.detail}>{st.detail}</span></>
                  ) : version && !version.instalado ? (
                    <span className="text-text-dim">instale primeiro</span>
                  ) : (
                    <LoginButtons motor={motor} onLogin={(d) => onLogin(a, d)} />
                  )}
                </span>
                {!renaming && (
                <MenuRoot>
                  <MenuTrigger asChild>
                    <button title={`Opções de ${accountName(a)}`} className="flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-surface-hover hover:text-text"><MoreHorizontal className="size-4" /></button>
                  </MenuTrigger>
                  <MenuContent align="end" onCloseAutoFocus={(e) => { if (renameChosen.current) { renameChosen.current = false; e.preventDefault(); } }}>
                    {!a.padrao && !a.maquina && <MenuItem icon={<Star />} onSelect={() => onDefault(a)}>Usar como padrão</MenuItem>}
                    {!a.maquina && !lg && <MenuItem icon={<Pencil />} onSelect={() => { renameChosen.current = true; setRenameError(undefined); setEditing(k(a)); }}>Renomear</MenuItem>}
                    <MenuItem icon={<Globe />} onSelect={() => onLogin(a)}>Entrar pelo navegador</MenuItem>
                    {motor === 'codex' && <MenuItem icon={<KeyRound />} onSelect={() => onLogin(a, true)}>Entrar com código do dispositivo</MenuItem>}
                    <MenuItem icon={<RefreshCw />} onSelect={() => onCheck(a)}>Verificar status</MenuItem>
                    {st !== 'checking' && st?.loggedIn && <MenuItem icon={<LogOut />} onSelect={() => onLogout(a)}>Sair</MenuItem>}
                    {!a.maquina && (
                      <>
                        <MenuSeparator />
                        <MenuItem icon={<Trash2 />} danger onSelect={() => onRemove(a)}>Tirar do Cardume</MenuItem>
                      </>
                    )}
                  </MenuContent>
                </MenuRoot>
                )}
              </div>
              {renameError?.key === k(a) && <p role="alert" className="selectable px-3 pb-2 text-xs text-danger-text">{renameError.msg}</p>}
              {lg && <div className="mx-3 mb-3"><LoginPanel motor={motor} state={lg} onSubmit={(c) => onSubmitCode(a, c)} onCancel={() => onCancelLogin(a)} /></div>}
            </div>
          );
        })}
        {adding && (
          <form
            className={cn('flex flex-col gap-2.5 p-3', accounts.length > 0 && 'border-t border-border')}
            onSubmit={(e) => { e.preventDefault(); void submit(); }}
          >
            <label className="flex flex-col gap-1">
              <span className="text-xs text-text-muted">Nome da conta</span>
              <Input autoFocus onFocus={(e) => e.currentTarget.select()} value={nome} onChange={(e) => setNome(slug(e.target.value))}
                placeholder="ex.: pessoal, trabalho" className="h-8 text-sm" />
            </label>
            {usarPasta ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">Pasta de login que já existe (vazio = pasta nova)</span>
                <Input autoFocus value={pasta} onChange={(e) => setPasta(e.target.value)} placeholder={`${home} = login atual do ${ENGINE_LABEL[motor]}`} className="h-8 font-mono text-xs" />
              </label>
            ) : (
              <button type="button" onClick={() => setUsarPasta(true)} className="self-start px-0.5 text-xs text-text-dim hover:text-text">
                Usar uma pasta de login que já existe
              </button>
            )}
            {formError && <p role="alert" className="selectable text-xs text-danger-text">{formError}</p>}
            <div className="flex items-center justify-end gap-1.5">
              <span className="mr-auto text-[11px] text-text-dim">Minúsculas, números e hífen.</span>
              <button type="button" onClick={() => setAdding(false)} className="h-7 rounded-full px-3 text-xs text-text-muted hover:bg-surface-hover hover:text-text">Cancelar</button>
              <button type="submit" disabled={!nome.trim() || saving} className="flex h-7 items-center gap-1.5 rounded-full bg-light px-3 text-xs font-semibold text-light-fg hover:bg-white disabled:opacity-35">
                {saving && <Loader2 className="size-3.5 animate-spin" />}
                {usarPasta && pasta.trim() ? 'Adicionar' : 'Adicionar e entrar'}
              </button>
            </div>
          </form>
        )}
      </Group>
      {accounts.filter((a) => !a.maquina).length > 1 && <p className="px-1 text-xs text-text-dim">A estrela marca a conta padrão. Trocar de conta começa uma sessão nova nas conversas.</p>}
    </Section>
  );
}

/** Campo de renomear no lugar do nome: Enter ou sair do campo salva, Esc cancela (sem fechar a janela). */
function RenameInput({ initial, onDone }: { initial: string; onDone: (novo?: string) => void }) {
  const [value, setValue] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  const finish = (novo?: string) => {
    if (done.current) return;
    done.current = true;
    onDone(novo);
  };
  return (
    <input
      ref={input}
      data-local-escape
      aria-label="Novo nome da conta"
      value={value}
      onChange={(e) => setValue(slug(e.target.value))}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(value); }
        if (e.key === 'Escape') { e.preventDefault(); finish(undefined); }
      }}
      className="h-6 w-48 min-w-0 rounded-sm bg-canvas px-1.5 text-sm font-medium outline-none ring-1 ring-border-strong"
    />
  );
}
