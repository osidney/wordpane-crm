"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "@/lib/auth/client";
import { siguienteSeguro } from "@/lib/oauth-next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginForm({ allowRegistration, canRecover = false }: { allowRegistration: boolean; canRecover?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error: err } = await signIn.email({ email, password });
    setLoading(false);
    if (err) {
      setError(
        err.status === 429
          ? "Muitas tentativas. Aguarde alguns minutos."
          : "E-mail ou senha incorretos."
      );
      return;
    }
    // 069 — Si el login lo pidió el OAuth del MCP, se vuelve a su pantalla de
    // consentimiento (solo rutas propias de `/oauth/`: no es un redireccionador).
    const next = siguienteSeguro(new URLSearchParams(window.location.search).get("next") ?? undefined);
    if (next) {
      window.location.assign(next);
      return;
    }
    router.replace("/meu-dia");
    router.refresh();
  }

  return (
    <section aria-labelledby="login-heading">
      <h1 id="login-heading" className="mb-6 text-3xl font-semibold tracking-tight">Acesse sua conta</h1>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">E-mail</Label>
          <Input
            className="h-12 rounded-xl"
            placeholder="voce@empresa.com.br"
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="password">Senha</Label>
            {canRecover && <Link href="/recuperar-senha" className="text-xs font-medium text-brand-text hover:underline">Esqueci minha senha</Link>}
          </div>
          <Input
            id="password"
            type="password"
            className="h-12 rounded-xl"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="mt-2 h-12 w-full justify-between rounded-xl px-5" size="lg" disabled={loading}>
          {loading ? "Entrando…" : "Entrar"}
          {!loading && <ArrowRight aria-hidden size={16} />}
        </Button>
        {allowRegistration && <p className="text-center text-sm text-muted-foreground">
          Precisa de uma conta?{" "}
          <Link href="/register" className="font-semibold text-brand-ink hover:underline">
            Criar conta
          </Link>
        </p>}
      </form>
    </section>
  );
}
