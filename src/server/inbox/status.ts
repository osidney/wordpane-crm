import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { describeSendError } from "@/lib/meta/send-errors";
import { publish } from "@/server/events/bus";
import type { WebhookStatus } from "@/server/inbox/webhook";

/** Orden monotónico de estados: nunca degradar (un delivered tardío no pisa read). */
const STATUS_RANK: Record<string, number> = {
  pending: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

type MessageStatus = "pending" | "sent" | "delivered" | "read" | "failed";

export function isUpgrade(current: string, next: string): boolean {
  if (next === "failed") return current !== "failed";
  const c = STATUS_RANK[current];
  const n = STATUS_RANK[next];
  if (c === undefined || n === undefined) return false;
  return n > c;
}

export async function applyStatusUpdate(
  organizationId: string,
  status: WebhookStatus,
  source: "meta" | "wame" = "meta",
): Promise<void> {
  const next = status.status;
  if (typeof status.id !== "string" || status.id.startsWith("wame:") !== (source === "wame")) return;
  if (!Object.hasOwn(STATUS_RANK, next) && next !== "failed") return;
  const allowed = (Object.keys(STATUS_RANK) as MessageStatus[]).filter(current => isUpgrade(current, next));
  if (!allowed.length) return;

  const failure = status.errors?.[0];
  const error =
    next === "failed"
      ? source === "wame" && !failure?.code
        ? "A WAME não conseguiu entregar a mensagem."
        : describeSendError(failure?.code, failure?.message ?? failure?.title)
      : null;

  // Verificar a progressão no próprio UPDATE impede que dois recibos simultâneos
  // sobrescrevam a leitura com uma entrega atrasada ou publiquem eventos repetidos.
  const [msg] = await getDb()
    .update(schema.message)
    .set({ status: next as MessageStatus, error })
    .where(scoped(schema.message.organizationId, organizationId,
      eq(schema.message.waMessageId, status.id),
      eq(schema.message.direction, "out"),
      inArray(schema.message.status, allowed),
    ))
    .returning({ id: schema.message.id, conversationId: schema.message.conversationId });
  if (!msg) return;

  publish(organizationId, {
    type: "message.status",
    data: {
      conversationId: msg.conversationId,
      messageId: msg.id,
      status: next,
      // Sin esto el operador ve el triángulo de fallo pero nunca el motivo.
      error,
    },
  });
}
