"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Clock,
  CircleCheck,
  Ellipsis,
  ShieldCheck,
  Network,
  Search,
  KeyRound,
  MailPlus,
  Send,
  UserPlus,
  Users,
} from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { menuMatches } from "@/lib/workspace-menu";
import { MemberActivity } from "./member-activity";
import styles from "./team.module.css";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Member = {
  id: string;
  role: string;
  name: string;
  email: string;
  photo?: string;
  editable?: boolean;
  createdAt: string;
  invitationPending: boolean;
};
type Directory = {
  members: Member[];
  smtpEnabled: boolean;
  canManage: boolean;
};
type Mode = "invite" | "manual";

type Connection = {
  name: string;
  channel: string;
  restricted: boolean;
  memberIds: string[];
};
export function TeamClient({
  manage,
  connections,
}: {
  manage: boolean;
  connections?: Connection[];
}) {
  const [directory, setDirectory] = useState<Directory>();
  const [mode, setMode] = useState<Mode>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [created, setCreated] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState("");

  const refetch = useCallback(async () => {
    const res = await fetch("/api/settings/team", { cache: "no-store" }).catch(
      () => null,
    );
    if (!res?.ok) {
      setError("Não foi possível carregar a equipe.");
      return;
    }
    setDirectory(await res.json());
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  const invitation = !!directory?.smtpEnabled && mode !== "manual";

  function generatePassword() {
    const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint32Array(14);
    crypto.getRandomValues(bytes);
    setTempPassword(
      Array.from(bytes, (value) => alphabet[value % alphabet.length]).join(""),
    );
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    setCreated(null);
    try {
      const res = await fetch("/api/settings/team", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password: invitation ? undefined : tempPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(
          data.error?.message ?? "Não foi possível criar a conta.",
        );
      pending(invitation);
      search("");
      filter("");
      if (!invitation) setCreated({ email, password: tempPassword });
      if (data.delivery === "failed") {
        setError(
          invitation
            ? "Conta criada. O SMTP não aceitou o convite. Confira a configuração e reenvie pela lista de membros."
            : "Conta criada. O SMTP não aceitou o e-mail de boas-vindas.",
        );
      } else if (data.delivery === "accepted") {
        setNotice(
          invitation
            ? "Convite aceito pelo servidor SMTP."
            : "E-mail de boas-vindas aceito pelo servidor SMTP.",
        );
      }
      if (invitation) show(false);
      setName("");
      setEmail("");
      setTempPassword("");
      await refetch();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Não foi possível criar a conta.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function resend(member: Member) {
    setResending(member.id);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/settings/team", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ memberId: member.id }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(
          data.error?.message ?? "Não foi possível reenviar o convite.",
        );
      setNotice(`O servidor SMTP aceitou o convite para ${member.name}.`);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Não foi possível reenviar o convite.",
      );
    } finally {
      setResending("");
    }
  }

  const [open, show] = useState(false);
  const [selected, view] = useState<Member>();
  const [invites, pending] = useState(false);
  const [query, search] = useState("");
  const [role, filter] = useState("");
  const members = directory?.members ?? [];
  const active = members.filter((m) => !m.invitationPending);
  const inviteCount = members.length - active.length;
  const results = members.filter(
    (m) =>
      invites === m.invitationPending &&
      (!role || m.role === role) &&
      menuMatches(m.name + " " + m.email, query),
  );
  const access = (m: Member) =>
    connections?.filter(
      (c) => m.role === "owner" || !c.restricted || c.memberIds.includes(m.id),
    );
  const count = (m: Member) => {
    const n = access(m)?.length;
    return n === undefined
      ? "—"
      : n === 0
        ? "Nenhuma"
        : n === connections?.length
          ? "Todas"
          : n + " " + (n === 1 ? "conexão" : "conexões");
  };
  const roleName = (m: Member) =>
    m.role === "owner"
      ? "Proprietário"
      : m.role === "admin"
        ? "Administrador"
        : "Membro";
  function reset() {
    setCreated(null);
    setError("");
    setNotice("");
    setName("");
    setEmail("");
    setTempPassword("");
    setMode(undefined);
  }
  function messages() {
    return (
      <>
        {notice && (
          <p role="status" className="text-sm text-brand-text">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </>
    );
  }
  return (
    <>
      <PageHeader
        variant="featured"
        icon={Users}
        title="Equipe"
        description="Gerencie os usuários, convites e acessos da empresa."
        actions={
          <>
            {manage && (
              <Link
                className={buttonVariants({ variant: "outline" })}
                href="/settings/team/permissions"
              >
                <ShieldCheck size={16} />
                Permissões
              </Link>
            )}
            {directory?.canManage && (
              <Button
                onClick={() => {
                  reset();
                  show(true);
                }}
              >
                <UserPlus size={16} />
                Adicionar à equipe
              </Button>
            )}
          </>
        }
      />
      {!directory && (
        <div role="status">
          {error ? (
            <>
              {messages()}
              <Button
                variant="outline"
                onClick={() => {
                  setError("");
                  void refetch();
                }}
              >
                Tentar novamente
              </Button>
            </>
          ) : (
            "Carregando equipe…"
          )}
        </div>
      )}
      {directory && (
        <>
          <div className={styles.metrics}>
            <div>
              <span>
                <Users size={18} />
                Membros ativos
              </span>
              <strong>{active.length}</strong>
              <small>Sem convites pendentes</small>
            </div>
            <div>
              <span>
                <MailPlus size={18} />
                Convites
              </span>
              <strong>{inviteCount}</strong>
              <small>Aguardando aceite</small>
            </div>
            <div>
              <span>
                <ShieldCheck size={18} />
                Administradores
              </span>
              <strong>
                {
                  active.filter((m) => m.role === "owner" || m.role === "admin")
                    .length
                }
              </strong>
              <small>Inclui o proprietário</small>
            </div>
            {manage ? (
              <div>
                <span>
                  <Network size={18} />
                  Conexões
                </span>
                <strong>{connections?.length ?? "—"}</strong>
                <small>
                  {connections
                    ? "Configuráveis na equipe"
                    : "Consulta indisponível"}
                </small>
              </div>
            ) : (
              <div>
                <span>
                  <Users size={18} />
                  Membros
                </span>
                <strong>
                  {active.filter((m) => m.role === "member").length}
                </strong>
                <small>Sem papel administrativo</small>
              </div>
            )}
          </div>
          <nav
            className="wp-section-tabs flex-wrap"
            aria-label="Seções da equipe"
          >
            <button aria-pressed={!invites} onClick={() => pending(false)}>
              Membros <Badge variant="secondary">{active.length}</Badge>
            </button>
            <button aria-pressed={invites} onClick={() => pending(true)}>
              Convites <Badge variant="secondary">{inviteCount}</Badge>
            </button>
            {manage && (
              <Link href="/settings/team/connections">Acesso às conexões</Link>
            )}
          </nav>
          <div className={styles.filters}>
            <label>
              <Search size={16} />
              <Input
                className="pl-9"
                value={query}
                onChange={(e) => search(e.target.value)}
                aria-label="Buscar nome ou e-mail"
                placeholder="Buscar nome ou e-mail"
              />
            </label>
            <select
              aria-label="Filtrar por perfil"
              value={role}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">Todos os perfis</option>
              <option value="owner">Proprietário</option>
              <option value="admin">Administrador</option>
              <option value="member">Membro</option>
            </select>
          </div>
          {!open && !selected && messages()}
          <div className={styles.table}>
            <div aria-hidden className={styles.row + " " + styles.head}>
              <span>Usuário</span>
              <span>Perfil</span>
              <span>{manage ? "Conexões" : "Cadastro"}</span>
              <span>Status</span>
              <span />
            </div>
            {results.map((member) => (
              <div key={member.id} className={styles.row}>
                <div className="flex min-w-0 items-center gap-3">
                  <ContactAvatar
                    src={member.photo}
                    name={member.name}
                    seed={member.id}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold">{member.name}</p>
                    <p className="mt-1 text-xs text-text-2">{member.email}</p>
                  </div>
                </div>
                <span data-key="Perfil">{roleName(member)}</span>
                <span data-key={manage ? "Conexões" : "Cadastro"}>
                  {manage
                    ? count(member)
                    : new Date(member.createdAt).toLocaleDateString("pt-BR")}
                </span>
                <span data-key="Status">
                  <Badge
                    className="gap-1"
                    variant={member.invitationPending ? "warning" : "success"}
                  >
                    {member.invitationPending ? (
                      <>
                        <Clock size={13} />
                        Pendente
                      </>
                    ) : (
                      <>
                        <CircleCheck size={13} />
                        Ativo
                      </>
                    )}
                  </Badge>
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-haspopup="dialog"
                  aria-label={"Gerenciar " + member.name}
                  onClick={() => {
                    reset();
                    view(member);
                  }}
                >
                  <Ellipsis size={18} />
                </Button>
              </div>
            ))}
            {!results.length && (
              <p role="status" className="p-8 text-center text-sm text-text-2">
                {query || role
                  ? "Nenhum resultado com esses filtros."
                  : invites
                    ? "Nenhum convite pendente."
                    : "Nenhum membro ativo."}
              </p>
            )}
          </div>
          {selected && (
            <CrmDialog
              title="Dados do usuário"
              icon={Users}
              busy={!!resending}
              onClose={() => view(undefined)}
            >
              <div className="grid gap-4 text-sm [overflow-wrap:anywhere]">
                <div className="flex items-center gap-3">
                  <ContactAvatar
                    src={selected.photo}
                    name={selected.name}
                    seed={selected.id}
                  />
                  <div>
                    <strong>{selected.name}</strong>
                    <p className="text-text-2">{selected.email}</p>
                  </div>
                </div>
                <p>
                  {roleName(selected)} ·{" "}
                  {selected.invitationPending ? "Convite pendente" : "Ativo"} ·
                  Cadastro em{" "}
                  {new Date(selected.createdAt).toLocaleDateString("pt-BR")}
                </p>
                {connections && (
                  <section className="grid gap-2 rounded-xl border p-3">
                    <h3 className="font-semibold">Conexões permitidas</h3>
                    {access(selected)?.map((c, i) => (
                      <p key={i}>
                        {c.name} · {c.channel}
                      </p>
                    ))}
                    {!access(selected)?.length && (
                      <p>Nenhuma conexão permitida.</p>
                    )}
                    <small className="text-text-2">
                      A visibilidade também depende das permissões do módulo e
                      da conversa.
                    </small>
                  </section>
                )}
                {directory.canManage && (
                  <MemberActivity key={selected.id} memberId={selected.id} />
                )}
                {messages()}
                <div className="flex flex-wrap justify-end gap-2">
                  {manage && (
                    <>
                      {selected.editable && (
                        <Link
                          className={buttonVariants({ variant: "outline" })}
                          href={
                            "/settings/team/permissions?membro=" +
                            encodeURIComponent(selected.id)
                          }
                        >
                          <ShieldCheck size={16} />
                          Permissões
                        </Link>
                      )}
                      <Link
                        className={buttonVariants({ variant: "outline" })}
                        href="/settings/team/connections"
                      >
                        <Network size={16} />
                        Acesso às conexões
                      </Link>
                    </>
                  )}
                  {selected.invitationPending &&
                    directory.canManage &&
                    directory.smtpEnabled && (
                      <Button
                        disabled={!!resending}
                        onClick={() => void resend(selected)}
                      >
                        <Send size={14} />
                        {resending ? "Reenviando…" : "Reenviar convite"}
                      </Button>
                    )}
                </div>
              </div>
            </CrmDialog>
          )}
          {open && directory.canManage && (
            <CrmDialog
              icon={UserPlus}
              title="Adicionar à equipe"
              busy={saving}
              onClose={() => {
                show(false);
                reset();
              }}
              description={
                invitation
                  ? "Convide a pessoa por e-mail para que ela defina a senha."
                  : "Crie a conta e compartilhe a senha temporária diretamente com a pessoa."
              }
            >
              <form className="space-y-4" onSubmit={create}>
                {!created && (
                  <>
                    {directory.smtpEnabled ? (
                      <div
                        className="flex flex-wrap gap-2"
                        aria-label="Forma de criar a conta"
                      >
                        <Button
                          type="button"
                          variant={invitation ? "default" : "outline"}
                          aria-pressed={invitation}
                          disabled={saving}
                          onClick={() => setMode("invite")}
                        >
                          <MailPlus size={16} aria-hidden />
                          Convite por e-mail
                        </Button>
                        <Button
                          type="button"
                          variant={invitation ? "outline" : "default"}
                          aria-pressed={!invitation}
                          disabled={saving}
                          onClick={() => setMode("manual")}
                        >
                          <KeyRound size={16} aria-hidden />
                          Senha temporária
                        </Button>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        <Link
                          className="font-medium text-brand-text hover:underline"
                          href="/settings/smtp"
                        >
                          Configurar SMTP
                        </Link>{" "}
                        para enviar convites e e-mails de boas-vindas.
                      </p>
                    )}
                    <fieldset className="space-y-4" disabled={saving}>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="team-name">Nome</Label>
                          <Input
                            id="team-name"
                            required
                            maxLength={120}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="team-email">E-mail</Label>
                          <Input
                            id="team-email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                          />
                        </div>
                      </div>
                      {!invitation && (
                        <div className="space-y-2">
                          <Label htmlFor="team-password">
                            Senha temporária
                          </Label>
                          <div className="flex gap-2">
                            <Input
                              id="team-password"
                              autoComplete="new-password"
                              minLength={8}
                              maxLength={128}
                              required
                              value={tempPassword}
                              onChange={(e) => setTempPassword(e.target.value)}
                              placeholder="Mínimo de 8 caracteres"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              onClick={generatePassword}
                            >
                              Gerar
                            </Button>
                          </div>
                        </div>
                      )}
                    </fieldset>
                  </>
                )}
                {created && (
                  <div className="rounded-lg border border-success-soft bg-success-tint p-3 text-sm text-success-text">
                    <p className="font-medium">Conta criada</p>
                    <p className="mt-1 break-all">
                      Salve os dados agora. <code>{created.email}</code> · senha{" "}
                      <code>{created.password}</code>
                    </p>
                  </div>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => {
                      show(false);
                      reset();
                    }}
                  >
                    {created ? "Concluir" : "Cancelar"}
                  </Button>
                  {!created && (
                    <Button
                      type="submit"
                      disabled={
                        saving ||
                        !name.trim() ||
                        !email.trim() ||
                        (!invitation && tempPassword.length < 8)
                      }
                    >
                      <UserPlus size={16} aria-hidden />
                      {saving
                        ? "Aguarde…"
                        : invitation
                          ? "Enviar convite"
                          : "Criar conta"}
                    </Button>
                  )}
                </div>
                {messages()}
              </form>
            </CrmDialog>
          )}
        </>
      )}
    </>
  );
}
