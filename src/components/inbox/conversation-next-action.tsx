"use client";

import panel from "@/components/customer-panel.module.css";
import { ListChecks } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ConversationDialog } from "./conversation-dialog";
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
        <ConversationDialog
          ref={dialog}
          title="Próxima ação"
          subtitle={contactName}
          icon={ListChecks}
          onClose={() => setOpen(false)}
        >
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
        </ConversationDialog>,
        document.body,
      )}
    </>
  );
}
