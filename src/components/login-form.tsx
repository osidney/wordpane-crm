"use client";

import { useState } from "react";
import { ArrowRight, Eye, EyeOff, Hash, LockKeyhole, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "@/lib/auth/client";
import { siguienteSeguro } from "@/lib/oauth-next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import styles from "@/app/login/login.module.css";

export default function LoginForm({ heading,welcome,allowRegistration, codeLoginEnabled = false }: {
  heading?:string; welcome?:string; allowRegistration: boolean;
  codeLoginEnabled?: boolean;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<"choose" | "password" | "code">(codeLoginEnabled ? "choose" : "password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function codeRequest(action: "request" | "verify") {
    const response = await fetch("/api/auth/login-code/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action === "verify" ? { email, code } : { email }),
    }).catch(() => null);
    if (!response) throw new Error("Não foi possível conectar. Tente novamente.");
    if (response.status === 429) throw new Error("Muitas tentativas. Aguarde antes de tentar novamente.");
    if (!response.ok) throw new Error(action === "verify" && response.status === 401
      ? "Código inválido ou expirado." : "Não foi possível concluir agora. Tente novamente.");
  }

  async function requestCode() {
    if (loading) return;
    setError(null);
    if (method === "code" && Date.now() < resendAt) {
      setError("Aguarde um minuto antes de pedir outro código.");
      return;
    }
    setLoading(true);
    try {
      await codeRequest("request");
      setResendAt(Date.now() + 60_000);
      setCode("");
      setMethod("code");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível solicitar o código.");
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (method === "choose") {
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      if (submitter?.getAttribute("value") === "password") setMethod("password");
      else await requestCode();
      return;
    }
    setLoading(true);
    try {
      if (method === "code") await codeRequest("verify");
      else {
        const { error: failure } = await signIn.email({ email, password });
        if (failure) {
          setError(failure.status === 429 ? "Muitas tentativas. Aguarde alguns minutos." : "E-mail ou senha incorretos.");
          return;
        }
      }
      const next = siguienteSeguro(new URLSearchParams(window.location.search).get("next") ?? undefined);
      if (next) {
        window.location.assign(next);
        return;
      }
      router.replace("/meu-dia");
      router.refresh();
    } catch (failure) {
      setError(method === "code" && failure instanceof Error
        ? failure.message : "Não foi possível entrar agora. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  function chooseMethod(next: "choose" | "password") {
    setCode("");
    setPassword("");
    setError(null);
    setMethod(next);
  }

  return (
    <section aria-labelledby="login-heading" className={styles.card} data-entry="crm">
      <header className={styles.cardHeader}>
        <span className={styles.area}>Área da equipe</span>
        <div>
          <h1 id="login-heading">{heading || "Boas-vindas de volta"}</h1>
          <p>{method!=="code" && welcome ? welcome : method === "choose" ? "Informe seu e-mail e escolha como entrar no CRM."
            : method === "code" ? "Use o código de seis dígitos para entrar."
              : "Entre para continuar de onde parou."}</p>
        </div>
      </header>
      <form onSubmit={onSubmit} aria-busy={loading} className={styles.form}>
        <div className={styles.field}>
          <div className={styles.labelRow}>
            <Label htmlFor="email">E-mail</Label>
            {method === "code" && <button className={styles.textAction} type="button" disabled={loading}
              onClick={() => chooseMethod("choose")}>Trocar e-mail</button>}
          </div>
          <div className={styles.fieldControl}>
            <Mail size={18} aria-hidden />
            <Input placeholder="voce@empresa.com.br" id="email" type="email" autoComplete="username"
              required readOnly={method === "code"} value={email} onChange={event => setEmail(event.target.value)} />
          </div>
        </div>
        {method === "password" && <div className={styles.field}>
          <div className={styles.labelRow}>
            <Label htmlFor="password">Senha</Label>
            <Link href="/recuperar-senha">Esqueci minha senha</Link>
          </div>
          <div className={styles.fieldControl}>
            <LockKeyhole size={18} aria-hidden />
            <Input id="password" type={visiblePassword ? "text" : "password"} autoComplete="current-password"
              placeholder="Digite sua senha" required value={password} onChange={event => setPassword(event.target.value)}
              className={styles.passwordInput} />
            <button type="button" className={styles.passwordToggle} aria-label={visiblePassword ? "Ocultar senha" : "Mostrar senha"}
              aria-controls="password" onClick={() => setVisiblePassword(value => !value)}>
              {visiblePassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </div>
        </div>}
        {method === "code" && <div className={styles.field}>
          <div className={styles.labelRow}>
            <Label htmlFor="login-code">Código de acesso</Label>
            <button className={styles.textAction} type="button" disabled={loading}
              onClick={() => void requestCode()}>Pedir outro código</button>
          </div>
          <div className={styles.fieldControl}>
            <Hash size={18} aria-hidden />
            <Input id="login-code" type="text" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6}" maxLength={6} required value={code}
              onChange={event => setCode(event.target.value.replace(/[^0-9]/g, ""))}
              aria-describedby="code-help" />
          </div>
          <p id="code-help" className={styles.fieldHint}>Se houver uma conta com esse e-mail, você receberá um código válido por 10 minutos.</p>
        </div>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <Button type="submit" className={styles.submit} size="lg" disabled={loading}>
          {loading ? (method === "choose" ? "Solicitando…" : "Aguarde…")
            : method === "choose" ? "Receber código por e-mail" : "Entrar"}
          {!loading && <ArrowRight aria-hidden size={18} />}
        </Button>
        {method === "choose" && <Button type="submit" value="password" variant="outline" className={styles.alternative}
          disabled={loading}>Entrar com senha</Button>}
        {codeLoginEnabled && method !== "choose" && <button className={styles.textAction} type="button" disabled={loading}
          onClick={() => chooseMethod(method === "code" ? "password" : "choose")}>
          {method === "code" ? "Entrar com senha" : "Usar código por e-mail"}
        </button>}
        {method !== "password" && <Link className={styles.textAction} href="/recuperar-senha">Esqueci minha senha</Link>}
      </form>
      {allowRegistration && <footer className={styles.cardFooter}>
        Precisa de uma conta? <Link href="/register">Criar conta</Link>
      </footer>}
    </section>
  );
}
