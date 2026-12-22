"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyAddress({ origin }: { origin: string }) {
  const [status, setStatus] = useState("");
  return <div className="flex flex-wrap items-center gap-2">
    <Button type="button" variant="outline" onClick={async () => {
      try {
        await navigator.clipboard.writeText(origin);
        setStatus("Endereço copiado.");
      } catch {
        setStatus("Selecione e copie o endereço acima.");
      }
    }}><Copy size={16} aria-hidden />Copiar endereço</Button>
    <small role="status">{status}</small>
  </div>;
}

export function RevokeSession({ id, revoke }: { id: string; revoke: (id: string) => Promise<boolean> }) {
  const [state, setState] = useState<"idle" | "confirm" | "busy" | "error">("idle");
  return <div className="flex flex-wrap items-center gap-2">
    {state === "error" && <p className="w-full text-xs text-danger-text" role="alert">Não foi possível encerrar. Atualize a página e tente novamente.</p>}
    {state === "idle" || state === "error"
      ? <Button variant="outline" onClick={() => setState("confirm")}>Encerrar sessão</Button>
      : <>
        <Button variant="ghost" disabled={state === "busy"} onClick={() => setState("idle")}>Cancelar</Button>
        <Button variant="destructive" disabled={state === "busy"} onClick={async () => {
          setState("busy");
          try {
            setState(await revoke(id) ? "idle" : "error");
          } catch {
            setState("error");
          }
        }}>{state === "busy" ? "Encerrando…" : "Confirmar"}</Button>
      </>}
  </div>;
}
