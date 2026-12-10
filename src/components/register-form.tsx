"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, UserPlus } from "lucide-react";
import { signUp } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import styles from "@/app/login/login.module.css";

export default function RegisterForm({ installing = false, requiresCode = false }: { installing?: boolean; requiresCode?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error: err } = await signUp.email({ name: name.trim(), email: email.trim(), password }, { headers: requiresCode ? { "x-setup-token": code.trim() } : {} });
    setLoading(false);
    if (err) {
      if (err.status === 403) {
        setError(
          installing ? "Confira o código de instalação. Se a conta já foi criada, entre pelo login." : "O cadastro público está fechado."
        );
      } else if (err.status === 429) {
        setError("Muitas tentativas. Aguarde alguns minutos.");
      } else {
        setError(err.message ?? "Não foi possível criar a conta.");
      }
      return;
    }
    // A la raíz, no a la Bandeja: ahí se decide si toca la guía de inicio
    // (#86) o la Bandeja de siempre.
    router.replace("/");
    router.refresh();
  }

  const form = (
    <form onSubmit={onSubmit} aria-busy={loading} className={installing ? styles.form : "space-y-4"}>
      <div className={installing ? styles.field : "space-y-1.5"}>
        <Label htmlFor="name">Seu nome</Label>
        <Input
          className={installing ? styles.installInput : undefined} id="name"
          autoComplete="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className={installing ? styles.field : "space-y-1.5"}>
        <Label htmlFor="email">E-mail</Label>
        <Input
          className={installing ? styles.installInput : undefined} id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className={installing ? styles.field : "space-y-1.5"}>
        <Label htmlFor="password">Senha</Label>
        <Input
          className={installing ? styles.installInput : undefined} id="password"
          type="password"
          autoComplete="new-password"
          aria-describedby={installing ? "password-help" : undefined}
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {installing && <p id="password-help" className="text-xs text-muted-foreground">Use pelo menos 8 caracteres.</p>}
      </div>
      {requiresCode && (
        <div className={installing ? styles.field : "space-y-1.5"}>
          <Label htmlFor="code">Código de instalação</Label>
          <Input className={installing ? styles.installInput : undefined} id="code" type="password" autoComplete="off" aria-describedby={installing ? "install-code-help" : undefined} required value={code} onChange={(e) => setCode(e.target.value)} />
          {installing && <p id="install-code-help" className={styles.fieldHint}>Use o código recebido na contratação ou fornecido por quem instalou o CRM.</p>}
        </div>
      )}
      {error && <p role="alert" className={installing ? styles.error : "text-sm text-destructive"}>{error}</p>}
      <Button type="submit" className={installing ? styles.submit : "w-full"} size={installing ? "lg" : "default"} disabled={loading}>
        {loading ? "Criando…" : installing ? "Concluir instalação" : "Criar conta"}
        {installing && !loading && <ArrowRight aria-hidden className="size-4" />}
      </Button>
      {!installing && <p className="text-center text-sm text-muted-foreground">
        Já tem uma conta?{" "}
        <Link href="/login" className="text-primary hover:underline">
          Entrar
        </Link>
      </p>}
    </form>
  );

  if (installing) {
    return (
      <section aria-labelledby="install-account" className={styles.card}>
        <header className={styles.cardHeader}>
          <span className={styles.cardIcon}><KeyRound size={23} strokeWidth={1.8} aria-hidden /></span>
          <h1 id="install-account">Instale seu CRM</h1>
          <p>Preencha os dados de quem será responsável pelo primeiro acesso.</p>
        </header>
        {form}
      </section>
    );
  }

  return (
    <section className="crm-card overflow-hidden rounded-2xl border bg-card">
      <div className="p-2 pb-0 sm:p-2.5 sm:pb-0">
        <PageHeader icon={UserPlus} title="Criar conta" />
      </div>
      <div className="p-4 sm:p-5">{form}</div>
    </section>
  );
}
