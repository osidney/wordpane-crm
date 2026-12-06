"use client";

import { CircleDollarSign } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useState } from "react";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PriorityPicker } from "./priority-picker";
import type { PriorityValue } from "@/lib/types";

/**
 * Monto y prioridad de un trato: los dos datos que el dueño ajusta desde el
 * tablero sin abrir nada más.
 *
 * Acepta lo que el dueño escriba —"12,500", "$12 500.50"— porque nadie teclea
 * centavos, y guarda centavos enteros. Vacío BORRA el monto: un trato sin
 * número no vale cero, simplemente no se sabe, y esa diferencia se nota en el
 * total de la columna.
 */
export function AmountDialog({
  leadName,
  currency,
  amountCents,
  priority,
  onPriorityChange,
  onCancel,
  onSave,
}: {
  leadName: string;
  currency: string;
  amountCents: number | null;
  priority: PriorityValue | null;
  /** Se guarda al instante: es un clic, no un formulario. */
  onPriorityChange: (value: PriorityValue | null) => void;
  onCancel: () => void;
  onSave: (cents: number | null) => void;
}) {
  const [texto, setTexto] = useState(
    amountCents === null ? "" : (amountCents / 100).toFixed(2).replace(".", ",")
  );
  const parsed = texto.trim() ? parseMoneyToCents(texto) : null;
  const invalido = texto.trim().length > 0 && parsed === null;

  return (
    <CrmDialog
      title="Valor e prioridade"
      description={leadName}
      icon={CircleDollarSign}
      onClose={onCancel}
      footer={
        <>
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button disabled={invalido} onClick={() => onSave(parsed)}>
            Salvar
          </Button>
        </>
      }
    >
      <label className="block text-sm font-medium" htmlFor="monto">
        Valor da negociação ({currency})
      </label>
      <Input
        id="monto"
        value={texto}
        inputMode="decimal"
        autoFocus
        onChange={(e) => setTexto(e.target.value)}
        placeholder="12.500,00"
        className="mt-1"
      />
      {invalido ? (
        <p className="mt-1 text-xs text-danger-text">
          Digite um valor como 12500 ou 12.500,00.
        </p>
      ) : (
        <p className="mt-1 text-xs text-text-3">
          {parsed === null
            ? "Deixe em branco para remover o valor."
            : `Valor a salvar: ${formatMoneyCents(parsed, currency)}`}
        </p>
      )}

      <div className="mt-4">
        <p className="text-xs font-medium">Prioridade</p>
        <div className="mt-1.5">
          <PriorityPicker value={priority} onChange={onPriorityChange} />
        </div>
      </div>
    </CrmDialog>
  );
}
