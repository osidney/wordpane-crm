import { getSql } from "@/lib/db";
import { listUazAccounts } from "@/server/uazapi/settings";
import { listWameAccounts } from "./wame";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { CHANNEL_LABEL } from "@/lib/channels";

export { allowedConnections, connectionAllowed } from "./connection-policy";

async function connections(org: string) {
  const [whatsapp, extra] = await Promise.all([listUazAccounts(org),(await extraInboxEnabled(org)) ? listedAccounts(org) : []]);
  const [otherChannels, wame] = await Promise.all([enabledChannelsForOrg(org), listWameAccounts(org)]);
  const native = [...otherChannels].filter(channel=>channel!=="whatsapp").map(channel=>({
    key:channel+":principal",name:CHANNEL_LABEL[channel],channel:CHANNEL_LABEL[channel],
  }));
  return [
    ...whatsapp.map(account=>({key:"whatsapp:"+account.key,name:account.name,channel:"WhatsApp · Uazapi"})),
    ...(!whatsapp.some(account=>account.key==="principal") ? [{key:"whatsapp:principal",name:"WhatsApp principal",channel:"WhatsApp"}] : []),
    ...native,
    ...wame.map(({ key, name, channel }) => ({ key, name, channel: CHANNEL_LABEL[channel] + " · WAME" })),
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
    // Um editor aberto antes da mudança de canais precisa rever a seleção.
    await tx`select id from organization where id=${org} for no key update`;
    await tx`select pg_advisory_xact_lock(hashtextextended(${org+":"+input.key},0))`;
    if (!input.restricted) {
      await tx`delete from crm_connection_access where organization_id=${org} and connection_key=${input.key}`;
      await tx`update member set crm_access_revision=crm_access_revision+1 where organization_id=${org} and role<>'owner'`;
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
    await tx`update member set crm_access_revision=crm_access_revision+1 where organization_id=${org} and role<>'owner'`;
    return true;
  });
}
