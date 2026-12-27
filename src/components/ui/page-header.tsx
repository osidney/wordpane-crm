import { ActivityBell } from "./activity-bell";
import Link from "next/link";
import { LayoutGrid, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({
  icon: Icon,
  title,
  description,
  actions,
  businessModule,
  className,
  variant = "featured",
}: {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  businessModule?: boolean;
  className?: string;
  variant?: "standard" | "featured";
}) {
  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-between gap-3",
        variant === "featured" && "crm-page-heading",
        className
      )}
    >
      <div className="flex min-w-0 max-w-full items-center gap-3 [overflow-wrap:anywhere]">
        {Icon && (
          <span
            aria-hidden
            className={cn(
              "inline-grid size-10 shrink-0 place-items-center rounded-xl border border-brand-soft bg-brand-tint text-brand-text",
              variant === "featured" && "crm-heading-icon"
            )}
          >
            <Icon className="h-5 w-5" strokeWidth={1.8} />
          </span>
        )}
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="min-w-0 text-xl font-bold tracking-tight text-foreground sm:text-2xl">{title}</h1>
            {businessModule && (
              <Link href="/negocios" prefetch={false} data-business-home
                className="inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-lg bg-brand-tint px-2 text-xs font-semibold text-brand-text hover:underline"
                title="Ver módulos, agenda e registros de clientes">
                <LayoutGrid size={14} aria-hidden />Negócios<ChevronRight size={13} aria-hidden />
              </Link>
            )}
          </div>
          {description && (
            <p className={cn("mt-1 text-sm", variant === "featured" ? "crm-band-muted" : "text-text-2")}>{description}</p>
          )}
        </div>
      </div>
      {(actions || variant === "featured") && (
        <div className={cn("flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:ml-auto sm:justify-end [&>*]:max-w-full [&>*]:min-w-0", variant === "featured" && "crm-band-actions")}>{variant === "featured" && <ActivityBell />}{actions}</div>
      )}
    </header>
  );
}
