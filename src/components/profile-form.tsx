"use client";

import { PushPreferences } from "./settings/pwa-push";
import {
  Bell, Check, KeyRound, Mail, Moon, Palette, Pencil, ShieldCheck, Sun, UserRound, type LucideIcon,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { guardarAparienciaPropia, pintarApariencia, useAppearance } from "./theme-toggle";
import { modoDe, parejaDe, tokensMiniatura, type Apariencia } from "@/lib/temas";
import styles from "./profile.module.css";
import { PageHeader } from "@/components/ui/page-header";
import { ProfilePhoto, type ProfileIdentity } from "./profile-photo";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Section = "name" | "email" | "password";
const sections = {
  name: { label: "Nome de exibição", edit: "Editar nome", save: "Salvar nome", icon: UserRound, help: "Este nome identifica você nas conversas e nas atividades do CRM." },
  email: { label: "E-mail de acesso", edit: "Alterar e-mail", save: "Alterar e-mail", icon: Mail, help: "Confirme a senha atual para mudar seu e-mail de acesso." },
  password: { label: "Senha", edit: "Alterar senha", save: "Alterar senha", icon: KeyRound, help: "Ao mudar a senha, você sairá do CRM nos outros dispositivos." },
};

function Field({ id, label, ...props }: React.ComponentProps<typeof Input> & { id: string; label: string }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Input id={id} name={id} required {...props} /></div>;
}

function EditProfile({ section, initial, close }: { section: Section; initial?: string; close: (notice?: string) => void }) {
  const item = sections[section];
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "");
    setBusy(true);
    setMessage("");
    try {
      if (section === "name") {
        const name = value("name").trim();
        if (!name) throw new Error("Informe seu nome.");
        const result = await authClient.updateUser({ name });
        if (result.error) throw new Error("Não foi possível salvar seu nome.");
      } else if (section === "email") {
        const response = await fetch("/api/profile/email", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: value("email"), password: value("email-current") }) });
        if (!response.ok) throw new Error((await response.json()).error?.message ?? "Não foi possível alterar o e-mail.");
        (form.elements.namedItem("email-current") as HTMLInputElement).value = "";
      } else {
        if (value("new-password") !== value("confirmation")) throw new Error("As senhas precisam ser iguais.");
        const result = await authClient.changePassword({ currentPassword: value("current"), newPassword: value("new-password"), revokeOtherSessions: true });
        if (result.error) throw new Error("Confira a senha atual e tente novamente.");
        form.reset();
      }
      close({ name: "Nome atualizado.", email: "E-mail atualizado. Use o novo endereço no próximo login.", password: "Senha alterada. As outras sessões foram encerradas." }[section]);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível salvar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <CrmDialog title={item.edit} icon={item.icon} description={item.help} onClose={() => close()} busy={busy}
      footer={<>
        <Button type="button" variant="outline" disabled={busy} onClick={() => close()}>Cancelar</Button>
        <Button form="edit-profile" type="submit" disabled={busy}>{busy ? "Salvando…" : item.save}</Button>
      </>}>
      <form id="edit-profile" onSubmit={save} className="space-y-4">
        {section === "name" && <Field data-dialog-autofocus id="name" label="Seu nome" defaultValue={initial} maxLength={120} autoComplete="name" />}
        {section === "email" && <>
          <Field data-dialog-autofocus id="email" label="E-mail" type="email" defaultValue={initial} maxLength={254} autoComplete="email" />
          <Field id="email-current" label="Confirme sua senha atual" type="password" autoComplete="current-password" />
        </>}
        {section === "password" && <>
          <Field data-dialog-autofocus id="current" label="Senha atual" type="password" autoComplete="current-password" />
          <Field id="new-password" label="Nova senha (mínimo de 8 caracteres)" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
          <Field id="confirmation" label="Confirme a nova senha" type="password" autoComplete="new-password" />
        </>}
        <p role="alert" className="text-sm text-destructive empty:hidden">{message}</p>
      </form>
    </CrmDialog>
  );
}

function Heading({ title, icon: Icon }: { title: string; icon: LucideIcon }) {
  return <h2 className={styles.heading}><Icon aria-hidden size={19} />{title}</h2>;
}

function Appearance({ initial }: { initial: Apariencia }) {
  const current = useAppearance(initial);
  const mode = modoDe(current);
  return (
    <Card>
      <Heading title="Aparência" icon={Palette} />
      <div className={styles.modes} role="group" aria-label="Tema neste navegador">
        {(["light", "dark"] as const).map(option => {
          const active = mode === option;
          const next = active ? current : initial.tema === "propio" && modoDe(initial) === option
            ? { ...current, tema: initial.tema, propio: initial.propio } : parejaDe(current);
          const colors = tokensMiniatura(next);
          const Icon = option === "light" ? Sun : Moon;
          return <button key={option} type="button" aria-pressed={active} onClick={() => {
            if (active) return;
            pintarApariencia(next);
            guardarAparienciaPropia(next);
          }}>
            <span className={styles.preview} aria-hidden style={{ background: colors["--chat-bg"], color: colors["--text-3"] }}>
              <i style={{ background: colors["--bg"] }} /><i style={{ background: colors["--bg"] }} />
            </span>
            <Icon aria-hidden size={16} />{option === "light" ? "Claro" : "Escuro"}
            {active && <Check aria-hidden size={16} />}
          </button>;
        })}
      </div>
      <p className={styles.caption}>A escolha do tema vale só para este navegador.</p>
    </Card>
  );
}

export function ProfileForm({ appearance, ...identity }: ProfileIdentity & { appearance: Apariencia }) {
  const [edit, setEdit] = useState<Section>();
  const [notice, setNotice] = useState("");
  return (
    <div className="h-full overflow-auto bg-[var(--wp-canvas)]">
      <div className={`wp-module-body ${styles.layout}`}>
        <PageHeader icon={UserRound} title="Meu perfil" description="Gerencie seus dados de acesso e personalize sua experiência no CRM." />
        <ProfilePhoto {...identity} />
        <div className={styles.content}>
          <div className={styles.stack}>
            <Card>
              <Heading icon={ShieldCheck} title="Conta e segurança" />
              <div className={styles.details}>
                {(Object.keys(sections) as Section[]).map(key => {
                  const { label, icon: Icon, edit: action } = sections[key];
                  return <div key={key} className={styles.row}>
                    <span className={styles.glyph}><Icon size={18} aria-hidden /></span>
                    <div className="min-w-0">
                      <p className="text-xs text-text-2">{label}</p>
                      <p className="mt-1 text-sm font-semibold [overflow-wrap:anywhere]">{key === "password" ? "••••••••" : identity[key]}</p>
                    </div>
                    <Button variant="outline" type="button" size="sm" aria-label={action} title={action} onClick={() => { setNotice(""); setEdit(key); }}>
                      <Pencil size={14} aria-hidden /><span>{key === "name" ? "Editar" : "Alterar"}</span>
                    </Button>
                  </div>;
                })}
                <p className="pb-4 text-sm text-brand-text empty:hidden" role="status">{notice}</p>
              </div>
            </Card>
            <Appearance initial={appearance} />
          </div>
          <Card className={styles.notifications}>
            <Heading icon={Bell} title="Notificações" />
            <PushPreferences profile />
          </Card>
        </div>
        {edit && <EditProfile section={edit} initial={edit === "password" ? undefined : identity[edit]}
          close={message => { setEdit(undefined); setNotice(message ?? ""); }} />}
      </div>
    </div>
  );
}
