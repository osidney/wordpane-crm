"use client";
import panel from "@/components/customer-panel.module.css";
import { ListChecks } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NextAction, type ActionLead } from "@/components/pipeline/next-action";
import type { TeamDirectory } from "@/lib/work-queue";

export function ConversationNextAction({ leadId }: { leadId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{
    lead: ActionLead;
    team: TeamDirectory;
  } | null>(null);
  const [notice, setNotice] = useState("");

  async function load() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const r = await fetch(
        "/api/pipeline/leads/" + encodeURIComponent(leadId) + "/next-action",
        { signal: controller.signal, cache: "no-store" },
      );
      if (!r.ok) throw Error();
      const result = await r.json();
      if (!controller.signal.aborted) setData(result);
    } catch {
      if (!controller.signal.aborted)
        setNotice("Não foi possível carregar a próxima ação.");
    }
  }

  useEffect(() => {
    if (!open) return;
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    void load();
    return () => request.current?.abort();
    // The parent keys this component by offer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, leadId]);

  return (
    <>
      <button
        type="button"
        className={panel.offerAction}
        aria-haspopup="dialog"
        onClick={() => {
          setNotice("");
          setData(null);
          setOpen(true);
        }}
      >
        <ListChecks aria-hidden />
        Próxima ação
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className={panel.portal}
            aria-labelledby="proxima-acao-titulo"
            onClose={() => setOpen(false)}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) e.currentTarget.close();
            }}
          >
            <header className={panel.portalHead}>
              <button
                type="button"
                className={panel.portalBack}
                onClick={() => dialog.current?.close()}
              >
                Voltar à conversa
              </button>
              <h2 id="proxima-acao-titulo">Próxima ação</h2>
            </header>
            <div className={panel.portalBody}>
              {data ? (
                <NextAction
                  key={data.lead.nextVersion}
                  inDialog
                  lead={data.lead}
                  team={data.team}
                  onChanged={async (saved) => {
                    if (saved) dialog.current?.close();
                    else await load();
                  }}
                />
              ) : (
                !notice && (
                  <p role="status" className={panel.portalEmpty}>
                    Carregando ação…
                  </p>
                )
              )}
              {notice && (
                <p role="alert" className={panel.portalEmpty}>
                  {notice}
                </p>
              )}
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}