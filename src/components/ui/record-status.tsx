import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  active: "bg-brand-tint text-brand-text",
  attention: "bg-warning-tint text-warning-text",
  neutral: "bg-subtle text-text-2",
};

export function RecordStatus({children,tone="neutral"}:{children:ReactNode;tone?:keyof typeof tones}) {
  return <span className={cn("inline-flex w-fit max-w-full shrink-0 items-center gap-1.5 self-center rounded-full px-2.5 py-1 text-xs font-medium leading-4",tones[tone])}>
    <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden/>{children}
  </span>;
}
