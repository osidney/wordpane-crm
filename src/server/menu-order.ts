import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";

export async function readMenuOrder(session: SessionContext): Promise<string[]> {
  const [row] = await getSql()`select menu_order from member where organization_id=${session.organizationId} and user_id=${session.userId}`;
  return row?.menu_order ?? [];
}
