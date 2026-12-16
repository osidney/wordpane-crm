import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { publish } from "@/server/events/bus";

const statuses = ["pending", "sent", "failed", "delivered", "read"] as const;

// Store early receipts until the synchronous send response and the local message meet.
// Serialize concurrent receipts for a given provider id without locking the conversation.
export async function applyUazReceipt(org: string, id: string, state?: string) {
  const rank = state ? statuses.findIndex((s) => s === state) : -1;
  const result = await getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${org}),hashtext(${id}))`,
    );
    if (rank >= 0) {
      await tx.execute(sql`insert into uazapi_receipt(organization_id,message_id,rank) values (${org},${id},${rank})
        on conflict(organization_id,message_id) do update set rank=greatest(uazapi_receipt.rank,excluded.rank)`);
      await tx.execute(
        sql`delete from uazapi_receipt where organization_id=${org} and created_at < now() - interval '1 day'`,
      );
    }
    const [pending] = await tx.execute<{ rank: number }>(
      sql`select rank from uazapi_receipt where organization_id=${org} and message_id=${id}`,
    );
    const next = pending && statuses[pending.rank];
    if (!next) return null;
    const [m] = await tx
      .select()
      .from(schema.message)
      .where(
        and(
          eq(schema.message.organizationId, org),
          eq(schema.message.waMessageId, id),
        ),
      )
      .limit(1);
    if (!m) return "unmatched" as const;
    await tx.execute(
      sql`delete from uazapi_receipt where organization_id=${org} and message_id=${id}`,
    );
    if (m.direction !== "out" || statuses.indexOf(m.status) >= pending.rank)
      return null;
    const error =
      next === "failed" ? "A Uazapi informou falha na entrega." : null;
    await tx
      .update(schema.message)
      .set({ status: next, error })
      .where(
        and(
          eq(schema.message.organizationId, org),
          eq(schema.message.id, m.id),
        ),
      );
    return {
      conversationId: m.conversationId,
      messageId: m.id,
      status: next,
      error,
    };
  });
  if (result === "unmatched") return result;
  if (result) publish(org, { type: "message.status", data: result });
}
