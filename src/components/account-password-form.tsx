"use client";

import Link from "next/link";
import { useState } from "react";
import { KeyRound, Mail } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { Button, buttonVariants } from "@/components/ui/button";
import styles from "@/app/login/login.module.css";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AccountPasswordForm({ token, reset, invitation, recoveryUnavailable }: {
  token?: string;
  reset?: boolean;
  invitation?: boolean;
  recoveryUnavailable?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const Icon = reset ? KeyRound : Mail;
  const title = invitation ? "Defina sua senha" : reset ? "Redefina sua senha" : "Recupere o acesso";
  const unavailable = reset && !token;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    if (reset && password !== data.get("confirmation")) {
      setError("As senhas precisam ser iguais.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const response = reset
        ? await authClient.resetPassword({ newPassword: password, token })
        : await authClient.requestPasswordReset({ email: String(data.get("email") ?? "").trim().toLowerCase() });
      if (!response.error) setDone(true);
      else if (response.error.status === 429) setError("Muitas tentativas. Aguarde alguns minutos.");
      else if (reset && response.error.code === "INVALID_TOKEN") setError("Este link já foi usado ou expirou. Solicite um novo.");
      else setError("Não foi possível concluir. Tente novamente.");
    } catch {
      setError("Não foi possível conectar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <section className={styles.card}>
    <header className={styles.cardHeader}>
      <span className={styles.cardIcon}><Icon size={23} aria-hidden /></span>
      <h1>{title}</h1>
      {!done && !unavailable && !recoveryUnavailable && <p>{reset ? "Escolha uma senha para entrar no CRM." : "Enviaremos um link para o e-mail da sua conta."}</p>}
    </header>
    <div className="space-y-4">
    {done ? (
      <p role="status" className="rounded-xl border border-success-soft bg-success-tint p-3 text-sm text-success-text">
        {reset ? "Senha salva. Você já pode entrar com a nova senha." : "Se houver uma conta com esse endereço, você receberá um e-mail com o link de redefinição."}
      </p>
    ) : recoveryUnavailable ? (
      <p className="rounded-xl border bg-subtle p-3 text-sm text-text-2">
        A recuperação por e-mail ainda não está configurada. Peça ajuda ao administrador do CRM para recuperar seu acesso.
      </p>
    ) : unavailable ? (
      <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text">Este link já foi usado ou expirou. Solicite um novo.</p>
    ) : (
      <form className="space-y-4" onSubmit={submit}>
        {reset ? <>
          <div className="space-y-2">
            <Label htmlFor="account-password">Nova senha</Label>
            <Input className={styles.installInput} id="account-password" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required />
            <p className="text-xs text-muted-foreground">Use pelo menos oito caracteres.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="account-confirmation">Confirme a nova senha</Label>
            <Input className={styles.installInput} id="account-confirmation" name="confirmation" type="password" minLength={8} maxLength={128} autoComplete="new-password" required />
          </div>
        </> : <div className="space-y-2">
          <Label htmlFor="account-email">E-mail da sua conta</Label>
          <Input className={styles.installInput} id="account-email" name="email" type="email" autoComplete="email" maxLength={254} required />
        </div>}
        <Button type="submit" className={styles.submit} disabled={busy}>
          {busy ? "Aguarde…" : reset ? "Salvar nova senha" : "Enviar link de redefinição"}
        </Button>
      </form>
    )}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {reset && !done && (unavailable || error) && <Link className="block text-sm text-brand-text hover:underline" href="/recuperar-senha">Solicitar novo link</Link>}
    <Link href="/login" className={done && reset ? buttonVariants({ className: "w-full" }) : "block text-sm font-medium text-brand-text hover:underline"}>
      {done && reset ? "Entrar no CRM" : "Voltar para o login"}
    </Link>
    </div>
  </section>;
}
