"use client";
import {JourneyButton} from "./marketing/journey-button";
import { providerNames } from "@/lib/marketing";
import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import Link from "next/link";
import { contactMarketing } from "@/server/marketing/actions";
export function MarketingOrigin({ id }: { id: string }) {
  const [record, set] =
    useState<Awaited<ReturnType<typeof contactMarketing>>>(null);
  useEffect(() => {
    let active = true;
    set(null);
    void contactMarketing(id)
      .then((row) => {
        if (active) set(row);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id]);
  if (!record) return null;
  return (
    <div className="grid min-w-0 gap-2"><Link
      href={"/marketing?section=campaigns&provider=" + record.provider}
      className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-3 text-sm"
    >
      <Megaphone size={18} className="shrink-0 text-accent" />
      <span className="min-w-0 break-words">
        <strong>Origem · {providerNames[record.provider]}</strong>
        <br />
        {record.campaign}
        {record.ad && (
          <small className="block text-text-2">Anúncio · {record.ad}</small>
        )}
      </span>
    </Link><JourneyButton contact={id}/></div>
  );
}
