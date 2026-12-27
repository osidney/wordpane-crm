import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageControls } from "@/components/ui/page-controls";
import { cn } from "@/lib/utils";
import type { Ticket } from "./support-feed";

export function SupportStatus({ status }: Pick<Ticket, "status">) {
  const open = status === "open";
  return <span className={cn("inline-flex w-fit items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium",
    open ? "bg-brand-tint text-brand-text" : "bg-secondary text-text-2")}>
    <span className="size-1.5 rounded-full bg-current" aria-hidden />
    {open ? "Aberto" : "Aguardando cliente"}
  </span>;
}

export function SupportPages({ page, total, replies = false, onChange }: {
  page: number; total: number; replies?: boolean; onChange: (next: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / (replies ? 50 : 20)));
  if (pages <= 1 && page === 1) return null;
  const previous = replies ? "Mais recentes" : "Anterior";
  const next = replies ? "Mais antigas" : "Próxima";
  return <div className="shrink-0 border-t bg-card">
    <PageControls page={page} pages={Math.max(pages, page)} label={replies ? "Páginas de respostas" : "Páginas de chamados"}
      previous={<button type="button" title={previous} disabled={page <= 1} onClick={() => onChange(Math.min(page - 1, pages))}>
        <ChevronLeft aria-hidden /><span className="max-sm:sr-only">{previous}</span>
      </button>}
      next={<button type="button" title={next} disabled={page >= pages} onClick={() => onChange(page + 1)}>
        <span className="max-sm:sr-only">{next}</span><ChevronRight aria-hidden />
      </button>} />
  </div>;
}
