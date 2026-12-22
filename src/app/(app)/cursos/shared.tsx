import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { formFieldClass } from "@/components/ui/form-field";
import type { AdminData, AdminAction } from "@/lib/academy";
export type Props = {
  data: AdminData;
  mutate: (body: AdminAction) => Promise<AdminData | null>;
};
export const field = formFieldClass + " mt-1 block font-normal";
export const stack = "grid min-w-0 grid-cols-1 content-start gap-4";
export const split =
  "grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-start";
export const row = "flex min-w-0 flex-wrap items-center justify-between gap-2";
export const muted = "text-sm text-text-2";
export function Panel({
  title,
  icon: Icon,
  children,
  action,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section
      className={stack + " rounded-2xl border bg-card p-4 shadow-sm md:p-5"}
    >
      <div className={row}>
        <h2 className="flex items-center gap-2 text-base font-bold">
          <span className="rounded-xl bg-brand-tint p-2 text-brand-text">
            <Icon size={18} />
          </span>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export const date = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
