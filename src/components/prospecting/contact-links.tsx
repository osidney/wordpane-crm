"use client";
import Link from "next/link";
import { Radar } from "lucide-react";
import { useData } from "./common";

export function ProspectContactLinks({ contactId }: { contactId: string }) {
  const { data } = useData<{
    items: { id: string; name: string; unit: string | null }[];
  }>("/api/prospecting/contact-links?contact=" + encodeURIComponent(contactId));
  if (!data?.items.length) return null;
  return (
    <div className="my-2 grid gap-1">
      {data.items.map((c) => (
        <Link
          key={c.id}
          href={"/prospeccao?empresa=" + c.id}
          className="flex items-center gap-2 text-sm font-semibold text-brand-text"
        >
          <Radar size={15} aria-hidden />
          {data.items.length === 1
            ? "Ficha de prospecção"
            : [c.name, c.unit].filter(Boolean).join(" · ")}
        </Link>
      ))}
    </div>
  );
}
