"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { KeyRound, MailPlus, Send, UserPlus, Users } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CustomizationHeading } from "./customization-heading";
import styles from "./customization.module.css";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Member = {
  id: string;
  role: string;
  name: string;
  email: string;
  photo?: string;
  invitationPending: boolean;
};
type Directory = { members: Member[]; smtpEnabled: boolean; canManage: boolean };
type Mode = "invite" | "manual";

export function TeamClient() {
  const [directory, setDirectory] = useState<Directory>();
  const [mode, setMode] = useState<Mode>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState("");

  const refetch = useCallback(async () => {
    const res = await fetch("/api/settings/team", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) {
      setError("Não foi possível carregar a equipe.");
      return;
    }
    setDirectory(await res.json());
  }, []);

  useEffect(() => { void refetch(); }, [refetch]);

  const invitation = !!directory?.smtpEnabled && mode !== "manual";

  function generatePassword() {
    const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint32Array(14);
    crypto.getRandomValues(bytes);
    setTempPassword(Array.from(bytes, value => alphabet[value % alphabet.length]).join(""));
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
        body: JSON.stringify({ name, email, password: invitation ? undefined : tempPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? "Não foi possível criar a conta.");
      if (!invitation) setCreated({ email, password: tempPassword });
      if (data.delivery === "failed") {
        setError(invitation
          ? "Conta criada. O SMTP não aceitou o convite. Confira a configuração e reenvie pela lista de membros."
          : "Conta criada. O SMTP não aceitou o e-mail de boas-vindas.");
      } else if (data.delivery === "accepted") {
        setNotice(invitation ? "Convite aceito pelo servidor SMTP." : "E-mail de boas-vindas aceito pelo servidor SMTP.");
      }
      setName("");
      setEmail("");
      setTempPassword("");
      await refetch();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível criar a conta.");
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
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ memberId: member.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? "Não foi possível reenviar o convite.");
      setNotice(`O servidor SMTP aceitou o convite para ${member.name}.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível reenviar o convite.");
    } finally {
      setResending("");
    }
  }

  return (
    <div className={directory?.canManage ? styles.controls : styles.stack}>
      {directory?.canManage && <section className={styles.panel}>
        <CustomizationHeading icon={UserPlus} title="Adicionar à equipe" description={invitation
          ? "Convide a pessoa por e-mail para que ela defina a senha."
          : "Crie a conta e compartilhe a senha temporária diretamente com a pessoa."} />
        <div className={styles.body}>
          <form className="space-y-4" onSubmit={create}>
            {directory.smtpEnabled ? <div className="flex flex-wrap gap-2" aria-label="Forma de criar a conta">
              <Button type="button" variant={invitation ? "default" : "outline"} aria-pressed={invitation} disabled={saving} onClick={() => setMode("invite")}><MailPlus size={16} aria-hidden />Convite por e-mail</Button>
              <Button type="button" variant={invitation ? "outline" : "default"} aria-pressed={!invitation} disabled={saving} onClick={() => setMode("manual")}><KeyRound size={16} aria-hidden />Senha temporária</Button>
            </div> : <p className="text-sm text-muted-foreground"><Link className="font-medium text-brand-text hover:underline" href="/settings/smtp">Configurar SMTP</Link> para enviar convites e e-mails de boas-vindas.</p>}
            <fieldset className="space-y-4" disabled={saving}>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="team-name">Nome</Label>
                  <Input id="team-name" required maxLength={120} value={name} onChange={e => setName(e.target.value)} />
                </div>
                <div className="space-y-2"><Label htmlFor="team-email">E-mail</Label>
                  <Input id="team-email" type="email" required value={email} onChange={e => setEmail(e.target.value)} />
                </div>
              </div>
              {!invitation && <div className="space-y-2"><Label htmlFor="team-password">Senha temporária</Label>
                <div className="flex gap-2">
                  <Input id="team-password" autoComplete="new-password" minLength={8} maxLength={128} required value={tempPassword} onChange={e => setTempPassword(e.target.value)} placeholder="Mínimo de 8 caracteres" />
                  <Button type="button" variant="outline" onClick={generatePassword}>Gerar</Button>
                </div>
              </div>}
            </fieldset>
            {created && <div className="rounded-lg border border-success-soft bg-success-tint p-3 text-sm text-success-text">
              <p className="font-medium">Conta criada</p>
              <p className="mt-1">Salve os dados agora. <code>{created.email}</code> · senha <code>{created.password}</code></p>
            </div>}
            <Button type="submit" disabled={saving || !name.trim() || !email.trim() || (!invitation && tempPassword.length < 8)}>
              <UserPlus size={16} aria-hidden />{saving ? "Aguarde…" : invitation ? "Enviar convite" : "Criar conta"}
            </Button>
          </form>
          {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
        </div>
      </section>}
      <section className={styles.panel}>
        <CustomizationHeading icon={Users} title="Membros"
          description={directory ? directory.members.length + (directory.members.length === 1 ? " pessoa na equipe" : " pessoas na equipe") : undefined} />
        <div className={styles.body}>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!directory && !error && <p role="status" className={styles.hint}>Carregando equipe…</p>}
          {directory && <ul className={styles.records}>
          {directory.members.map(member => <li key={member.id} className="flex flex-wrap items-center gap-3">
          <ContactAvatar src={member.photo} name={member.name} seed={member.id} size="sm" />
          <div className="min-w-32 flex-1">
            <p className="truncate text-sm font-medium">{member.name}</p>
            <p className="break-all text-xs text-muted-foreground">{member.email}</p>
          </div>
          <Badge variant={member.role === "owner" ? "default" : "secondary"}>
            {member.role === "owner" ? "Proprietário" : member.invitationPending ? "Convite pendente" : "Membro"}
          </Badge>
          {member.invitationPending && directory.canManage && directory.smtpEnabled &&
            <Button size="sm" variant="outline" disabled={!!resending} onClick={() => void resend(member)}>
              <Send size={14} aria-hidden />{resending === member.id ? "Reenviando…" : "Reenviar convite"}
            </Button>}
          </li>)}
          </ul>}
        </div>
      </section>
    </div>
  );
}
