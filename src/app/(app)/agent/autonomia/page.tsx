import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { accounts, published } from "@/server/ai/team-store";
import { businessTimezone } from "@/server/analytics/period";
import { areas, initial, policy, type Area } from "@/lib/autonomy";
import { managers } from "@/lib/management";
import { Panel } from "./panel";
export const dynamic = "force-dynamic";
export default async function Autonomy({
  searchParams,
}: {
  searchParams: Promise<{ area?: string; page?: string }>;
}) {
  const s = await requireSession();
  if (s.role !== "owner" || !canUseModule(s, "agent", true)) notFound();
  const org = s.organizationId,
    db = getSql(),
    q = await searchParams;
  const area =
    q.area && Object.hasOwn(areas, q.area) ? (q.area as Area) : "service";
  const page = Math.max(1, Math.min(100000, parseInt(q.page || "1", 10) || 1));
  const [[row], team, connections, zone, history, [metrics], [finance]] =
    await Promise.all([
      db`select * from autonomy_control where organization_id=${org}`,
      published(org),
      accounts(org),
      businessTimezone(org),
      db`select a.*,u.name as actor,t.conversation_id from autonomy_activity a left join agent_turn t on a.area='service' and a.action='reply' and t.organization_id=a.organization_id and t.id=a.reference left join member m on a.action='settings' and a.organization_id=m.organization_id and a.agent=m.id left join "user" u on u.id=m.user_id where a.organization_id=${org} and a.area in (${area},'global') order by a.created_at desc,a.id desc limit 11 offset ${(page - 1) * 10}`,
      db`select count(*) filter(where status='done') as done,count(*) filter(where status in ('blocked','observed','pending','suggested')) as held,count(*) filter(where status in ('review','failed','reserved')) as attention from autonomy_activity where organization_id=${org} and area=${area} and created_at>=now()-interval '24 hours'`,
      db`select settings->>'company' as budget from agent_finance where organization_id=${org}`,
    ]);
  const agents = Object.fromEntries(
    team.config.agents.map((a) => [a.id, a.name + " · " + a.role]),
  );
  const channels: Record<string, string> =
    area === "management"
      ? managers
      : area === "prospecting"
        ? { research: "Pesquisa", whatsapp: "WhatsApp" }
        : area === "marketing"
          ? { social: "Redes sociais" }
          : Object.fromEntries(
              connections.map((a) => [
                area === "followup" ? a.key : a.id,
                a.name,
              ]),
            );
  const revision = Number(row?.revision ?? 0);
  const rules = policy.parse(row?.policies?.[area] ?? initial);
  const data = {
    area,
    revision,
    rules,
    zone,
    agents,
    channels,
    paused: !!row?.paused,
    page,
    more: history.length > 10,
    budget: Number(finance?.budget || 0) > 0,
    team: team.revision,
    enabled: team.config.enabled,
    ready: team.config.agents.filter(
      (a) => a.enabled && a.knowledge.trim() && a.instructions.trim(),
    ).length,
    linked: connections.filter(
      (c) => c.allowed && team.config.channels[c.id] === "auto",
    ).length,
    metrics: [
      Number(metrics?.done),
      Number(metrics?.held),
      Number(metrics?.attention),
    ],
    history: history.slice(0, 10).map((h) => ({
      id: String(h.id),
      conversation: h.conversation_id
        ? "/inbox?conversation=" + encodeURIComponent(h.conversation_id)
        : "",
      time: new Date(h.created_at).toLocaleString("pt-BR", {
        timeZone: zone,
      }),
      status: String(h.status),
      reason: String(h.reason),
      action: String(h.action),
      agent: String(h.actor || agents[h.agent] || ""),
      channel: channels[h.channel] || "",
      revision: Number(h.revision),
    })),
  };
  return <Panel key={area + "-" + revision + "-" + page} data={data} />;
}
