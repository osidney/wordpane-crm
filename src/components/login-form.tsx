"use client";

import { useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "@/lib/auth/client";
import { siguienteSeguro } from "@/lib/oauth-next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function LoginForm({ allowRegistration }: { allowRegistration: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [visible, setVisible] = useState(false);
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
    // A la raíz, no a la Bandeja: ahí se decide si toca la guía de inicio
    // (#86) o la Bandeja de siempre.
    router.push("/");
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
          <Label htmlFor="password">Senha</Label>
          <div className="relative">
            <Input
              id="password"
              type={visible ? "text" : "password"}
              className="h-12 rounded-xl pr-12"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="button" aria-label={visible ? "Ocultar senha" : "Mostrar senha"} aria-controls="password"
              onClick={() => setVisible(!visible)}
              className="absolute inset-y-1 right-1 grid w-10 place-items-center rounded-lg text-text-2 hover:bg-subtle focus-visible:ring-2 focus-visible:ring-ring">
              {visible ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
            </button>
          </div>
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
