"use client";
import Link from "next/link";
import { ChevronDown, Megaphone } from "lucide-react";
import { labels } from "@/components/campaigns/types";
import { useData } from "./common";
import s from "./prospecting.module.css";

export function CompanyCampaigns({
  companyId,
  version = 0,
}: {
  companyId: string;
  version?: number;
}) {
  const { data } = useData<{
    items: {
      id: string;
      name: string;
      state: string;
      delivery: string | null;
      replied: string | null;
    }[];
  }>("/api/prospecting/companies/" + companyId + "/campaigns", version);
  if (!data?.items.length) return null;
  return (
    <details className={s.companySection}>
      <summary className={s.companyProfileSummary}>
        <span><Megaphone size={17} aria-hidden /> Campanhas da empresa</span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <div className={s.stack}>
        {data.items.map((c) => (
          <div key={c.id} className={s.row}>
            <Link className={s.link} href={"/campanhas?campanha=" + c.id}>
              {c.name}
            </Link>
            <span className={s.meta}>
              {c.replied
                ? "Respondeu"
                : labels[c.delivery || c.state] || "Em acompanhamento"}
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}
