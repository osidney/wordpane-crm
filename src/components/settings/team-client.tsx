"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Clock,
  CircleCheck,
  Ellipsis,
  ShieldCheck,
  Network,
  Search,
  Plus,
  History,
  Pencil,
  LockKeyhole,
  MailPlus,
  Link2,
  RefreshCw,
  Unlink,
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
import {
  inviteDate,
  listLinkInvites,
  IssuedLinkDialog,
  LinkConfirmation,
  type LinkInvite,
  type IssuedLink,
  type LinkAction,
} from "./team-invitation-links";
import { Input } from "@/components/ui/input";
import { useSearchParams } from "next/navigation";
import { AccessProfiles, ProfileEditor, ProfileIcon } from "./access-profiles";
import { AssignProfile } from "./assign-profile";
import type {
  AccessProfile,
  ProfileDirectory,
  ProfileMember,
} from "@/lib/auth/access-profiles";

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
type FormView =
  | {
      type: "profile";
      base: AccessProfile | null;
      duplicate: boolean;
      snapshot: ProfileDirectory;
    }
  | {
      type: "person";
      member?: ProfileMember;
      initial?: string;
      snapshot: ProfileDirectory;
    };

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
  const [links, setLinks] = useState<LinkInvite[]>([]);
  const [linkError, setLinkError] = useState(false);
  const [issued, setIssued] = useState<IssuedLink>();
  const [confirm, setConfirm] = useState<LinkAction>();
  const request = useRef(0);

  const [data, setData] = useState<ProfileDirectory>();
  const [loadError, setLoadError] = useState(false);
  const [profileId, selectProfile] = useState("support");
  const [form, setForm] = useState<FormView>();
  const [selected, view] = useState<Member>();
  const [query, search] = useState("");
  const [role, filter] = useState("");
  const route = useSearchParams().get("aba");
  const section = directory?.canManage ? route : null;
  const invites = section === "convites";
  const profiles = section === "perfis";
  const history = section === "historico";
  const listing = !profiles && !history;
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [resending, setResending] = useState("");

  const refetch = useCallback(async () => {
    const current = ++request.current;
    const res = await fetch("/api/settings/team", { cache: "no-store" }).catch(
      () => null,
    );
    if (current !== request.current) return;
    if (!res?.ok) {
      setError("Não foi possível carregar a equipe.");
      return;
    }
    const team: Directory = await res.json();
    if (request.current !== current) return;
    if (!team.canManage) {
      setForm(undefined);
      setIssued(undefined);
      setConfirm(undefined);
    }
    const [invitations, directory] = team.canManage
      ? await Promise.all([
          listLinkInvites().catch(() => null),
          fetch("/api/settings/access-profiles", { cache: "no-store" })
            .then(async (res) =>
              res.ok ? ((await res.json()) as ProfileDirectory) : undefined,
            )
            .catch(() => undefined),
        ])
      : ([[], undefined] as const);
    if (request.current !== current) return;
    // Exiba usuários e perfis juntos, sem mostrar "Membro" durante a consulta.
    setDirectory(team);
    setLinkError(invitations === null);
    setLinks(invitations ? [...invitations] : []);
    setLoadError(team.canManage && !directory);
    setData(directory);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  // Inclui navegação pela barra de configurações e pelos botões do navegador.
  useEffect(() => {
    setForm(undefined);
    view(undefined);
  }, [route]);

  useEffect(() => {
    if (!directory?.canManage) return;
    const refresh = () => void refetch();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [directory?.canManage, refetch]);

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

  const members = directory?.members ?? [];
  const memberDetails = new Map(data?.members.map((m) => [m.id, m]));
  const profileOf = (id?: string | null) =>
    data?.profiles.find((p) => p.id === id);
  const active = members.filter((m) => !m.invitationPending);
  const inviteCount = members.length - active.length + links.length;
  const profileKey = (m: Member) => {
    const item = memberDetails.get(m.id);
    return item?.profileId ?? (item?.policy ? "individual" : m.role);
  };
  const matchingLinks = invites
    ? links.filter(
        (link) =>
          (!role || role === (link.assignment?.profileId ?? "member")) &&
          menuMatches(link.name + " " + link.email, query),
      )
    : [];
  const results = members.filter(
    (m) =>
      m.invitationPending === invites &&
      (!role || role === profileKey(m)) &&
      menuMatches(m.name + " " + m.email, query),
  );
  const access = (m: Member) =>
    data
      ? data.connections.filter(
          (c) =>
            m.role === "owner" ||
            !c.restricted ||
            memberDetails.get(m.id)?.connections.includes(c.key),
        )
      : connections?.filter(
          (c) =>
            m.role === "owner" || !c.restricted || c.memberIds.includes(m.id),
        );
  const roleName = (m: Member) =>
    profileOf(profileKey(m))?.name ??
    (m.role === "owner"
      ? "Proprietário"
      : profileKey(m) === "individual"
        ? "Individual"
        : m.role === "admin"
          ? "Administrador"
          : "Membro");
  function reset() {
    setError("");
    setNotice("");
  }
  function switchTab(aba: string, byProfile = "") {
    const path = aba ? "/settings/team?aba=" + aba : "/settings/team";
    window.history.pushState(null, "", path);
    setForm(undefined);
    view(undefined);
    search("");
    filter(byProfile);
    reset();
  }
  function add(initial?: string, member?: ProfileMember) {
    if (!data) return;
    reset();
    view(undefined);
    setForm({ type: "person", member, initial, snapshot: data });
  }
  function editProfile(base: AccessProfile | null, duplicate: boolean) {
    if (!data) return;
    reset();
    setForm({ type: "profile", base, duplicate, snapshot: data });
  }
  function rememberProfile(profile: AccessProfile) {
    selectProfile(profile.id);
    setData(
      (old) =>
        old && {
          ...old,
          profiles: [
            ...old.profiles.filter((p) => p.id !== profile.id),
            profile,
          ],
        },
    );
  }
  if (form && directory?.canManage) {
    const close = () => {
      setForm(undefined);
      void refetch();
    };
    if (form.type === "profile")
      return (
        <ProfileEditor
          data={form.snapshot}
          base={form.base}
          duplicate={form.duplicate}
          onCancel={close}
          onSaved={(p) => {
            rememberProfile(p);
            switchTab("perfis");
            setNotice("Perfil " + p.name + " salvo.");
            void refetch();
          }}
        />
      );
    return (
      <AssignProfile
        data={form.snapshot}
        smtpEnabled={directory.smtpEnabled}
        member={form.member}
        initialProfileId={form.initial}
        onCancel={close}
        onProfileCreated={rememberProfile}
        onSuccess={(result) => {
          switchTab(result.invites ? "convites" : "");
          setIssued(result.issued);
          setError(result.error ?? "");
          setNotice(result.notice ?? "");
          void refetch();
        }}
      />
    );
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
        title="Equipe e acesso"
        description="Escolha o que cada pessoa pode ver e fazer no CRM."
        actions={
          directory?.canManage && data ? (
            <>
              <Button
                variant="outline"
                onClick={() => editProfile(null, false)}
              >
                <Plus size={16} />
                Novo perfil
              </Button>
              <Button onClick={() => add(profiles ? profileId : undefined)}>
                <UserPlus size={16} />
                Adicionar usuário
              </Button>
            </>
          ) : undefined
        }
      />
      {!directory && !error && <p role="status">Carregando equipe…</p>}
      {!selected && messages()}
      {((!directory && error) || loadError) && (
        <div className="flex flex-wrap items-center gap-3 text-sm" role="alert">
          {loadError &&
            "Não foi possível carregar os perfis. Verifique a conexão antes de alterar acessos."}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              reset();
              void refetch();
            }}
          >
            Tentar novamente
          </Button>
        </div>
      )}
      {directory && (
        <>
          <nav
            className="wp-section-tabs flex-wrap"
            aria-label="Seções da equipe"
          >
            <button
              aria-pressed={listing && !invites}
              onClick={() => switchTab("")}
            >
              <Users size={16} />
              Usuários <Badge variant="secondary">{active.length}</Badge>
            </button>
            {directory.canManage && (
              <button
                aria-pressed={profiles}
                onClick={() => switchTab("perfis")}
              >
                <ShieldCheck size={16} />
                Perfis de acesso{" "}
                {data && (
                  <Badge variant="secondary">{data.profiles.length}</Badge>
                )}
              </button>
            )}
            {directory.canManage && (
              <button
                aria-pressed={invites}
                onClick={() => switchTab("convites")}
              >
                <MailPlus size={16} />
                Convites <Badge variant="secondary">{inviteCount}</Badge>
              </button>
            )}
            {directory.canManage && (
              <button
                aria-pressed={history}
                onClick={() => switchTab("historico")}
              >
                <History size={16} />
                Histórico
              </button>
            )}
            {manage && (
              <Link href="/settings/team/connections">
                <Network size={16} />
                Conexões
              </Link>
            )}
            {manage && !directory.canManage && (
              <Link href="/settings/team/permissions">
                Permissões individuais
              </Link>
            )}
          </nav>
          {profiles && data && (
            <AccessProfiles
              data={data}
              selected={profileId}
              onSelect={selectProfile}
              onEdit={editProfile}
              onUse={add}
              onMembers={(id) => switchTab("", id)}
            />
          )}
          {history && data && (
            <section className={styles.table}>
              <div className={styles.filters}>
                <h2>Histórico de acessos</h2>
                <span className="text-xs text-text-2">
                  Últimas 100 alterações
                </span>
              </div>
              {!data.history.length && (
                <p role="status" className="p-5 text-sm text-text-2">
                  Ainda não há alterações de perfil registradas.
                </p>
              )}
              {data.history.map((item) => (
                <div className={styles.event} key={item.id}>
                  <ShieldCheck size={18} aria-hidden />
                  <div>
                    <strong>{item.description}</strong>
                    <p className="text-xs text-text-2">{item.actor}</p>
                  </div>
                  <time dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleString("pt-BR")}
                  </time>
                </div>
              ))}
            </section>
          )}
          {listing && (
            <div className={styles.table}>
              <div className={styles.filters}>
                <h2>{invites ? "Convites pendentes" : "Minha equipe"}</h2>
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
                  {data ? (
                    data.profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))
                  ) : (
                    <option value="admin">Administrador</option>
                  )}
                  {data && (
                    <option value="individual">Permissões individuais</option>
                  )}
                  <option value="member">Membro</option>
                </select>
              </div>
              {directory.canManage && linkError && (
                <div
                  className="flex flex-wrap items-center gap-2 p-3 text-sm"
                  role="alert"
                >
                  Não foi possível atualizar os convites por link.
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void refetch()}
                  >
                    Tentar novamente
                  </Button>
                </div>
              )}

              <div
                aria-hidden
                className={styles.row + " " + styles.head}
                data-invites={invites}
              >
                <span>Usuário</span>
                <span>Perfil</span>
                <span>
                  {invites ? "Validade" : data ? "Departamento" : "Cadastro"}
                </span>
                <span>{invites ? "Convite" : "Status"}</span>
                <span>Ações</span>
              </div>
              {matchingLinks.map((link) => (
                <div key={link.id} className={styles.row} data-invites="true">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={styles.linkIcon}>
                      <Link2 size={17} aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold">{link.name}</p>
                      <p className="mt-1 text-xs text-text-2">{link.email}</p>
                    </div>
                  </div>
                  <span data-key="Perfil">
                    {link.assignment
                      ? (profileOf(link.assignment.profileId)?.name ??
                        "Perfil vinculado")
                      : "Membro"}
                  </span>
                  <span data-key="Validade">
                    <time dateTime={link.expiresAt}>
                      {inviteDate(link.expiresAt)}
                    </time>
                  </span>
                  <span data-key="Convite">
                    <Badge variant="warning" className="gap-1">
                      <Clock size={13} />
                      Por link
                    </Badge>
                  </span>
                  <div
                    className={styles.linkActions}
                    role="group"
                    aria-label={"Convite de " + link.name}
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      aria-haspopup="dialog"
                      onClick={() =>
                        setConfirm({ type: "renew", invite: link })
                      }
                    >
                      <RefreshCw size={14} /> Gerar novo link
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger-text hover:bg-danger-tint hover:text-danger-text"
                      aria-haspopup="dialog"
                      onClick={() =>
                        setConfirm({ type: "revoke", invite: link })
                      }
                    >
                      <Unlink size={14} /> Revogar
                    </Button>
                  </div>
                </div>
              ))}
              {results.map((member) => (
                <div
                  key={member.id}
                  className={styles.row}
                  data-invites={invites}
                >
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
                  <span data-key="Perfil" className={styles.profileName}>
                    {profileOf(profileKey(member)) && (
                      <ProfileIcon profile={profileOf(profileKey(member))!} />
                    )}
                    {roleName(member)}
                  </span>
                  <span
                    data-key={
                      invites ? "Validade" : data ? "Departamento" : "Cadastro"
                    }
                  >
                    {invites
                      ? "—"
                      : data
                        ? data.departments
                            .filter((d) =>
                              memberDetails
                                .get(member.id)
                                ?.departments.includes(d.id),
                            )
                            .map((d) => d.name)
                            .join(", ") || "—"
                        : new Date(member.createdAt).toLocaleDateString(
                            "pt-BR",
                          )}
                  </span>
                  <span data-key={invites ? "Convite" : "Status"}>
                    <Badge
                      className="gap-1"
                      variant={member.invitationPending ? "warning" : "success"}
                    >
                      {member.invitationPending ? (
                        <>
                          <MailPlus size={13} />
                          E-mail
                        </>
                      ) : (
                        <>
                          <CircleCheck size={13} />
                          Ativo
                        </>
                      )}
                    </Badge>
                  </span>
                  <div className={styles.userActions}>
                    {data &&
                      directory.canManage &&
                      member.editable &&
                      memberDetails.has(member.id) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            add(undefined, memberDetails.get(member.id))
                          }
                        >
                          <Pencil size={14} />
                          Alterar perfil
                        </Button>
                      )}
                    {member.role === "owner" && (
                      <span className="flex items-center gap-1 text-xs text-text-2">
                        <LockKeyhole size={13} />
                        Protegido
                      </span>
                    )}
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
                </div>
              ))}
              {!results.length &&
                !matchingLinks.length &&
                !(invites && linkError) && (
                  <p
                    role="status"
                    className="p-8 text-center text-sm text-text-2"
                  >
                    {query || role
                      ? "Nenhum resultado com esses filtros."
                      : invites
                        ? "Nenhum convite pendente."
                        : "Nenhum membro ativo."}
                  </p>
                )}
            </div>
          )}
          {directory.canManage && confirm && (
            <LinkConfirmation
              action={confirm}
              onClose={() => setConfirm(undefined)}
              onSuccess={(link) => {
                reset();
                setConfirm(undefined);
                setIssued(link);
                if (!link) {
                  setLinks((items) =>
                    items.filter((item) => item.id !== confirm.invite.id),
                  );
                  setNotice("Convite revogado.");
                }
                void refetch();
              }}
            />
          )}
          {directory.canManage && issued && (
            <IssuedLinkDialog
              link={issued}
              onClose={() => setIssued(undefined)}
            />
          )}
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
                {(connections || data) && (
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
                          Permissões individuais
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
        </>
      )}
    </>
  );
}
