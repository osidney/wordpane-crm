"use client";
import Link from "next/link";
import { Radar } from "lucide-react";
import { useData } from "./common";

export function ProspectContactLinks({ contactId, className }: { contactId: string; className?: string }) {
  const { data } = useData<{
    items: { id: string; name: string; unit: string | null }[];
  }>("/api/prospecting/contact-links?contact=" + encodeURIComponent(contactId));
  if (!data?.items.length) return null;
  return (
    <div className={className ? "contents" : "my-2 grid min-w-0 gap-2"}>
      {data.items.map((c) => (
        <Link
          key={c.id}
          href={"/prospeccao?empresa=" + encodeURIComponent(c.id)}
          className={className ?? "flex w-full min-w-0 items-center justify-center gap-2 rounded-md border bg-secondary px-3 py-2 text-center text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"}
        >
          <Radar size={15} className="shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            {data.items.length === 1
              ? "Ficha de prospecção"
              : [c.name, c.unit].filter(Boolean).join(" · ")}
          </span>
        </Link>
      ))}
    </div>
  );
}
