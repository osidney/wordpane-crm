"use client";

import styles from "./contact-panel.module.css";
import { ArrowRight, Pencil, CalendarClock, ListChecks, UserRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ConversationDialog } from "./conversation-dialog";
import { Button } from "@/components/ui/button";
import { NextAction, type ActionLead } from "@/components/pipeline/next-action";
import type { TeamDirectory } from "@/lib/work-queue";

export function ConversationNextAction({
  leadId,
  contactName,
  refreshKey,
}: {
  leadId: string;
  contactName: string;
  refreshKey: number;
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
    void load();
    return () => request.current?.abort();
  }, [load, refreshKey]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  const action = data?.lead.nextAction;
  const due = data?.lead.nextDue;
  const owner = data?.team.members.find((member) => member.id === data.lead.nextOwner)?.name;

  return (
    <section className={styles.nextCard} aria-label="Próxima ação">
      <h4 className={styles.sectionTitle}>
        <span className={styles.sectionIcon}><ListChecks size={16} aria-hidden /></span>
        Próxima ação
      </h4>
      {action && (
        <div className={styles.nextSummary}>
          <p>{action}</p>
          {due && (
            <span>
              <CalendarClock size={14} aria-hidden />
              <time dateTime={due}>
                {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(due))}
              </time>
            </span>
          )}
          {owner && <span><UserRound size={14} aria-hidden />{owner}</span>}
        </div>
      )}
      <button
        type="button"
        className={action ? styles.editNext : styles.nextButton}
        title={action ? "Gerenciar próxima ação" : undefined}
        aria-label={action ? "Gerenciar próxima ação" : undefined}
        data-primary={!action && Boolean(data) && !notice}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        {action ? <Pencil size={15} aria-hidden /> : <>
          {data && !notice ? "Definir próxima ação" : "Abrir próxima ação"}
          <ArrowRight size={15} aria-hidden />
        </>}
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
                await load();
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
    </section>
  );
}
