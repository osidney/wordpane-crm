"use client";

import { useState, type ReactNode } from "react";
import {
  ContactRound,
  UsersRound,
  PanelRightClose,
  Plus,
  Tags,
  Trash2,
  Settings2,
  ChevronRight,
} from "lucide-react";
import { RecordLabels, useRecordLinks } from "@/components/record-labels";
import { ContactLabels, LabelChip, useLabels } from "@/components/contact-labels";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { Label } from "@/lib/contact-labels";
import styles from "./contact-panel.module.css";

export function DetailsHeader({ onClose, group = false }: { onClose: () => void; group?: boolean }) {
  const Icon = group ? UsersRound : ContactRound;
  return (
    <header className={styles.header}>
      <h3>
        <Icon size={18} aria-hidden />
        {group ? "Detalhes do grupo" : "Detalhes da conversa"}
      </h3>
      <button type="button" onClick={onClose} aria-label="Ocultar painel" title="Recolher detalhes">
        <PanelRightClose size={17} aria-hidden />
      </button>
    </header>
  );
}

type Scope = "contact" | "conversation";
export function ConversationLabels({
  contactId,
  conversationId,
}: {
  contactId: string;
  conversationId: string;
}) {
  const [scope, setScope] = useState<Scope | null>(null);
  const contact = useLabels();
  const record = useRecordLinks("conversation", [conversationId], true);
  const hasContact = !!contact.labels.length || contact.admin;
  const hasConversation = !!(record?.data.labels.length || record?.data.history.length);
  if (!hasContact && !hasConversation) return null;

  const labels: { scope: Scope; label: Label }[] = [];
  for (const label of contact.labels) {
    if (contact.links[contactId]?.includes(label.id)) labels.push({ scope: "contact", label });
  }
  for (const label of record?.data.labels ?? []) {
    if (record?.links.get(conversationId)?.includes(label.id)) labels.push({ scope: "conversation", label });
  }
  const title = contact.edit || contact.admin || record?.data.edit ? "Gerenciar etiquetas" : "Ver etiquetas";
  const first = hasContact ? "contact" : "conversation";
  return (
    <div className={styles.tags} role="group" aria-label="Etiquetas">
      {labels.slice(0, 3).map(({ scope: target, label }) => {
        const name = (target === "contact" ? "Contato" : "Conversa") + " · " + label.name;
        return (
          <button
            key={target + label.id}
            type="button"
            aria-label={name}
            title={name}
            aria-haspopup="dialog"
            onClick={() => setScope(target)}
          >
            <LabelChip label={label} />
          </button>
        );
      })}
      <button
        type="button"
        className={styles.addTag}
        aria-label={title}
        title={title}
        aria-haspopup="dialog"
        onClick={() => setScope(first)}
      >
        {labels.length > 3 ? (
          "+" + (labels.length - 3)
        ) : labels.length ? (
          <Plus size={14} aria-hidden />
        ) : (
          <>
            <Tags size={14} aria-hidden /> {title}
          </>
        )}
      </button>
      {scope && (
        <CrmDialog title={title} icon={Tags} onClose={() => setScope(null)}>
          {hasConversation && hasContact && (
            <div className={styles.tabs} role="group" aria-label="Onde aplicar as etiquetas">
              <button type="button" aria-pressed={scope === "contact"} onClick={() => setScope("contact")}>
                Contato
              </button>
              <button
                type="button"
                aria-pressed={scope === "conversation"}
                onClick={() => setScope("conversation")}
              >
                Conversa
              </button>
            </div>
          )}
          <div className="mt-3">
            {scope === "conversation" ? (
              <RecordLabels kind="conversation" id={conversationId} defaultOpen />
            ) : (
              <ContactLabels id={contactId} defaultOpen />
            )}
          </div>
        </CrmDialog>
      )}
    </div>
  );
}

export function ConversationActions({
  children,
  manage,
  error,
  onDelete,
}: {
  children: ReactNode;
  manage: ReactNode;
  error?: ReactNode;
  onDelete?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <footer className={styles.actions} aria-label="Ações da conversa">
      <h4>Ações rápidas</h4>
      <div className={styles.quick}>{children}</div>
      {error}
      <button type="button" className={styles.manage} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Settings2 size={16} aria-hidden /> Gerenciar conversa <ChevronRight size={15} aria-hidden />
      </button>
      {open && (
        <CrmDialog title="Gerenciar conversa" icon={Settings2} onClose={() => setOpen(false)} compact>
          <div className={styles.management}>
            {manage}
            {onDelete && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onDelete();
                }}
                className="text-danger-text"
              >
                <Trash2 size={15} aria-hidden /> Excluir conversa…
              </button>
            )}
          </div>
        </CrmDialog>
      )}
    </footer>
  );
}
