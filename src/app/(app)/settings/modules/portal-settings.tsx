import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { config, pendingWork } from "@/server/clientfence/service";
import { completePortalReview } from "@/server/clientfence/review";
import { FenceSettings } from "@/components/clientfence/settings";
export default async function Page() {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role)) notFound();
  const c = await config(s.organizationId);
  const pending = await pendingWork(s.organizationId);
  return (
    <>
      <FenceSettings
        initial={{
          baseUrl: c?.baseUrl ?? "",
          helpdeskId: c?.helpdeskId ?? null,
          resolutionDelayMinutes: c?.resolutionDelayMinutes ?? null,
          autoTicketDelayMinutes: c?.autoTicketDelayMinutes ?? null,
          saleProducts: c?.saleProducts ?? [],
          hasKey: !!c,
          agentTools: c?.agentTools ?? [],
          enabled: c?.enabled ?? false,
          documentField: c?.documentField ?? "",
        }}
      />
      {pending.length > 0 && (
        <section className="mt-6 max-w-xl">
          <h2 className="font-semibold">Automações a conferir</h2>
          {pending.map((w) => (
            <div key={w.kind + w.id}>
              <a
                className="block py-1 text-sm underline"
                href={
                  "/inbox?conversation=" + encodeURIComponent(w.conversation_id)
                }
              >
                {w.label}
              </a>
              {w.state === "review" && (
                <form action={completePortalReview}>
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="kind" value={w.kind} />
                  <button className="text-sm underline">
                    Marcar como conferido
                  </button>
                </form>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
