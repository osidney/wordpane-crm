"use client";

import { Fragment, useState, type CSSProperties } from "react";
import {
  ArrowLeft, ArrowRight, BadgePlus, BriefcaseBusiness, Building2, CalendarDays,
  ChartNoAxesCombined, Check, ChevronDown, ChevronRight, ChevronUp, CircleCheck,
  CircleMinus, Columns3, ContactRound, Copy, Crown, FileText, FlaskConical, Headset,
  Inbox, LayoutGrid, ListChecks, LockKeyhole, Mail, Mails, Megaphone, MessagesSquare,
  Pencil, Radar, Settings, Shield, ShieldCheck, Sparkles, UserPlus, UserRound, Users,
  Wallet, type LucideIcon,
} from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { businessIcons } from "@/components/ui/business-icons";
import { formFieldClass } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import {
  modules, permissionKeys, permissions,
  type AccessLevel, type CrmModule, type CrmPolicy, type SensitivePermission,
} from "@/lib/auth/crm-access";
import {
  actionBlockReason, effectiveProfilePolicy, profileBlockReason, sanitizeProfilePolicy,
  type AccessProfile, type ProfileDirectory,
} from "@/lib/auth/access-profiles";
import { cn } from "@/lib/utils";
import styles from "./access-profiles.module.css";

const profileIcons: Record<string, [LucideIcon, string]> = {
  admin: [ShieldCheck, "var(--wp-violet)"], manager: [ChartNoAxesCombined, "var(--info-text)"],
  support: [Headset, "var(--accent-text)"], service: [MessagesSquare, "var(--wp-teal)"],
  sales: [BriefcaseBusiness, "var(--warning-text)"], finance: [Wallet, "var(--danger-text)"],
};
const moduleIcons = {
  ...businessIcons,
  inbox: Inbox, contacts: ContactRound, tasks: ListChecks, calendar: CalendarDays,
  mailbox: Mail, pipeline: Columns3, prospecting: Radar, proposals: FileText,
  finance: Wallet, results: ChartNoAxesCombined, campaigns: Megaphone,
  emailMarketing: Mails, agent: Sparkles, lab: FlaskConical, settings: Settings,
} satisfies Record<Exclude<CrmModule, "marketing">, LucideIcon>;
const sections = [
  { name: "Rotina e atendimento", keys: ["inbox", "contacts", "tasks", "calendar", "mailbox", "pipeline"] },
  { name: "Comercial e gestão", keys: ["prospecting", "proposals", "finance", "results"] },
  { name: "Marketing e IA", keys: ["campaigns", "emailMarketing", "agent", "lab"] },
  { name: "Módulos de negócio", keys: ["projects", "agency", "food", "legal", "gym", "clinic", "aesthetics", "barber", "petshop", "agro"] },
  { name: "Administração", keys: ["settings"] },
] satisfies { name: string; keys: (keyof typeof moduleIcons)[] }[];
const keys = sections.flatMap(section => section.keys);
const levels: AccessLevel[] = ["none", "read", "operate"];
const levelLabel = { none: "Sem acesso", read: "Consultar", operate: "Operar" };
const scopeLabel = { mine: "Próprias", team: "Da equipe", all: "Toda a empresa" };
const active = (policy: CrmPolicy, key: CrmModule) => (policy.modules[key] ?? "none") !== "none";
const quantity = (n: number, one: string, many: string) => n + " " + (n === 1 ? one : many);

export function ProfileIcon({ profile }: { profile: AccessProfile }) {
  const [Icon, tone] = profileIcons[profile.id] ?? [Shield, "var(--wp-violet)"];
  return <span className={styles.icon} style={{ "--tone": tone } as CSSProperties}><Icon size={18} aria-hidden /></span>;
}

function Scope({ policy }: { policy: CrmPolicy }) {
  const Icon = policy.scope === "all" ? Building2 : policy.scope === "team" ? Users : UserRound;
  const Queue = policy.triage ? CircleCheck : CircleMinus;
  if (!active(policy, "inbox")) return <div className="flex items-center gap-2 text-xs text-text-2">
    <LockKeyhole size={15} aria-hidden />Sem acesso à Caixa de entrada
  </div>;
  return <div className={styles.scope}>
    <div><small>Conversas visíveis</small><div className={styles.name}><Icon size={16} aria-hidden />{scopeLabel[policy.scope]}</div></div>
    <div><small>Fila sem responsável</small><div className={styles.name}><Queue size={16} aria-hidden />{policy.triage ? "Incluída" : "Fora do perfil"}</div></div>
  </div>;
}

function Restrictions({ profile, effective, connectionLimited }: {
  profile: AccessProfile; effective: CrmPolicy; connectionLimited: boolean;
}) {
  const denied = keys.filter(key => active(profile.policy, key) && !active(effective, key));
  if (!denied.length) return null;
  return <div className={styles.warning}>
    <LockKeyhole size={15} aria-hidden />
    <div><strong>{connectionLimited ? "Acesso limitado pelas conexões" : "Restrições de acesso"}</strong>
      <p>Sem acesso a {denied.map(key => modules[key]).join(", ")}.</p>
    </div>
  </div>;
}

export function ProfileSummary({ profile, connectionLimited, confidential }: {
  profile: AccessProfile; connectionLimited: boolean; confidential: boolean;
}) {
  const policy = effectiveProfilePolicy(profile, connectionLimited, confidential);
  return <div className={styles.summary}>
    <Scope policy={policy} />
    {(["operate", "read"] as const).map(level => {
      const items = keys.filter(key => policy.modules[key] === level);
      return items.length > 0 && <div className="space-y-1.5" key={level}>
        <strong>{level === "operate" ? "Pode operar" : "Só pode consultar"}</strong>
        <div className="flex flex-wrap gap-1.5">
          {items.map(key => <span className={styles.pill} data-level={level} key={key}>{modules[key]}</span>)}
        </div>
      </div>;
    })}
    {!keys.some(key => active(policy, key)) && <p className={styles.warning}>Nenhum módulo liberado.</p>}
    <Restrictions profile={profile} effective={policy} connectionLimited={connectionLimited} />
    <div className="space-y-1.5">
      <h3 className={styles.name}><ShieldCheck size={16} aria-hidden />Ações sensíveis</h3>
      {policy.actions.length ? policy.actions.map(key =>
        <div key={key} className="flex items-center gap-1.5"><Check size={15} aria-hidden className="text-brand-text" />{permissions[key]}</div>
      ) : <small>Nenhuma ação sensível liberada.</small>}
    </div>
    {profile.id === "admin" && <p className={styles.warning}><Crown size={16} aria-hidden />Somente o proprietário pode conceder este perfil. O titular da conta permanece o mesmo.</p>}
  </div>;
}

export function ProfileDiff({ before, after }: { before: CrmPolicy; after: CrmPolicy }) {
  const changes: [string, string, string][] = [];
  for (const key of keys) {
    const old = before.modules[key] ?? "none", next = after.modules[key] ?? "none";
    if (old !== next) changes.push([modules[key], levelLabel[old], levelLabel[next]]);
  }
  for (const action of permissionKeys) {
    const old = before.actions.includes(action), next = after.actions.includes(action);
    if (old !== next) changes.push([permissions[action], old ? "Liberada" : "Bloqueada", next ? "Liberada" : "Bloqueada"]);
  }
  if (before.scope !== after.scope) changes.push(["Conversas", scopeLabel[before.scope], scopeLabel[after.scope]]);
  if (before.triage !== after.triage) changes.push(["Fila sem responsável", before.triage ? "Incluída" : "Excluída", after.triage ? "Incluída" : "Excluída"]);
  if (!changes.length) return <p className="text-xs text-text-2">Sem alteração nas permissões.</p>;
  return <div>
    {changes.map(([name, old, next]) => <div key={name} className={styles.line}>
      <strong>{name}</strong>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-text-2"><span className="sr-only">Antes </span>{old}</span>
        <ArrowRight size={15} aria-hidden />
        <span className={styles.pill}><span className="sr-only">Depois </span>{next}</span>
      </div>
    </div>)}
  </div>;
}

type LibraryProps = {
  data: ProfileDirectory;
  selected: string;
  onSelect: (id: string) => void;
  onUse: (id: string) => void;
  onMembers: (id: string) => void;
  onEdit: (profile: AccessProfile | null, duplicate: boolean) => void;
};

function ProfileDetail({ data, profile, onEdit, onUse, onMembers }: Pick<LibraryProps, "data" | "onEdit" | "onUse" | "onMembers"> & { profile: AccessProfile }) {
  const [showAll, toggleAll] = useState(false);
  const [expanded, expand] = useState(false);
  const [Icon] = profileIcons[profile.id] ?? [Shield];
  const members = data.members.filter(m => m.profileId === profile.id && !m.invitationPending);
  const invites = data.pending.filter(i => i.profileId === profile.id).length
    + data.members.filter(m => m.profileId === profile.id && m.invitationPending).length;
  const policy = effectiveProfilePolicy(profile, false, data.confidential);
  const visible = keys.filter(key => active(policy, key));
  const grants = policy.actions;
  const count = quantity(members.length, "usuário", "usuários");
  return <Card role="region" aria-label="Resumo do perfil">
    <div className={cn(styles.banner, "crm-brand-band")}>
      <div className={styles.between}>
        <div className="flex min-w-0 items-center gap-3">
          <span className={styles.heroIcon}><Icon size={24} aria-hidden /></span>
          <div className="min-w-0">
            <div className={styles.cap}>{profile.builtin ? "Modelo do CRM" : "Perfil da empresa"}</div>
            <h2>{profile.name}</h2>
          </div>
        </div>
        {profile.id === "admin"
          ? <span className="flex items-center gap-2 text-xs"><LockKeyhole size={14} aria-hidden />Só o proprietário pode atribuir</span>
          : <Button type="button" size="sm" variant="outline" className={styles.inverse} onClick={() => onEdit(profile, profile.builtin)}>
              {profile.builtin ? <><Copy size={15} aria-hidden />Duplicar perfil</> : <><Pencil size={15} aria-hidden />Editar perfil</>}
            </Button>}
      </div>
      <p>{profile.description || "Permissões definidas pela empresa."}</p>
    </div>
    <div className={styles.section}><Scope policy={policy} /></div>
    <div className={styles.section}>
      <div className={styles.between}>
        <h3 className={styles.name}><LayoutGrid size={16} aria-hidden />Módulos liberados <span className="wp-count">{visible.length}</span></h3>
        {visible.length !== keys.length && <Button type="button" variant="ghost" size="sm" className="text-brand-text" aria-expanded={showAll} onClick={() => toggleAll(!showAll)}>
          {showAll ? <>Ver liberados<ChevronUp size={15} aria-hidden /></> : <>Ver todos<ChevronDown size={15} aria-hidden /></>}
        </Button>}
      </div>
      <div className={styles.accessGrid}>
        {(showAll ? keys : visible).map(key => {
          const ModuleIcon = moduleIcons[key], level = policy.modules[key] ?? "none";
          return <div key={key} className={styles.access}>
            <ModuleIcon size={15} aria-hidden /><span className="min-w-0 flex-1">{modules[key]}</span>
            <span className={styles.pill} data-level={level}>{levelLabel[level]}</span>
          </div>;
        })}
      </div>
      {!showAll && visible.length < keys.length && <small className="mt-1">Os demais módulos ficam sem acesso.</small>}
      <Restrictions profile={profile} effective={policy} connectionLimited={false} />
    </div>
    <div className={styles.section}>
      <button type="button" className={styles.fold} aria-expanded={expanded} onClick={() => expand(!expanded)}>
        <span className={styles.name}><ShieldCheck size={16} aria-hidden />Ações sensíveis</span>
        <span className="flex items-center gap-2 text-text-2">
          {grants.length ? quantity(grants.length, "liberada", "liberadas") : "Nenhuma liberada"}
          {expanded ? <ChevronUp size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}
        </span>
      </button>
      {expanded && permissionKeys.filter(key => key !== "platformSupport" || data.support || grants.includes(key)).map(key =>
        <div key={key} className={styles.line}>
          {permissions[key]}
          {grants.includes(key)
            ? <span className={styles.pill} data-level="operate"><Check size={14} aria-hidden />Liberada</span>
            : <span className={styles.pill}><LockKeyhole size={13} aria-hidden />Bloqueada</span>}
        </div>)}
    </div>
    <div className={cn(styles.section, styles.between)}>
      <div>
        {members.length ? <button type="button" className="flex items-center gap-2 text-left hover:text-brand-text" onClick={() => onMembers(profile.id)} aria-label={"Ver " + count + " deste perfil"}>
          <span className={styles.faces}>{members.slice(0, 4).map(m => <ContactAvatar key={m.id} name={m.name} seed={m.id} size="sm" />)}</span>
          <span><strong>{count}</strong><small>{members.slice(0, 2).map(m => m.name.split(" ")[0]).join(" e ")}{members.length > 2 && " + " + (members.length - 2)}</small></span>
          <ChevronRight size={15} aria-hidden />
        </button> : <small>Nenhum usuário vinculado</small>}
        {invites > 0 && <small>{quantity(invites, "convite pendente", "convites pendentes")}</small>}
      </div>
      <div className="flex flex-wrap gap-2">
        {!profile.builtin && <Button variant="outline" type="button" onClick={() => onEdit(profile, true)}><Copy size={15} aria-hidden />Duplicar</Button>}
        <Button type="button" onClick={() => onUse(profile.id)}><UserPlus size={16} aria-hidden />Usar no convite</Button>
      </div>
    </div>
  </Card>;
}

export function AccessProfiles({ data, selected, onSelect, onEdit, onMembers, onUse }: LibraryProps) {
  const profile = data.profiles.find(p => p.id === selected) ?? data.profiles.find(p => p.id === "support") ?? data.profiles[0];
  if (!profile) return <p role="alert">Nenhum perfil disponível.</p>;
  const counts = new Map<string, number>();
  for (const m of data.members) if (m.profileId && !m.invitationPending) counts.set(m.profileId, (counts.get(m.profileId) ?? 0) + 1);
  const groups = [
    { title: "Modelos do CRM", profiles: data.profiles.filter(p => p.builtin) },
    { title: "Da empresa", profiles: data.profiles.filter(p => !p.builtin) },
  ];
  return <div className={styles.root}>
    <div className={styles.library}>
      <Card className={styles.directory} role="group" aria-label="Perfis disponíveis">
        {groups.map(group => <Fragment key={group.title}>
          <h3 className={styles.cap}>{group.title}</h3>
          {group.profiles.map(p => <button className={styles.profile} type="button" key={p.id}
            aria-pressed={profile.id === p.id} onClick={() => onSelect(p.id)}>
            <ProfileIcon profile={p} />
            <span className="min-w-0 flex-1">{p.name}<small>{quantity(counts.get(p.id) ?? 0, "usuário", "usuários")}</small></span>
            {profile.id === p.id ? <Check size={16} aria-hidden /> : <ChevronRight size={15} aria-hidden />}
          </button>)}
          {!group.profiles.length && <small className="px-2 pb-2">Duplique um modelo ou use “Novo perfil” para criar o primeiro perfil da empresa.</small>}
        </Fragment>)}
      </Card>
      <label className={cn(styles.field, styles.switcher)}>Perfil de acesso
        <select className={formFieldClass} value={profile.id} onChange={e => onSelect(e.target.value)}>
          {groups.map(group => group.profiles.length > 0 && <optgroup label={group.title} key={group.title}>
            {group.profiles.map(p => <option key={p.id} value={p.id}>{p.name} · {quantity(counts.get(p.id) ?? 0, "usuário", "usuários")}</option>)}
          </optgroup>)}
        </select>
      </label>
      <ProfileDetail data={data} profile={profile} key={profile.id} onEdit={onEdit} onMembers={onMembers} onUse={onUse} />
    </div>
  </div>;
}

function Matrix({ policy, support, change }: { policy: CrmPolicy; support: boolean; change: (p: CrmPolicy) => void }) {
  const [group, openGroup] = useState(0);
  const [sensitive, showSensitive] = useState(false);
  function setAction(key: SensitivePermission, enabled: boolean) {
    change({ ...policy, actions: enabled ? [...policy.actions, key] : policy.actions.filter(a => a !== key) });
  }
  return <Card>
    <div className={styles.section}>
      <h2 className="mb-3 text-base font-bold tracking-tight">Permissões de acesso</h2>
      <div className={styles.band}>
        <button type="button" aria-pressed={!sensitive} onClick={() => showSensitive(false)}><LayoutGrid size={16} aria-hidden />Por módulo</button>
        <button type="button" aria-pressed={sensitive} onClick={() => showSensitive(true)}><ShieldCheck size={16} aria-hidden />Ações sensíveis</button>
      </div>
      {sensitive ? permissionKeys.filter(k => k !== "platformSupport" || support).map(action => {
        const reason = actionBlockReason(policy, action);
        return <label className={cn(styles.check, styles.line)} key={action}>
          <input type="checkbox" checked={!reason && policy.actions.includes(action)} disabled={!!reason}
            onChange={e => setAction(action, e.target.checked)} />
          <span>{permissions[action]}{reason && <small>{reason}</small>}</span>
        </label>;
      }) : sections.map(({ name, keys: entries }, index) => {
        const open = group === index;
        const granted = entries.filter(k => active(policy, k) && !profileBlockReason(policy, k)).length;
        return <div className={styles.group} key={name}>
          <button type="button" className={styles.fold} aria-expanded={open} onClick={() => openGroup(open ? -1 : index)}>
            <strong>{name}</strong>
            <span className="flex items-center gap-2">
              <span className="wp-count">{granted} de {entries.length}</span>
              {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
            </span>
          </button>
          {open && entries.map(key => {
            const Icon = moduleIcons[key], name = modules[key];
            const blocked = profileBlockReason(policy, key);
            return <div className={styles.matrix} key={key}>
              <div className={styles.name}><Icon size={16} aria-hidden />{name}</div>
              {blocked ? <small>{blocked}</small> : <div className={styles.levels} role="group" aria-label={"Permissões de " + name}>
                {levels.map(level => <button type="button" key={level} aria-label={name + " · " + levelLabel[level]}
                  aria-pressed={(policy.modules[key] ?? "none") === level} data-level={level}
                  onClick={() => change({ ...policy, modules: { ...policy.modules, [key]: level } })}>
                  {levelLabel[level]}
                </button>)}
              </div>}
            </div>;
          })}
        </div>;
      })}
    </div>
  </Card>;
}

function copyName(base: AccessProfile, profiles: AccessProfile[]) {
  const prefix = base.id === "support" ? "Suporte N2" : base.name.slice(0, 21).trim() + " · Cópia";
  let name = prefix, suffix = 2;
  while (profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) name = prefix + " " + suffix++;
  return name;
}

type EditorProps = {
  data: ProfileDirectory;
  base: AccessProfile | null;
  duplicate: boolean;
  onCancel: () => void;
  onSaved: (profile: AccessProfile) => void;
  inline?: boolean;
};

export function ProfileEditor({ data, base, duplicate, onCancel, onSaved, inline }: EditorProps) {
  const [original] = useState(!inline && base && !base.builtin && !duplicate ? base : null);
  const models = data.profiles.filter(p => p.id !== "admin");
  const start = base?.id === "admin" ? undefined : base ?? models.find(p => p.id === "support");
  const [baseId, setBaseId] = useState(start?.id ?? "");
  const [name, setName] = useState(() => original?.name ?? (duplicate && start ? copyName(start, data.profiles) : ""));
  const [description, setDescription] = useState(start?.description ?? "");
  const [policy, setPolicy] = useState<CrmPolicy>(start?.policy ?? { scope: "mine", triage: false, modules: {}, actions: [] });
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // O conjunto revisado é o mesmo enviado ao servidor para detectar vínculos concorrentes.
  const [impact] = useState(() => ({
    members: original ? data.members.filter(m => m.profileId === original.id) : [],
    links: original ? data.pending.filter(i => i.profileId === original.id) : [],
  }));
  const people = impact.members.filter(m => !m.invitationPending);
  const invitations = [...impact.members.filter(m => m.invitationPending), ...impact.links];
  const impacted = people.length + invitations.length;
  const clean = sanitizeProfilePolicy(policy);
  if (!data.support) clean.actions = clean.actions.filter(k => k !== "platformSupport");
  const draft: AccessProfile = {
    id: original?.id ?? baseId, name: name.trim(), description: description.trim(), policy: clean,
    version: original?.version ?? 1, builtin: false,
  };

  function chooseBase(id: string) {
    const source = models.find(p => p.id === id);
    setBaseId(id);
    setDescription(source?.description ?? "");
    setPolicy(source?.policy ?? { scope: "mine", triage: false, modules: {}, actions: [] });
    setError("");
  }

  async function save() {
    if (saving) return;
    setError("");
    if (!draft.name) return setError("Informe o nome do perfil.");
    if (data.profiles.some(p => p.id !== original?.id && p.name.toLowerCase() === draft.name.toLowerCase()))
      return setError("Já existe um perfil com esse nome.");
    if (!keys.some(k => active(clean, k))) return setError("Libere pelo menos um módulo para usar este perfil.");
    if (original && !review) return setReview(true);
    setSaving(true);
    try {
      const response = await fetch("/api/settings/access-profiles", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name, description: draft.description, policy: clean,
          ...(original ? {
            op: "edit", id: original.id, version: original.version,
            memberIds: impact.members.map(m => m.id), inviteIds: impact.links.map(i => i.id),
          } : { op: "create" }),
        }),
      });
      const result: { profile?: AccessProfile; error?: { message?: string } } = await response.json();
      if (!response.ok || !result.profile) {
        setError(result.error?.message ?? "Não foi possível salvar o perfil.");
        return;
      }
      onSaved(result.profile);
    } catch {
      setError("Não foi possível confirmar o salvamento. Confira sua conexão e atualize a página.");
    } finally { setSaving(false); }
  }

  const changes = original && (original.name !== draft.name || original.description !== draft.description);
  const alert = error && <p role="alert" className="text-sm text-danger-text">{error}</p>;
  return <div className={styles.root}>
    <PageHeader icon={ShieldCheck} title={original ? "Editar perfil" : "Novo perfil"}
      description={original ? "Revise quem será afetado antes de salvar." : "Use um perfil como base ou comece do zero."}
      actions={<Button type="button" variant="outline" onClick={onCancel} disabled={saving}><ArrowLeft size={16} aria-hidden />Voltar</Button>} />
    <div className={cn(styles.editor, "mt-4")} aria-busy={saving}>
      <fieldset disabled={saving} className={styles.stack}>
        <Card>
          <div className={cn(styles.section, styles.stack)}>
            <h2 className={cn(styles.name, "text-base")}><BadgePlus size={18} aria-hidden />Identificação</h2>
            <div className={styles.fields}>
              <label className={styles.field}>Nome do perfil
                <Input value={name} onChange={e => setName(e.target.value)} maxLength={32} placeholder="Ex. Suporte N2" required />
              </label>
              {!original && <label className={styles.field}>Usar como base
                <select className={formFieldClass} value={baseId} onChange={e => chooseBase(e.target.value)}>
                  <option value="">Começar do zero</option>
                  {models.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>}
            </div>
            <label className={styles.field}>Descrição
              <Input maxLength={140} value={description} onChange={e => setDescription(e.target.value)} placeholder="Qual é a função deste perfil?" />
            </label>
          </div>
          <div className={cn(styles.section, styles.stack)}>
            <h3 className={styles.name}><MessagesSquare size={16} aria-hidden />Visibilidade das conversas</h3>
            <div role="group" aria-label="Visibilidade das conversas" className={styles.band}>
              {(["mine", "team", "all"] as const).map(scope => <button type="button" key={scope} aria-pressed={policy.scope === scope}
                onClick={() => setPolicy({ ...policy, scope })}>{scopeLabel[scope]}</button>)}
            </div>
            <label className={styles.check}>
              <input type="checkbox" checked={policy.triage} onChange={e => setPolicy({ ...policy, triage: e.target.checked })} />
              Incluir a fila de conversas sem responsável
            </label>
          </div>
        </Card>
        <Matrix policy={policy} support={data.support} change={setPolicy} />
      </fieldset>
      <Card>
        <div className="flex items-center gap-3 rounded-t-2xl bg-brand-tint p-4 text-brand-text">
          <ProfileIcon profile={draft} />
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight">{draft.name || "Novo perfil"}</h2>
            <small>Prévia das permissões</small>
          </div>
        </div>
        <div className={styles.section} aria-live="polite">
          <ProfileSummary profile={draft} connectionLimited={false} confidential={data.confidential} />
        </div>
        <div className={cn(styles.section, styles.stack)}>
          {impacted > 0 && <div className={styles.warning}><Users size={16} aria-hidden />Esta alteração afeta {quantity(impacted, "pessoa", "pessoas")}{invitations.length > 0 && ", incluindo convites pendentes"}.</div>}
          {!review && alert}
          <Button type="button" className="h-auto min-h-10 whitespace-normal" onClick={() => void save()} disabled={saving}>
            {original ? <><ArrowRight size={16} aria-hidden />Revisar alterações</> : <><Check size={16} aria-hidden />{saving ? "Salvando…" : inline ? "Salvar e usar perfil" : "Salvar perfil"}</>}
          </Button>
          <Button type="button" onClick={onCancel} disabled={saving} variant="ghost" className="text-brand-text">Cancelar</Button>
        </div>
      </Card>
    </div>
    {review && original && <CrmDialog title="Revisar permissões" icon={ShieldCheck}
      description={draft.name} busy={saving} onClose={() => setReview(false)}
      footer={<>
        <Button type="button" variant="outline" onClick={() => setReview(false)} disabled={saving}>Voltar à edição</Button>
        <Button type="button" onClick={() => void save()} disabled={saving}><Check size={16} aria-hidden />{saving ? "Salvando…" : "Confirmar alterações"}</Button>
      </>}>
      <div className={styles.stack}>
        {alert}
        <h3 className={styles.name}><Users size={16} aria-hidden />Quem recebe a alteração</h3>
        {impacted ? <>
          <div className="flex flex-wrap gap-1.5 [overflow-wrap:anywhere]">
            {people.map(m => <span className={styles.pill} key={m.id}>{m.name}</span>)}
            {invitations.map(i => <span className={styles.pill} data-level="read" key={i.id}>{i.name} · Convite pendente</span>)}
          </div>
          <div className={styles.warning}>Os acessos serão atualizados para todos os usuários e convites vinculados. As restrições por conexão serão mantidas.</div>
        </> : <p className="text-sm text-text-2">Este perfil ainda não tem usuários ou convites vinculados.</p>}
        <div>
          <h3 className={cn(styles.name, "mb-2")}>Alterações no perfil</h3>
          {changes && <p className="mb-2 text-sm [overflow-wrap:anywhere]">
            {original.name !== draft.name ? "Novo nome · " + original.name + " → " + draft.name : "Nome mantido"}
            {original.description !== draft.description && " · Descrição atualizada"}
          </p>}
          <ProfileDiff before={original.policy} after={clean} />
        </div>
      </div>
    </CrmDialog>}
  </div>;
}
