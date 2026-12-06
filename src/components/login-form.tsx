"use client";

import { useState } from "react";
import { ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "@/lib/auth/client";
import { siguienteSeguro } from "@/lib/oauth-next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import styles from "@/app/login/login.module.css";

export default function LoginForm({ allowRegistration, canRecover = false }: { allowRegistration: boolean; canRecover?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { error: failure } = await signIn.email({ email, password });
      if (failure) {
        setError(failure.status === 429 ? "Muitas tentativas. Aguarde alguns minutos." : "E-mail ou senha incorretos.");
        return;
      }
      const next = siguienteSeguro(new URLSearchParams(window.location.search).get("next") ?? undefined);
      if (next) {
        window.location.assign(next);
        return;
      }
      router.replace("/meu-dia");
      router.refresh();
    } catch {
      setError("Não foi possível entrar agora. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="login-heading" className={styles.card}>
      <header className={styles.cardHeader}>
        <span className={styles.cardIcon}><KeyRound size={23} strokeWidth={1.8} aria-hidden /></span>
        <div>
          <h1 id="login-heading">Acesse sua conta</h1>
          <p>Use seu e-mail e senha para entrar no CRM.</p>
        </div>
      </header>
      <form onSubmit={onSubmit} aria-busy={loading} className={styles.form}>
        <div className={styles.field}>
          <Label htmlFor="email">E-mail</Label>
          <div className={styles.fieldControl}>
            <Mail size={18} aria-hidden />
            <Input placeholder="voce@empresa.com.br" id="email" type="email" autoComplete="username"
              required value={email} onChange={event => setEmail(event.target.value)} />
          </div>
        </div>
        <div className={styles.field}>
          <div className={styles.labelRow}>
            <Label htmlFor="password">Senha</Label>
            {canRecover && <Link href="/recuperar-senha">Esqueci minha senha</Link>}
          </div>
          <div className={styles.fieldControl}>
            <LockKeyhole size={18} aria-hidden />
            <Input id="password" type={visiblePassword ? "text" : "password"} autoComplete="current-password"
              required value={password} onChange={event => setPassword(event.target.value)}
              className={styles.passwordInput} />
            <button type="button" className={styles.passwordToggle} aria-label={visiblePassword ? "Ocultar senha" : "Mostrar senha"}
              aria-controls="password" onClick={() => setVisiblePassword(value => !value)}>
              {visiblePassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </div>
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <Button type="submit" className={styles.submit} size="lg" disabled={loading}>
          {loading ? "Entrando…" : "Entrar"}
          {!loading && <ArrowRight aria-hidden size={18} />}
        </Button>
      </form>
      {allowRegistration && <footer className={styles.cardFooter}>
        Precisa de uma conta? <Link href="/register">Criar conta</Link>
      </footer>}
    </section>
  );
}
