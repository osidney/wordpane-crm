import { finishAutonomy, reserveAutonomy } from "@/server/autonomy/gate";

type Outcome = Parameters<typeof finishAutonomy>[1];

// Authorize the whole batch before any tool can write, even in a multi-step plan.
export function turnAutonomy(org: string, channel: string, turn: string) {
  const tickets: { action: string; ticket: string }[] = [];
  return {
    async reserve(agent: string, actions: string[]) {
      for (const [i, action] of actions.entries()) {
        const reservation = await reserveAutonomy({
          org,
          area: "service",
          agent,
          action,
          channel,
          reference: i === 0 ? turn : turn + "-" + i,
        });
        if (!reservation.allowed)
          return {
            reason: reservation.reason || "Ação automática indisponível",
            status: "status" in reservation ? reservation.status : "blocked",
          };
        if (reservation.ticket) tickets.push({ action, ticket: reservation.ticket });
      }
      return null;
    },
    async finish(state: Outcome, actions: Partial<Record<string, Outcome>> = {}) {
      const results = await Promise.allSettled(
        tickets.map(({ action, ticket }) => finishAutonomy(ticket, actions[action] ?? state)),
      );
      if (results.some((r) => r.status === "rejected"))
        console.error(
          "[agentes] Não foi possível encerrar a auditoria do turno.",
        );
    },
  };
}
