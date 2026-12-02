"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signUp } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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

  return (
    <Card className="shadow-md">
      <CardHeader>
        <CardTitle>{installing ? "Configure sua conta de proprietário" : "Criar conta"}</CardTitle>
        <CardDescription>
          {installing ? "Escolha os dados que usará para entrar e administrar o CRM da sua empresa." : "Informe seus dados de acesso."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">Seu nome</Label>
            <Input
              id="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">E-mail</Label>
            <Input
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
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {requiresCode && <div className="space-y-1.5"><Label htmlFor="code">Código de instalação</Label>
            <Input id="code" type="password" autoComplete="off" required value={code} onChange={(e) => setCode(e.target.value)} />
          </div>}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Criando…" : installing ? "Concluir instalação" : "Criar conta"}
          </Button>
          {!installing && <p className="text-center text-sm text-muted-foreground">
            Já tem uma conta?{" "}
            <Link href="/login" className="text-primary hover:underline">
              Entrar
            </Link>
          </p>}
        </form>
      </CardContent>
    </Card>
  );
}
