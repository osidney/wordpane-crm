"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";

/**
 * 026 — Confirmación de borrado. Es irreversible, así que dice con todas sus
 * letras qué se va y qué se queda — y lo dice distinto según la casilla,
 * porque «también el contacto» cambia los números de Resultados y eso no se
 * adivina.
 */
export function DeleteConversationDialog({
  contactName,
  email = false,
  onCancel,
  onConfirm,
}: {
  contactName: string;
  email?: boolean;
  onCancel: () => void;
  /** Devuelve el mensaje de error, o null si se eliminó. */
  onConfirm: (alsoContact: boolean) => Promise<string | null>;
}) {
  const [alsoContact, setAlsoContact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    const problema = await onConfirm(alsoContact);
    // Si salió bien, quien abrió el diálogo ya lo cerró: no hay estado que tocar.
    if (problema) {
      setError(problema);
      setBusy(false);
    }
  }

  return (
    <CrmDialog confirmation="danger"
      title="Excluir conversa"
      icon={Trash2}
      onClose={onCancel}
      busy={busy}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => void confirm()}>
            {busy
              ? "Excluindo…"
              : alsoContact
                ? "Excluir conversa e contato"
                : "Excluir conversa"}
          </Button>
        </>
      }
    >
        <p className="mb-3 text-[13px] leading-relaxed text-text-2">
          {email ? `A conversa com ${contactName} será removida da lista de toda a equipe. As mensagens ficam na caixa de e-mail. Se chegar uma nova mensagem neste assunto, a conversa volta à lista.` : `Serão excluídas as mensagens com ${contactName}, os anexos, a ficha e a memória do agente para esta conversa. Se o contato voltar, o agente começará uma nova conversa.`}
        </p>

        {!email && <label className="flex cursor-pointer items-start gap-2.5 rounded-md border bg-subtle p-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--danger)]"
            checked={alsoContact}
            disabled={busy}
            onChange={(e) => setAlsoContact(e.target.checked)}
          />
          <span className="text-[13px] leading-snug">
            <span className="font-medium">Excluir também o contato e seu lead</span>
            <span className="mt-0.5 block text-xs text-text-3">
              {alsoContact
                ? "As observações, a etapa do funil de vendas e os agendamentos anteriores também serão excluídos dos resultados."
                : "Se deixar desmarcado, o contato manterá as observações, a etapa e os agendamentos."}
            </span>
          </span>
        </label>}

        {!email && <p className="mt-3 text-xs font-medium text-danger-text">Esta ação é permanente.</p>}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-md border border-danger-soft bg-danger-tint p-2.5 text-xs text-danger-text"
          >
            {error}
          </p>
        )}
    </CrmDialog>
  );
}
