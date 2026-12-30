import { Check, Palette, Trophy, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isStageEmoji, stageColors, stageEmojis, type StageAppearance } from "@/lib/stage-appearance";
import type { StageDto } from "@/lib/types";

export function AppearanceButton({ name, value, kind, expanded, disabled, onClick }: {
  name: string;
  value: Partial<StageAppearance>;
  kind?: StageDto["kind"];
  expanded: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" aria-expanded={expanded} disabled={disabled} title="Cor e emoji"
      aria-label={`Cor e emoji de ${name}`} onClick={onClick}
      className="grid size-9 shrink-0 place-items-center rounded-xl border bg-card text-text-2 hover:border-brand-text aria-expanded:ring-2 aria-expanded:ring-ring"
      style={value.color ? { borderColor: value.color, background: `color-mix(in srgb, ${value.color} 12%, var(--bg-raised))` } : undefined}>
      {value.emoji || (kind === "won" ? <Trophy size={16} /> : kind === "lost" ? <XCircle size={16} /> : <Palette size={16} />)}
    </button>
  );
}

export function AppearanceEditor({ value, change, onSave, busy, onCancel }: {
  value: StageAppearance;
  change: (value: StageAppearance) => void;
  onSave?: () => void;
  busy: boolean;
  onCancel: () => void;
}) {
  const invalid = !!value.emoji && !isStageEmoji(value.emoji);
  return (
    <fieldset disabled={busy} className="my-2 min-w-0 basis-full space-y-3 rounded-xl border bg-background p-3 text-xs">
      <div className="flex items-center justify-between">
        <strong>Cor da etapa</strong>
        <button type="button" className="text-brand-text hover:underline" onClick={() => change({ ...value, color: null })}>Cor padrão</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {stageColors.map(([name, color]) => (
          <button type="button" key={color} title={name} aria-label={name} aria-pressed={value.color === color}
            className="grid size-6 place-items-center rounded-full text-white" style={{ backgroundColor: color }}
            onClick={() => change({ ...value, color })}>
            {value.color === color && <Check size={16} strokeWidth={3} />}
          </button>
        ))}
        <input type="color" aria-label="Cor personalizada" title="Cor personalizada" className="size-6 cursor-pointer bg-transparent"
          value={value.color ?? "#059669"} onChange={event => change({ ...value, color: event.target.value })} />
      </div>
      <div className="flex items-center justify-between">
        <strong>Emoji</strong>
        <button type="button" className="text-brand-text hover:underline" onClick={() => change({ ...value, emoji: null })}>Ícone padrão</button>
      </div>
      <div className="flex flex-wrap gap-1">
        {stageEmojis.map(emoji => (
          <button type="button" key={emoji} aria-pressed={value.emoji === emoji}
            className="size-8 rounded-lg border border-transparent text-base hover:bg-subtle aria-pressed:border-brand-text aria-pressed:bg-brand-tint"
            onClick={() => change({ ...value, emoji })}>{emoji}</button>
        ))}
      </div>
      <input aria-label="Emoji personalizado" placeholder="Ou cole um emoji" maxLength={32} aria-invalid={invalid}
        className="h-9 w-full rounded-lg border bg-card px-3 text-sm" value={value.emoji ?? ""}
        onChange={event => change({ ...value, emoji: event.target.value.trim() || null })} />
      {invalid && <p role="alert" className="text-danger-text">Use apenas um emoji.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancelar</Button>
        {onSave && <Button type="button" size="sm" disabled={invalid} onClick={onSave}>{busy ? "Salvando…" : "Aplicar"}</Button>}
      </div>
    </fieldset>
  );
}
