import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";

export async function connectionAllowed(session: SessionContext, key: string) {
  if (session.role === "owner") return true;
  const [row] = await getSql()`select crm_can_use_connection(${session.organizationId},${key},m.id) allowed
    from member m where m.organization_id=${session.organizationId} and m.user_id=${session.userId}`;
  return row?.allowed === true;
}

export async function allowedConnections<T>(session: SessionContext, accounts: readonly T[], key: (account:T)=>string) {
  if (!accounts.length || session.role === "owner") return [...accounts];
  const pg = getSql();
  const rows = await pg<{ connection: string }[]>`select distinct account.connection from unnest(${pg.array(accounts.map(key))}::text[]) account(connection)
    join member m on m.organization_id=${session.organizationId} and m.user_id=${session.userId}
    where crm_can_use_connection(m.organization_id,account.connection,m.id)`;
  const allowed = new Set(rows.map(row=>row.connection));
  return accounts.filter(account=>allowed.has(key(account)));
}
