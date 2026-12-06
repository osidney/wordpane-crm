import type { LucideIcon } from "lucide-react";
import { CheckCircle2 } from "lucide-react";

export function PopupChoice({label, options, value, onChange, disabled}: {
  label: string;
  options: {label: string; icon: LucideIcon}[];
  value: string;
  onChange: (label: string) => void;
  disabled?: boolean;
}) {
  return <fieldset disabled={disabled} className={`mb-4 grid gap-2 ${options.length === 3 ? "grid-cols-1 min-[460px]:grid-cols-3" : "grid-cols-2"}`}>
    <legend className="mb-2 text-sm font-semibold">{label}</legend>
    {options.map(({label: title, icon: Icon}) => <label key={title}
      className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-medium focus-within:ring-2 focus-within:ring-brand-soft ${value === title ? "border-brand-text bg-brand-tint text-brand-text" : "bg-card hover:bg-subtle"}`}>
      <input className="sr-only" type="radio" name={label} checked={value === title} onChange={() => onChange(title)} />
      <Icon aria-hidden size={17} className="shrink-0" />{title}
      {value === title && <CheckCircle2 aria-hidden size={15} className="ml-auto shrink-0" />}
    </label>)}
  </fieldset>;
}
