import { cn } from "@/lib/utils";

export function BusinessModuleLabel({ className }: { className?: string }) {
  return <span className={cn("inline-flex w-fit items-center whitespace-nowrap rounded-md border border-brand-soft bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand-text", className)}>Negócios</span>;
}
