import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { listUazAccounts } from "@/server/uazapi/settings";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { CHANNEL_LABEL } from "@/lib/channels";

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

async function connections(org: string) {
  const [whatsapp, extra] = await Promise.all([listUazAccounts(org),(await extraInboxEnabled(org)) ? listedAccounts(org) : []]);
  const native = [...await enabledChannelsForOrg(org)].filter(channel=>channel!=="whatsapp").map(channel=>({
    key:channel+":principal",name:CHANNEL_LABEL[channel],channel:CHANNEL_LABEL[channel],
  }));
  return [
    ...whatsapp.map(account=>({key:"whatsapp:"+account.key,name:account.name,channel:"WhatsApp · Uazapi"})),
    ...(!whatsapp.some(account=>account.key==="principal") ? [{key:"whatsapp:principal",name:"WhatsApp principal",channel:"WhatsApp"}] : []),
    ...native,
    ...extra.map(account=>({key:"zernio:"+account.accountId,name:account.name,channel:"Zernio · "+account.platform})),
  ];
}

export async function connectionAccessSettings(org: string) {
  const pg=getSql();
  const [accounts,policies,members] = await Promise.all([
    connections(org),
    pg<{key:string;members:string[]}[]>`select a.connection_key as key,array(
      select g.member_id from crm_connection_user g
      where g.organization_id=a.organization_id and g.connection_key=a.connection_key order by g.member_id
    ) members from crm_connection_access a where a.organization_id=${org}`,
    pg<{id:string;name:string;email:string}[]>`select m.id,u.name,u.email from member m
      join "user" u on u.id=m.user_id where m.organization_id=${org} and m.role<>'owner' order by u.name,m.id`,
  ]);
  return { members,accounts:accounts.map(account=>{
    const policy=policies.find(item=>item.key===account.key);
    return {...account,restricted:!!policy,memberIds:policy?.members ?? []};
  }) };
}

export async function saveConnectionAccess(org:string,input:{key:string;restricted:boolean;memberIds:string[]}) {
  if (!(await connections(org)).some(account=>account.key===input.key)) return false;
  const pg=getSql();
  return pg.begin(async tx=>{
    await tx`select pg_advisory_xact_lock(hashtextextended(${org+":"+input.key},0))`;
    if (!input.restricted) {
      await tx`delete from crm_connection_access where organization_id=${org} and connection_key=${input.key}`;
      return true;
    }
    const ids=[...new Set(input.memberIds)];
    const members = ids.length ? await tx<{id:string}[]>`select id from member
      where organization_id=${org} and role<>'owner' and id=any(${tx.array(ids)}::text[]) for key share` : [];
    if (members.length!==ids.length) return false;
    await tx`insert into crm_connection_access(organization_id,connection_key) values(${org},${input.key}) on conflict do nothing`;
    await tx`delete from crm_connection_user where organization_id=${org} and connection_key=${input.key}`;
    if (ids.length) await tx`insert into crm_connection_user(organization_id,connection_key,member_id)
      select ${org},${input.key},m.id from member m where m.organization_id=${org} and m.id=any(${tx.array(ids)}::text[])`;
    return true;
  });
}
