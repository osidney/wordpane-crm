"use client";

import panel from "@/components/customer-panel.module.css";
import { ListChecks, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { NextAction, type ActionLead } from "@/components/pipeline/next-action";
import type { TeamDirectory } from "@/lib/work-queue";

export function ConversationNextAction({
  leadId,
  contactName,
}: {
  leadId: string;
  contactName: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const heading = useId();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ lead: ActionLead; team: TeamDirectory } | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setNotice("");

    try {
      const response = await fetch(
        "/api/pipeline/leads/" + encodeURIComponent(leadId) + "/next-action",
        { signal: controller.signal, cache: "no-store" },
      );
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!controller.signal.aborted) setData(result);
    } catch {
      if (!controller.signal.aborted) setNotice("Não foi possível carregar a próxima ação.");
    }
  }, [leadId]);

  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    void load();
    return () => request.current?.abort();
  }, [open, load]);

  return (
    <>
      <button
        type="button"
        className={panel.offerAction}
        aria-haspopup="dialog"
        onClick={() => {
          setData(null);
          setNotice("");
          setOpen(true);
        }}
      >
        <ListChecks aria-hidden />
        Próxima ação
      </button>
      {open && createPortal(
        <dialog
          ref={dialog}
          aria-labelledby={heading}
          onClose={() => setOpen(false)}
          className="m-auto max-h-[88dvh] w-[min(94vw,33rem)] overflow-y-auto rounded-2xl border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40"
        >
          <header className={`${panel.header} crm-panel-heading`}>
            <div className="flex min-w-0 items-center gap-3">
              <span className={panel.headingIcon}><ListChecks size={18} aria-hidden /></span>
              <div className="min-w-0">
                <h2 id={heading} className={panel.heading}>Próxima ação</h2>
                <p className="break-words text-sm text-text-2">{contactName}</p>
              </div>
            </div>
            <button type="button" aria-label="Fechar" className={panel.close} onClick={() => dialog.current?.close()}>
              <X size={17} aria-hidden />
            </button>
          </header>
          {data && (
            <NextAction
              key={data.lead.nextVersion}
              lead={data.lead}
              team={data.team}
              onCancel={() => dialog.current?.close()}
              onChanged={async (saved) => {
                if (saved) dialog.current?.close();
                else await load();
              }}
            />
          )}
          {!data && !notice && <p role="status" className="px-5 py-4 text-sm text-text-2">Carregando ação…</p>}
          {notice && (
            <div className="space-y-3 px-5 py-4">
              <p role="alert" className="text-sm text-danger-text">{notice}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void load()}>Tentar novamente</Button>
            </div>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
