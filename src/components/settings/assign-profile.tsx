"use client";

import Link from "next/link";
import { type FormEvent, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Building2, Check, CircleCheck, CircleAlert, Copy, Eye, EyeOff, GitCompareArrows,
  Info, KeyRound, Link2, MailCheck, MailPlus, Network, Plus, ShieldCheck, UserPlus, UserRound, UsersRound,
} from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { hasPermission, moduleKeys, moduleLevel, permissionKeys } from "@/lib/auth/crm-access";
import {
  effectiveProfilePolicy, type AccessProfile, type ProfileAssignment, type ProfileDirectory, type ProfileMember,
} from "@/lib/auth/access-profiles";
import { ProfileDiff, ProfileEditor, ProfileIcon, ProfileSummary } from "./access-profiles";
import { issueLink, type IssuedLink } from "./team-invitation-links";
import s from "./assign-profile.module.css";

type Result = { issued?: IssuedLink; invites: boolean; error?: string; notice?: string };
type Props = {
  data: ProfileDirectory;
  smtpEnabled: boolean;
  member?: ProfileMember;
  initialProfileId?: string;
  onCancel: () => void;
  onProfileCreated: (profile: AccessProfile) => void;
  onSuccess: (result: Result) => void;
};

const methods = [
  ["link", "Por link", Link2, "Uso único por 48 horas. A pessoa poderá editar o nome e o e-mail e definir a senha. Compartilhe o link somente com ela."],
  ["invite", "Por e-mail", MailPlus, "O convite expira em 1 hora. A pessoa define a senha pelo link enviado ao e-mail cadastrado."],
  ["manual", "Senha temporária", KeyRound, "Compartilhe a senha diretamente com a pessoa e peça que ela a altere em Meu perfil."],
] as const;
type Method = (typeof methods)[number][0];

const toggle = (ids: string[], key: string) =>
  ids.includes(key) ? ids.filter(id => id !== key) : [...ids, key];
const same = (a: string[], b: string[]) => a.length === b.length && a.every(id => b.includes(id));

function currentProfile(data: ProfileDirectory, member: ProfileMember): AccessProfile {
  const linked = data.profiles.find(p => p.id === member.profileId);
  if (linked) return linked;
  const restricted = member.policy !== null;
  return {
    id: member.role === "admin" ? "admin" : "individual",
    name: restricted ? "Permissões individuais" : member.role === "admin" ? "Administrador" : "Membro padrão",
    description: "",
    version: 0,
    builtin: false,
    policy: member.policy ?? {
      scope: "all", triage: true,
      modules: Object.fromEntries(moduleKeys.map(k => [k, moduleLevel(member, k)])),
      actions: permissionKeys.filter(k => hasPermission(member, k)),
    },
  };
}

function generatePassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(16)), n => alphabet[n % alphabet.length]).join("");
}

function CreatedAccount({ email, password, result, onSuccess }: {
  email: string; password: string; result: Result; onSuccess: Props["onSuccess"];
}) {
  const [copied, setCopied] = useState<"yes" | "manual">();
  const [reveal, setReveal] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied("yes");
    } catch {
      setReveal(true);
      setCopied("manual");
      requestAnimationFrame(() => input.current?.select());
    }
  }
  return (
    <section className={s.review}>
      <div className={s.header}><CircleCheck size={20} aria-hidden /><h2>Conta criada</h2></div>
      <div className={s.section}>
        <strong>{email}</strong>
        <p className={s.muted}>Salve a senha agora. Depois de concluir, ela não será exibida novamente.</p>
        <Label htmlFor="created-password">Senha temporária</Label>
        <div className="flex min-w-0 gap-2">
          <Input ref={input} id="created-password" readOnly autoComplete="off" type={reveal ? "text" : "password"} value={password} className="min-w-0" />
          <Button variant="outline" aria-label={reveal ? "Ocultar senha" : "Mostrar senha"} onClick={() => setReveal(!reveal)}>
            {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
          </Button>
        </div>
        {copied && <p className={s.muted} role="status">{copied === "yes" ? "Senha copiada." : "Use a opção Copiar do dispositivo."}</p>}
        {result.error && <p className={s.warning} role="alert">{result.error}</p>}
        {result.notice && <p className={s.muted}>{result.notice}</p>}
      </div>
      <div className={s.section}>
        <div className={s.footer}>
          <Button variant="outline" onClick={() => void copy()}><Copy size={16} /> Copiar senha</Button>
          <Button onClick={() => onSuccess(result)}>Concluir</Button>
        </div>
      </div>
    </section>
  );
}

function accessLabel(data: ProfileDirectory, connections: string[]) {
  const allowed = data.connections.filter(c => !c.restricted || connections.includes(c.key));
  if (allowed.length === data.connections.length && allowed.length > 0) return "Todas as conexões";
  return allowed.map(c => c.name + " · " + c.channel).join(", ") || "Nenhuma conexão";
}

type Option = { id: string; name: string };
function selectionLabel(options: Option[], ids: string[]) {
  return options.filter(g => ids.includes(g.id)).map(g => g.name).join(", ") || "Nenhum";
}

function Choices({ items, ids, onChange, limit }: {
  items: Option[]; ids: string[]; onChange: (selected: string[]) => void; limit: number;
}) {
  return <div className={s.checks}>
    {items.map(item => <label key={item.id} className={s.checkbox}>
      <input
        type="checkbox" checked={ids.includes(item.id)}
        disabled={!ids.includes(item.id) && ids.length >= limit}
        onChange={() => onChange(toggle(ids, item.id))}
      />
      {item.name}
    </label>)}
    {ids.length >= limit && <p className={s.muted}>Limite de {limit} seleções por pessoa.</p>}
  </div>;
}

function Detail({ label, before, value }: { label: string; before?: string; value: string }) {
  return <div className={s.detail}><dt>{label}</dt><dd>
    {before && before !== value && <del><span className="sr-only">Antes, </span>{before}</del>}{value}
  </dd></div>;
}

export function AssignProfile({
  data, smtpEnabled, member, initialProfileId, onCancel, onProfileCreated, onSuccess,
}: Props) {
  // Keep the reviewed versions stable even if the directory refreshes on window focus.
  const [directory, setDirectory] = useState(data);
  const [person] = useState(member);
  const [profileId, setProfileId] = useState(person ? person.profileId : initialProfileId ?? "support");
  const [groups, setGroups] = useState(person?.groups ?? []);
  const [departments, setDepartments] = useState(person?.departments ?? []);
  const [connections, setConnections] = useState(person?.connections ?? []);
  const [method, setMethod] = useState<Method>("link");
  const [name, setName] = useState(person?.name ?? "");
  const [email, setEmail] = useState(person?.email ?? "");
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [review, setReview] = useState(false);
  const [editing, setEditing] = useState(false);
  const [approved, setApproved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<Result>();
  const [error, setError] = useState("");
  const submitting = useRef(false);

  const profile = directory.profiles.find(p => p.id === profileId);
  const previous = person && currentProfile(directory, person);
  const admin = profile?.id === "admin";
  const blockedAdmin = admin && !person && !smtpEnabled;
  const chosen = admin ? "invite" : method;
  const manual = !person && chosen === "manual";
  const [,, MethodIcon, hint] = methods.find(([id]) => id === chosen)!;
  const restricted = directory.connections.filter(c => c.restricted);
  const limited = restricted.some(c => !connections.includes(c.key));
  const confidential = directory.confidential;
  const effective = profile && effectiveProfilePolicy(profile, limited, confidential);
  const departmentsChanged = !same(departments, person?.departments ?? []);
  const unchanged = person && person.profileId === profileId && !departmentsChanged && same(groups, person.groups) && same(connections, person.connections);
  const noModules = effective && !moduleKeys.some(key => (effective.modules[key] ?? "none") !== "none");
  const blocked = !profile || blockedAdmin || (admin && limited) || unchanged || noModules;
  const reviewTitle = person ? "Revisar alteração" : manual ? "Revisar cadastro" : "Revisar convite";
  const title = review ? reviewTitle : person ? "Alterar perfil" : "Adicionar usuário";
  const label = person ? "Confirmar alteração" : manual ? "Criar conta" : chosen === "link" ? "Gerar link" : "Enviar convite";
  const ownerOnly = person && (person.current || person.role === "owner");

  function choose(id: string) {
    setError("");
    setApproved(false);
    setProfileId(id);
    if (id === "admin") {
      setPassword("");
      setReveal(false);
      setMethod("invite");
    } else if (!smtpEnabled && method === "invite") setMethod("link");
  }

  function goBack() {
    if (saving) return;
    setError("");
    setApproved(false);
    if (review) setReview(false);
    else onCancel();
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || blocked) return;
    if (!name.trim()) return setError("Preencha o nome do usuário.");
    setError("");
    setReview(true);
  }

  async function submit() {
    if (submitting.current || !review || !profile || blocked || (admin && !approved) || ownerOnly) return;
    submitting.current = true;
    setSaving(true);
    setError("");
    const assignment: ProfileAssignment = {
      profileId: profile.id, profileVersion: profile.version, groups, connections,
      ...(departmentsChanged ? { departments, departmentRevision: directory.departmentRevision } : {}),
      ...(admin ? { confirmAdmin: true } : {}),
    };
    const contact = { name: name.trim(), email: email.trim().toLowerCase(), assignment };
    try {
      if (!person && chosen === "link") {
        const issued = await issueLink(contact);
        onSuccess({ invites: true, issued });
        return;
      }
      const response = await fetch(person ? "/api/settings/access-profiles" : "/api/settings/team", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(person
          ? { op: "assign", memberId: person.id, revision: person.revision, assignment }
          : { ...contact, password: manual ? password : undefined }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload) throw new Error(payload?.error?.message ?? "Não foi possível salvar o acesso.");
      if (person) {
        onSuccess({ invites: person.invitationPending, notice: "Perfil de " + person.name + " atualizado." });
      } else if (manual) {
        setCreated({
          invites: false,
          notice: payload.delivery === "accepted" ? "O servidor aceitou o e-mail de boas-vindas." : undefined,
          error: payload.delivery === "failed" ? "Conta criada, mas o SMTP não aceitou o e-mail de boas-vindas." : undefined,
        });
      } else {
        onSuccess(payload.delivery === "accepted"
          ? { invites: true, notice: "Convite aceito pelo servidor SMTP." }
          : { invites: true, error: "Conta criada. Confira a configuração do SMTP e reenvie o convite na aba Convites." });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar o acesso.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  if (ownerOnly) return <section className={s.panel}><div className={s.section}>
    <p role="alert">Não é possível alterar o próprio perfil nem o do proprietário.</p>
    <Button variant="outline" onClick={onCancel}>Voltar à equipe</Button>
  </div></section>;

  if (created) return <CreatedAccount email={email.trim()} password={password} result={created} onSuccess={onSuccess} />;

  if (editing) return <ProfileEditor
    data={directory} base={admin ? null : profile ?? null} duplicate={!!profile && !profile.builtin} inline
    onCancel={() => setEditing(false)}
    onSaved={p => {
      setDirectory(current => ({ ...current, profiles: [...current.profiles, p] }));
      choose(p.id);
      setEditing(false);
      onProfileCreated(p);
    }}
  />;

  const heading = <PageHeader
    title={title} icon={person ? ShieldCheck : UserPlus}
    description={review ? "Confira o acesso antes de confirmar." : person ? "Defina o novo acesso desta pessoa." : "O perfil escolhido vale desde o primeiro acesso."}
    actions={<Button type="button" variant="outline" disabled={saving} onClick={goBack}><ArrowLeft size={16} /> Voltar</Button>}
  />;
  const identity = <div className={s.person}>
    <ContactAvatar seed={person?.id ?? email.trim()} name={name.trim()} size="sm" />
    <div><strong>{name.trim()}</strong><p className={s.muted}>{email.trim().toLowerCase()}</p></div>
  </div>;
  const issue = error && <p role="alert" className="text-sm text-danger-text">{error}</p>;
  const groupHint = profile?.policy.scope === "team" && !groups.length && (
    <p className={s.muted}>Sem grupo, a pessoa não vê as conversas atribuídas aos colegas, salvo compartilhamento individual.</p>
  );

  if (review && profile && effective) return <>
    {heading}
    <section className={s.review}>
      <div className={s.section}>
        {identity}
        <div className={s.change}>
          {previous && <><span className={s.muted}>{previous.name}</span><ArrowRight size={15} aria-hidden /></>}
          <ProfileIcon profile={profile} /><strong>{profile.name}</strong>
          {!person && <Badge variant="secondary">{methods.find(([id]) => id === chosen)?.[1]}</Badge>}
        </div>
        <dl className={s.fields}>
          {!!directory.departments.length && <Detail label="Departamentos" before={person && selectionLabel(directory.departments, person.departments)} value={selectionLabel(directory.departments, departments)} />}
          <Detail label="Grupos de atendimento" before={person && selectionLabel(directory.groups, person.groups)} value={selectionLabel(directory.groups, groups)} />
          <Detail label="Conexões" before={person && accessLabel(directory, person.connections)} value={accessLabel(directory, connections)} />
        </dl>
        {groupHint}
        {!person && <p className={s.hint}><MethodIcon size={16} aria-hidden />{hint}</p>}
      </div>
      {person && previous && <div className={s.section}>
        <h3><GitCompareArrows size={16} aria-hidden /> O que muda nas permissões</h3>
        <ProfileDiff
          before={effectiveProfilePolicy(previous, restricted.some(c => !person.connections.includes(c.key)), confidential)}
          after={effective}
        />
      </div>}
      <div className={s.section}>
        <h3><ShieldCheck size={16} aria-hidden /> Acesso efetivo</h3>
        <ProfileSummary profile={profile} connectionLimited={limited} confidential={confidential} />
      </div>
      <div className={s.section}>
        {admin && <label className={s.checkbox}>
          <input type="checkbox" disabled={saving} checked={approved} onChange={e => setApproved(e.target.checked)} />
          <span>Confirmo a concessão de acesso administrativo a {name.trim()}, incluindo todas as conexões da empresa.</span>
        </label>}
        {issue}
        <div className={s.footer}>
          <Button type="button" variant="outline" onClick={goBack} disabled={saving}>Voltar à edição</Button>
          <Button type="button" disabled={saving || blocked || (admin && !approved)} onClick={() => void submit()}>
            <Check size={16} aria-hidden /> {saving ? "Salvando…" : label}
          </Button>
        </div>
      </div>
    </section>
  </>;

  return <>
    {heading}
    <form className={s.layout} onSubmit={preview}>
      <div className={s.panel}>
        <section className={s.section}>
          {person && previous ? <div className={s.row}>
            {identity}
            <Badge variant="secondary">Atual · {previous.name}</Badge>
          </div> : <>
            <h2><UserRound size={17} aria-hidden /> Dados do usuário</h2>
            <div className={s.fields}>
              <div className={s.field}>
                <Label htmlFor="team-name">Nome</Label>
                <Input id="team-name" autoComplete="off" placeholder="Nome completo" value={name} maxLength={120} required onChange={e => setName(e.target.value)} />
              </div>
              <div className={s.field}>
                <Label htmlFor="team-email">E-mail</Label>
                <Input id="team-email" autoComplete="off" placeholder="nome@empresa.com" type="email" value={email} maxLength={254} required onChange={e => setEmail(e.target.value)} />
              </div>
            </div>
          </>}
        </section>

        <section className={s.section}>
          <div className={s.row}>
            <h3><ShieldCheck size={17} aria-hidden /> Perfil de acesso</h3>
            <Button type="button" variant="ghost" size="sm" className="text-brand-text" onClick={() => setEditing(true)}>
              <Plus size={16} /> Criar perfil
            </Button>
          </div>
          <div className={s.choices} role="group" aria-label="Perfil de acesso">
            {directory.profiles.map(p => <Button
              key={p.id} type="button" variant="outline"
              aria-pressed={p.id === profileId} onClick={() => choose(p.id)}
            >
              <ProfileIcon profile={p} />
              <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
              {p.id === profileId && <Check size={16} aria-hidden />}
            </Button>)}
          </div>
        </section>

        {!!directory.departments.length && <section className={s.section}>
          <h3><Building2 size={17} aria-hidden /> Departamentos</h3>
          <p className={s.muted}>Organizam os integrantes da empresa sem alterar as permissões.</p>
          <Choices items={directory.departments} ids={departments} onChange={setDepartments} limit={150} />
        </section>}
        <section className={s.section}>
          <h3><UsersRound size={17} aria-hidden /> Grupos de atendimento</h3>
          {directory.groups.length ? <>
            <p className={s.muted}>Os grupos definem com quem a pessoa compartilha conversas quando o perfil permite.</p>
            <Choices items={directory.groups} ids={groups} onChange={setGroups} limit={30} />
          </> : <p className={s.muted}>
            Nenhum grupo cadastrado. <Link href="/settings/team/permissions" className="text-brand-text underline">Gerenciar grupos</Link>
          </p>}
          {groupHint}
        </section>

        <section className={s.section}>
          <h3><Network size={17} aria-hidden /> Conexões permitidas</h3>
          <p className={s.muted}>{directory.connections.length === 0 ? "Nenhuma conexão cadastrada."
            : restricted.length === 0 ? "Todas as conexões estão abertas à equipe."
            : "As conexões abertas já estão disponíveis. Selecione as restritas que a pessoa poderá usar."}</p>
          {!!restricted.length && <div className={s.checks}>
            {restricted.map(c => <label key={c.key} className={s.checkbox}>
              <input type="checkbox" checked={connections.includes(c.key)} onChange={() => setConnections(toggle(connections, c.key))} />
              <span>{c.name}<small>{c.channel}</small></span>
            </label>)}
          </div>}
          {admin && limited && <p className={s.warning} role="status"><CircleAlert size={16} />Marque todas as conexões restritas para conceder o perfil Administrador.</p>}
        </section>

        {!person && <section className={s.section}>
          <h3><MailPlus size={17} aria-hidden /> Primeiro acesso</h3>
          {admin ? <p className={s.hint}><MailCheck size={16} aria-hidden />O perfil Administrador exige convite por e-mail e confirmação do endereço cadastrado.</p> :
            <div className={s.methods} role="group" aria-label="Forma de criar a conta">
              {methods.filter(([id]) => id !== "invite" || smtpEnabled).map(([id, name, Icon]) =>
                <Button key={id} type="button" variant="ghost" aria-pressed={method === id}
                  onClick={() => {
                    setMethod(id);
                    setError("");
                    if (id !== "manual") { setPassword(""); setReveal(false); }
                  }}
                ><Icon size={15} aria-hidden /> {name}</Button>)}
            </div>}
          {!blockedAdmin && <p className={s.muted}>{hint}</p>}
          {manual && <div className={s.field}>
            <Label htmlFor="team-password">Senha temporária</Label>
            <div className="flex min-w-0 flex-wrap gap-2">
              <Input id="team-password" type={reveal ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128}
                value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" className="min-w-0 flex-[1_1_9rem]" />
              <Button type="button" variant="outline" onClick={() => setReveal(!reveal)} aria-label={reveal ? "Ocultar senha" : "Mostrar senha"}>
                {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
              </Button>
              <Button type="button" variant="outline" onClick={() => setPassword(generatePassword())}>Gerar</Button>
            </div>
          </div>}
          {!smtpEnabled && <p className={blockedAdmin ? s.warning : s.muted}>
            <span><Link className="text-brand-text underline" href="/settings/smtp">Configure o SMTP</Link> para enviar convites por e-mail.</span>
          </p>}
        </section>}
      </div>
      <aside className={s.panel}>
        {profile ? <>
          <div className={s.header}>
            <ProfileIcon profile={profile} />
            <div><h2>{profile.name}</h2><p className={s.muted}>Acesso efetivo</p></div>
          </div>
          <div className={s.section}>
            <ProfileSummary profile={profile} connectionLimited={limited} confidential={confidential} />
          </div>
        </> : <div className={s.section}>
          <p className={s.hint}><Info size={16} aria-hidden />Selecione um perfil para ver as novas permissões. O acesso atual só muda após a confirmação.</p>
        </div>}
        <div className={s.section}>
          {unchanged && <p className={s.muted}>Altere o perfil, a equipe ou as conexões para continuar.</p>}
          {noModules && <p className={s.warning}>Este perfil não libera módulos com as restrições atuais. Reveja as permissões.</p>}
          {issue}
          <Button type="submit" disabled={blocked}>{reviewTitle}<ArrowRight size={15} aria-hidden /></Button>
          <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
        </div>
      </aside>
    </form>
  </>;
}
