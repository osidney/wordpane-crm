import { finishAutonomy, reserveAutonomy } from "@/server/autonomy/gate";

// Authorize the whole batch before any tool can write, even in a multi-step plan.
export function turnAutonomy(org: string, channel: string, turn: string) {
  const tickets: string[] = [];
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
        if (reservation.ticket) tickets.push(reservation.ticket);
      }
      return null;
    },
    async finish(state: "done" | "failed" | "review") {
      const results = await Promise.allSettled(
        tickets.map((ticket) => finishAutonomy(ticket, state)),
      );
      if (results.some((r) => r.status === "rejected"))
        console.error(
          "[agentes] Não foi possível encerrar a auditoria do turno.",
        );
    },
  };
}
