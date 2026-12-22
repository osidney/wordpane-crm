"use client";

import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { changedRelease } from "@/lib/pwa-release";
import { APP_VERSION, BUILD_COMMIT } from "@/lib/version";
import { Button } from "./ui/button";
import { CrmDialog } from "./ui/crm-dialog";

export function PwaUpdate() {
  const [offline, setOffline] = useState(false);
  const [status, setStatus] = useState<
    "watching" | "available" | "confirm" | "later"
  >("watching");
  useEffect(() => {
    if (status !== "watching") return;
    const mode = matchMedia("(display-mode: standalone)");
    let last = 0;
    let stopped = false;
    async function check() {
      if (
        !mode.matches &&
        !(navigator as Navigator & { standalone?: boolean }).standalone
      )
        return;
      if (document.hidden || !navigator.onLine || Date.now() - last < 60000)
        return;
      last = Date.now();
      try {
        const response = await fetch("/api/pwa/version", {
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return;
        const server = await response.json();
        if (!stopped && changedRelease(APP_VERSION, BUILD_COMMIT, server))
          setStatus("available");
      } catch {
        /* Uma falha temporária não deve interromper o atendimento. */
      }
    }
    void check();
    const timer = setInterval(check, 15 * 60 * 1000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, [status]);
  if (status === "watching" || status === "later") return null;
  return (
    <div className="flex shrink-0 items-center gap-2 border-b bg-brand-tint px-3 py-1 text-sm text-brand-text">
      <span role="status" className="flex-1 font-semibold">
        Atualização disponível
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setOffline(!navigator.onLine);
          setStatus("confirm");
        }}
      >
        Atualizar
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Lembrar ao reabrir"
        onClick={() => setStatus("later")}
      >
        <X size={16} />
      </Button>
      {status === "confirm" && (
        <CrmDialog
          compact
          icon={RefreshCw}
          title="Atualizar CRM?"
          onClose={() => setStatus("available")}
          footer={
            <>
              <Button variant="outline" onClick={() => setStatus("later")}>
                Agora não
              </Button>
              <Button
                onClick={() => {
                  if (navigator.onLine) location.reload();
                  else setOffline(true);
                }}
              >
                Recarregar
              </Button>
            </>
          }
        >
          {offline && (
            <p
              role="alert"
              className="mb-2 text-sm font-semibold text-warning-text"
            >
              Sem conexão. Reconecte-se e tente recarregar novamente.
            </p>
          )}
          <p className="text-sm">
            Salve as alterações antes de continuar. Ao recarregar, você pode
            perder textos ainda não salvos.
          </p>
        </CrmDialog>
      )}
    </div>
  );
}
