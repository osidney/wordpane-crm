import { useEffect, useId, useRef } from "react";

export type CustomerOptions = {
  lastFour: string;
  options: { id: string; label: string }[];
};

export function CustomerPicker({ choice, selected, onSelect, busy }: {
  choice: CustomerOptions;
  selected: string;
  onSelect: (id: string) => void;
  busy: boolean;
}) {
  const name = useId();
  const ref = useRef<HTMLFieldSetElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest" }); }, [choice]);
  return (
    <fieldset ref={ref} disabled={busy} className="my-3 min-w-0 space-y-2 rounded-xl border bg-card p-3 text-sm">
      <legend className="px-1 font-semibold">Vincular cadastro do Asaas</legend>
      <p>Há mais de um cadastro para o documento com final {choice.lastFour}. Escolha qual usar nesta e nas próximas cobranças.</p>
      <div className="max-h-48 space-y-2 overflow-y-auto">
        {choice.options.map(option => (
          <label key={option.id} className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-tint">
            <input type="radio" name={name} checked={selected === option.id} onChange={() => onSelect(option.id)} />
            <span className="min-w-0 break-words">{option.label}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-text-2">O CRM mantém os demais cadastros e o histórico de faturas no Asaas.</p>
    </fieldset>
  );
}
