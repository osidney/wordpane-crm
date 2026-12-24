import Link from "next/link";
import { ClipboardCheck, ChevronRight } from "lucide-react";
import { getSql } from "@/lib/db";
export async function MissionDay({
  org,
  member,
}: {
  org: string;
  member: string;
}) {
  const [r] =
    await getSql()`select count(*)::int as n from ai_mission_decision d join ai_mission m on m.organization_id=d.organization_id and m.id=d.mission_id where d.organization_id=${org} and m.member_id=${member} and d.state='pending'`;
  return r?.n ? (
    <Link
      href="/agent?aba=decisoes"
      className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm font-semibold text-[var(--accent-text)]"
    >
      <ClipboardCheck size={18} />
      Atlas · {r.n === 1 ? "1 decisão aguarda" : r.n + " decisões aguardam"} sua
      revisão
      <ChevronRight className="ml-auto" size={16} />
    </Link>
  ) : null;
}
