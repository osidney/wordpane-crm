import type { CSSProperties } from "react";
import { Badge } from "@/components/ui/badge";

export function stageTint(color?: string | null): CSSProperties | undefined {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return;
  return {
    backgroundColor: `color-mix(in srgb, ${color} 14%, var(--bg-raised))`,
    borderColor: `color-mix(in srgb, ${color} 45%, var(--border))`,
    color: "var(--text)",
  };
}

export function StageBadge({ name, color, className, fallbackDot }: {
  name: string;
  color?: string | null;
  className?: string;
  fallbackDot?: string;
}) {
  const tint = stageTint(color);
  const dot = tint ? color : fallbackDot;
  return (
    <Badge variant="secondary" title={name} style={tint}
      className={`min-w-0 max-w-full gap-1.5 rounded-md px-2 py-0.5 align-middle font-semibold ${className ?? ""}`}>
      {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full ring-1 ring-foreground/15" style={{ backgroundColor: dot }} />}
      <span className="truncate">{name}</span>
    </Badge>
  );
}
