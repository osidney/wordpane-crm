import { getSql } from "@/lib/db";
import { subscribe } from "@/server/events/bus";
import { briefing } from "./brief";
import { log } from "./store";
import { scan } from "./engine";
const listeners = new Map<string, () => void>();
const events = new Set<string>();
let busy = false;
export async function tick(refresh = true) {
  if (busy) return;
  busy = true;
  try {
    const db = getSql();
    if (refresh) {
      const live =
        await db`select distinct p.organization_id org from management_policy p join management_space s using(organization_id) where not s.paused and not exists(select 1 from autonomy_control ac where ac.organization_id=p.organization_id and (ac.paused or ac.policies->'management'->>'mode'='off')) and p.next_run is not null and p.settings->>'minutes'='0'`;
      for (const [org, off] of listeners)
        if (!live.some((r) => r.org === org)) {
          off();
          listeners.delete(org);
          events.delete(org);
        }
      for (const { org } of live)
        if (!listeners.has(org))
          listeners.set(
            org,
            subscribe(org, (e) => {
              if (
                [
                  "message.new",
                  "booking.updated",
                  "lead.created",
                  "contact.registration.completed",
                ].includes(e.type)
              )
                events.add(org);
            }),
          );
    }
    const orgs = [...events];
    if (orgs.length) {
      events.clear();
      await db`update management_policy set next_run=now() where organization_id=any(${orgs}::text[]) and settings->>'minutes'='0' and next_run is not null`;
    }
    const due =
      await db`select p.organization_id org,p.member_id member from management_policy p join management_space s using(organization_id) join member m on m.organization_id=p.organization_id and m.id=p.member_id and m.role='owner' and not m.team_invitation_pending where not s.paused and not exists(select 1 from autonomy_control ac where ac.organization_id=p.organization_id and (ac.paused or ac.policies->'management'->>'mode'='off')) and next_run<=now() group by p.organization_id,p.member_id order by min(next_run) limit 10`;
    for (const { org, member } of due) {
      try {
        const areas =
          await db`select manager from management_policy where organization_id=${org} and member_id=${member} and next_run<=now() and settings->>'dailyBrief'='true'`;
        await scan({ org, member }, true);
        for (const { manager } of areas) {
          const [claimed] =
            await db`update management_policy p set last_brief=now() from management_space s where s.organization_id=p.organization_id and not s.paused and p.organization_id=${org} and member_id=${member} and manager=${manager} and next_run is not null and settings->>'dailyBrief'='true' and (last_brief is null or last_brief<now()-interval '24 hours') returning p.manager`;
          if (claimed)
            try {
              await briefing({ org, member }, manager, true);
            } catch {
              await db.begin(async (tx) => {
                await log(
                  tx,
                  { org, member },
                  manager,
                  "Orientação indisponível. Revise o agente, o orçamento e o provedor.",
                );
              });
            }
        }
      } catch {
        await db`update management_policy set next_run=now()+interval '5 minutes' where organization_id=${org} and member_id=${member} and next_run<=now()`;
        console.warn("[gestão] diagnóstico adiado após falha");
      }
    }
  } finally {
    busy = false;
  }
}
export function startManagement() {
  const g = globalThis as typeof globalThis & {
    managementTimer?: ReturnType<typeof setInterval>;
  };
  if (g.managementTimer) return;
  let step = 0;
  const run = () => {
    const refresh = step++ % 6 === 0;
    if (refresh || events.size)
      void tick(refresh).catch(() =>
        console.warn("[gestão] ciclo de análise indisponível"),
      );
  };
  g.managementTimer = setInterval(run, 5000);
  g.managementTimer.unref();
  run();
}
