"use client";

import { PushPreferences } from "./settings/pwa-push";
import { UserRound } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { ProfilePhoto } from "./profile-photo";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Section = "name" | "email" | "password";
const titles = { name: "Nome de exibição", email: "E-mail de acesso", password: "Senha" };

function Field({ id, label, ...props }: React.ComponentProps<typeof Input> & { id: string; label: string }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Input id={id} name={id} required {...props} /></div>;
}

function ProfileSection({ section, initial }: { section: Section; initial?: string }) {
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
      setMessage({ name: "Nome atualizado.", email: "E-mail atualizado. Use o novo endereço no próximo login.", password: "Senha alterada. As outras sessões foram encerradas." }[section]);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível salvar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return <Card><CardHeader><CardTitle>{titles[section]}</CardTitle></CardHeader><CardContent>
    <form onSubmit={save} className="space-y-4">
      {section === "name" && <Field id="name" label="Seu nome" defaultValue={initial} maxLength={120} autoComplete="name" />}
      {section === "email" && <><Field id="email" label="E-mail" type="email" defaultValue={initial} autoComplete="email" />
        <Field id="email-current" label="Confirme sua senha atual" type="password" autoComplete="current-password" /></>}
      {section === "password" && <><Field id="current" label="Senha atual" type="password" autoComplete="current-password" />
        <Field id="new-password" label="Nova senha (mínimo de 8 caracteres)" type="password" minLength={8} maxLength={128} autoComplete="new-password" />
        <Field id="confirmation" label="Confirme a nova senha" type="password" autoComplete="new-password" /></>}
      <Button disabled={busy}>{busy ? "Salvando…" : { name: "Salvar nome", email: "Alterar e-mail", password: "Alterar senha" }[section]}</Button>
      <p role="status" className="text-sm empty:hidden">{message}</p>
    </form></CardContent></Card>;
}

export function ProfileForm({ name, email, photo, custom }: { name: string; email: string; photo: string; custom: boolean }) {
  return (
    <div className="h-full overflow-auto bg-[var(--wp-canvas)]">
      <div className="wp-module-body space-y-4">
        <PageHeader variant="featured" icon={UserRound} title="Meu perfil" description="Personalize sua identificação e gerencie os dados de acesso." />
        <div className="grid items-start gap-4 md:grid-cols-2">
          <div className="space-y-4">
            <ProfilePhoto name={name} src={photo} custom={custom} />
            <ProfileSection section="name" initial={name} />
            <Card>
              <CardHeader><CardTitle>Avisos em segundo plano</CardTitle></CardHeader>
              <CardContent><PushPreferences /></CardContent>
            </Card>
          </div>
          <div className="space-y-4">
            <ProfileSection section="email" initial={email} />
            <ProfileSection section="password" />
          </div>
        </div>
      </div>
    </div>
  );
}
