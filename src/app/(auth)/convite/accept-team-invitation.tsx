"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, CheckCheck, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import s from "@/app/login/login.module.css";

type Invitation = { name: string; email: string; organizationName: string; expiresAt: string };
type State =
  | { kind: "loading" | "unavailable" | "retry" }
  | { kind: "ready"; token: string; invitation: Invitation }
  | { kind: "done"; email: string };

function post(path: "preview" | "accept", body: Record<string, string>, signal?: AbortSignal) {
  return fetch("/api/team-invitations/" + path, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

function PasswordField({ confirm = false, disabled }: { confirm?: boolean; disabled: boolean }) {
  const [visible, setVisible] = useState(false);
  const id = confirm ? "confirmation" : "password";
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className={s.field}>
      <Label htmlFor={id}>{confirm ? "Confirme a senha" : "Crie uma senha"}</Label>
      <div className={s.fieldControl}>
        <LockKeyhole size={18} aria-hidden />
        <Input id={id} name={id} type={visible ? "text" : "password"} autoComplete="new-password"
          className={s.passwordInput} minLength={8} maxLength={128} required disabled={disabled}
          placeholder={confirm ? "Digite a senha novamente" : "Pelo menos 8 caracteres"} />
        <button type="button" className={s.passwordToggle} aria-controls={id}
          aria-label={(visible ? "Ocultar " : "Mostrar ") + (confirm ? "confirmação da senha" : "senha")}
          onClick={() => setVisible(!visible)}>
          <Icon size={18} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function AcceptTeamInvitation() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const token = window.location.hash.slice(1);
    async function load() {
      if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) return setState({ kind: "unavailable" });
      try {
        const res = await post("preview", { token }, signal);
        if (!res.ok) {
          if (!signal.aborted) setState({ kind: res.status === 429 || res.status >= 500 ? "retry" : "unavailable" });
          return;
        }
        const invitation: Invitation = await res.json();
        if (!signal.aborted) setState({ kind: "ready", invitation, token });
      } catch {
        if (!signal.aborted) setState({ kind: "retry" });
      }
    }
    void load();
    function changeLink() {
      controller.abort();
      setError("");
      setState({ kind: "loading" });
      setAttempt(n => n + 1);
    }
    window.addEventListener("hashchange", changeLink);
    return () => {
      controller.abort();
      window.removeEventListener("hashchange", changeLink);
    };
  }, [attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.kind !== "ready" || busy || window.location.hash.slice(1) !== state.token) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim().toLowerCase();
    const password = String(data.get("password") ?? "");
    if (!name) return setError("Informe seu nome.");
    if (password !== data.get("confirmation")) return setError("As senhas precisam ser iguais.");
    setBusy(true);
    setError("");
    try {
      const result = await post("accept", { token: state.token, name, email, password });
      if (window.location.hash.slice(1) !== state.token) return;
      if (result.ok) {
        window.history.replaceState(window.history.state, "", window.location.pathname);
        setState({ kind: "done", email });
      } else if (result.status === 410) {
        setState({ kind: "unavailable" });
      } else {
        const body = await result.json().catch(() => null);
        setError(body?.error?.message || "Não foi possível criar sua conta. Confira os dados e tente novamente.");
      }
    } catch {
      setError("Não foi possível confirmar o cadastro. Confira sua conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  if (state.kind === "loading") return <p role="status" className={s.fieldHint}>Verificando convite…</p>;
  if (state.kind !== "ready") {
    const done = state.kind === "done";
    const retry = state.kind === "retry";
    return (
      <section className={s.card} data-entry="crm">
        <header className={s.cardHeader} role="status">
          {done && <span className={s.cardIcon}><CheckCheck size={23} aria-hidden /></span>}
          <h1>{done ? "Conta criada" : retry ? "Tente novamente" : "Convite indisponível"}</h1>
          <p>{state.kind === "done"
            ? <>Entre no CRM com <strong>{state.email}</strong> e a senha que você acabou de criar.</>
            : retry ? "Não foi possível verificar seu convite. Aguarde um momento e tente de novo."
            : "O link é inválido, expirou, foi revogado ou já foi usado. Se ainda precisa de acesso, peça um novo convite ao responsável pela equipe."}</p>
        </header>
        {retry ? <Button className={s.submit} onClick={() => { setState({ kind: "loading" }); setAttempt(n => n + 1); }}>Tentar novamente</Button>
          : <Link href="/login" className={buttonVariants({ className: s.submit, size: "lg" })}>Entrar no CRM <ArrowRight size={18} aria-hidden /></Link>}
      </section>
    );
  }

  return (
    <section className={s.card} data-entry="crm">
      <header className={s.cardHeader}>
        <span className={s.area}>Convite para a equipe</span>
        <h1>Crie sua conta</h1>
        <p>Você recebeu um convite para a equipe <strong>{state.invitation.organizationName}</strong>. Confira ou edite seus dados e escolha uma senha.</p>
      </header>
      <form key={state.token} className={s.form} onSubmit={submit} aria-busy={busy}>
        <div className={s.field}>
          <Label htmlFor="name">Seu nome</Label>
          <div className={s.fieldControl}>
            <UserRound size={18} aria-hidden />
            <Input id="name" name="name" autoComplete="name" required maxLength={120}
              defaultValue={state.invitation.name} disabled={busy} />
          </div>
        </div>
        <div className={s.field}>
          <Label htmlFor="email">E-mail de acesso</Label>
          <div className={s.fieldControl}>
            <Mail size={18} aria-hidden />
            <Input id="email" type="email" name="email" autoComplete="email" required maxLength={254}
              defaultValue={state.invitation.email} disabled={busy} />
          </div>
        </div>
        <PasswordField disabled={busy} />
        <PasswordField disabled={busy} confirm />
        {error && <p role="alert" className={s.error}>{error}</p>}
        <Button className={s.submit} size="lg" type="submit" disabled={busy}>
          {busy ? "Criando conta…" : "Criar minha conta"} <ArrowRight size={18} aria-hidden />
        </Button>
      </form>
      <footer className={s.cardFooter}>Já tem uma conta? <Link href="/login">Entrar no CRM</Link></footer>
    </section>
  );
}
