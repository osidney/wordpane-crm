import type { LucideIcon } from "lucide-react";
import { CheckCircle2 } from "lucide-react";

export function PopupChoice({label, options, value, onChange, disabled}: {
  label: string;
  options: {label: string; icon: LucideIcon}[];
  value: string;
  onChange: (label: string) => void;
  disabled?: boolean;
}) {
  return <fieldset disabled={disabled} className={`mb-4 grid gap-2 ${options.length === 3 ? "grid-cols-1 min-[680px]:grid-cols-3" : "grid-cols-2"}`}>
    <legend className="mb-2 text-sm font-semibold">{label}</legend>
    {options.map(({label: title, icon: Icon}) => <label key={title}
      className={`grid min-h-11 cursor-pointer grid-cols-[1rem_minmax(0,1fr)_0.875rem] items-center gap-x-[3px] rounded-xl border px-2 py-2 text-sm font-medium leading-tight focus-within:ring-2 focus-within:ring-brand-soft ${value === title ? "border-brand-text bg-brand-tint text-brand-text" : "bg-card hover:bg-subtle"}`}>
      <input className="sr-only" type="radio" name={label} checked={value === title} onChange={() => onChange(title)} />
      <Icon aria-hidden size={16} />
      <span>{title}</span>
      <CheckCircle2 aria-hidden size={14} className={value === title ? undefined : "invisible"} />
    </label>)}
  </fieldset>;
}
