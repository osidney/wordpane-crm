"use client";
import { useEffect, useState } from "react";
import {SessionList} from "./session-list";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { askCrm } from "@/components/ui/ask-crm";
type History = {
  sessions: { id: string; started: string; device: string; current: boolean }[];
  events: { at: string; action: string }[];
};
const when = (date: string) =>
  new Date(date).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
export function MemberActivity({ memberId }: { memberId: string }) {
  const [state, set] = useState<History>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [version, reload] = useState(0);
  const url =
    "/api/settings/team/" + encodeURIComponent(memberId) + "/activity";
  useEffect(() => {
    const c = new AbortController();
    if(!version) set(undefined);
    fail("");
    fetch(url, { signal: c.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const v = await r.json();
        if (!c.signal.aborted) set(v);
      })
      .catch(() => {
        if (!c.signal.aborted)
          fail("Não foi possível consultar esta atividade.");
      });
    return () => c.abort();
  }, [url, version]);
  async function end(id: string, device: string) {
    if (
      !(await askCrm({
        title: "Encerrar sessão?",
        subject: device,
        message:
          "Para continuar neste dispositivo, a pessoa precisará entrar novamente no CRM.",
        tone: "danger",
        confirmLabel: "Encerrar sessão",
      }))
    )
      return;
    wait(true);
    try {
      const r = await fetch(url, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!r.ok) throw Error();
      reload((v) => v + 1);
    } catch {
      fail(
        "Não foi possível encerrar a sessão. Atualize a lista e tente novamente.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className="grid min-w-0 gap-3 border-t pt-4 text-sm">
      <div className="flex items-center justify-between">
        <b>Sessões ativas {state && "· " + state.sessions.length}</b>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => reload((v) => v + 1)}
        >
          Atualizar
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!state && !error && <p role="status">Consultando sessões…</p>}
      {state && <SessionList stamp="Entrada (Brasília)" items={state.sessions.map(t=>({...t,at:t.started}))} action={t=>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>end(t.id,t.device)}><LogOut size={14}/>Encerrar</Button>}/>}
      {state && (
        <details>
          <summary className="cursor-pointer font-semibold">
            Alterações recentes nas configurações
          </summary>
          {!state.events.length && (
            <p className="mt-2 text-text-2">Sem alterações registradas.</p>
          )}
          {state.events.map((e, i) => (
            <div className="mt-2 border-t pt-2" key={i}>
              {e.action}
              <p className="text-xs text-text-2">{when(e.at)}</p>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
