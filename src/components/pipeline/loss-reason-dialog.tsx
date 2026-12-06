"use client";

import { CircleX } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useState } from "react";
import { LOSS_REASON_LABEL, type LossReason } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const REASONS = Object.keys(LOSS_REASON_LABEL) as LossReason[];

/**
 * Motivo de pérdida. Se pide al ENTRAR a la etapa perdida y es
 * obligatorio: sin él el trato no se marca como perdido, ni aquí ni en la API,
 * ni en la base (hay un CHECK). Es la métrica que dice qué cambiar en la oferta
 * o en el anuncio, y solo se puede capturar en el momento en que se sabe.
 */
export function LossReasonDialog({
  leadName,
  onCancel,
  onConfirm,
}: {
  leadName: string;
  onCancel: () => void;
  onConfirm: (reason: LossReason, note: string) => void;
}) {
  const [reason, setReason] = useState<LossReason | null>(null);
  const [note, setNote] = useState("");

  return (
    <CrmDialog
      title="Motivo da perda"
      description={leadName}
      icon={CircleX}
      onClose={onCancel}
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            disabled={!reason}
            onClick={() => reason && onConfirm(reason, note.trim())}
          >
          Marcar como perdida
        </Button>
      </>
    }
  >
      <p className="mb-4 text-xs text-text-3">
        Selecione o motivo para acompanhar as perdas nos resultados.
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        {REASONS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setReason(r)}
            aria-pressed={reason === r}
            className={
              reason === r
                ? "w-full rounded-md border border-brand bg-brand-tint px-3 py-2 text-left text-sm font-medium"
                : "w-full rounded-md border px-3 py-2 text-left text-sm hover:bg-subtle"
            }
          >
            {LOSS_REASON_LABEL[r]}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-1.5">
        <label className="text-sm font-medium" htmlFor="loss-note">
          Observação (opcional)
        </label>
        <Textarea
          id="loss-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Contratou uma agência local pela metade do preço"
        />
      </div>
    </CrmDialog>
  );
}
