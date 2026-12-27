import { allowedConnections, connectionAllowed } from "@/server/channels/connection-access";
import { withAuth } from "@/lib/api";
import { CHANNEL_ORDER, type Channel } from "@/lib/channels";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { listWameAccounts } from "@/server/channels/wame";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { getCredentialsByOrg } from "@/server/whatsapp/credentials";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { getMessengerCredentialsByOrg } from "@/server/messenger/credentials";
import { getTiktokCredentialsByOrg } from "@/server/tiktok/credentials";
import { listUazAccounts } from "@/server/uazapi/settings";
import { accountAccess, extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { accountHealth, fetchZernioAccounts, type ZernioAccount } from "@/server/zernio/cuentas";

export const GET = withAuth(async session => {
  const org=session.organizationId;
  const [enabled, wame] = await Promise.all([enabledChannelsForOrg(org), listWameAccounts(org)]);
  const [wa, uaz, instagram, messenger, tiktok, extra] = await Promise.all([
    getCredentialsByOrg(org), listUazAccounts(org),
    enabled.has("instagram") ? getInstagramCredentialsByOrg(org) : null,
    enabled.has("messenger") ? getMessengerCredentialsByOrg(org) : null,
    enabled.has("tiktok") ? getTiktokCredentialsByOrg(org) : null,
    (await extraInboxEnabled(org)) ? listedAccounts(org) : [],
  ]);
  const connected = new Set<Channel>();
  const visibleNumbers=await allowedConnections(session,uaz,number=>"whatsapp:"+number.key);
  if ((wa?.status==="connected" && await connectionAllowed(session,"whatsapp:principal")) ||
       visibleNumbers.some(account=>account.connected)) connected.add("whatsapp");

  const lookups = new Map<string, Promise<ZernioAccount[]>>();
  function accountsFor(token: string) {
    const cached = lookups.get(token);
    if (cached) return cached;
    const accounts = fetchZernioAccounts(token).catch(() => []);
    lookups.set(token, accounts);
    return accounts;
  }
  const social = { instagram, messenger, tiktok };
  const [mailboxes] = await Promise.all([
    Promise.all(extra.filter(a => isEmailPlatform(a.platform)).map(async a => {
      const access = await connectionAllowed(session,"zernio:"+a.accountId) && await accountAccess(org, a.accountId);
      if (!access) return null;
      const account = (await accountsFor(access.token)).find(row => row._id === a.accountId);
      return account && account.isActive !== false && account.enabled !== false && !account.needsReconnection
        ? a.accountId : null;
    })),
    Promise.all((Object.keys(social) as (keyof typeof social)[]).map(async channel => {
      const credentials = social[channel];
      if (credentials?.status !== "connected" || !await connectionAllowed(session,channel+":principal")) return;
      if (credentials.source === "zernio") {
        const account = (await accountsFor(credentials.token)).find(a => a._id === credentials.accountRef);
        if (accountHealth(account, channel).level !== "ok") return;
      }
      connected.add(channel);
    })),
  ]);
  const instagramDirectory = connected.has("instagram");
  const visibleWame = await allowedConnections(session, wame.filter(account => account.connected), account => account.key);
  for (const account of visibleWame) {
    enabled.add(account.channel);
    connected.add(account.channel);
  }
  const numbers=visibleNumbers.filter(a=>a.connected).map(a=>({key:a.key,name:a.name,uaz:true}));
  if(wa?.status==="connected" && !uaz.some(a=>a.key==="principal") && await connectionAllowed(session,"whatsapp:principal"))
    numbers.push({key:"principal", name:wa.displayPhoneNumber || "WhatsApp oficial",uaz:false});
  return Response.json({instagramDirectory,numbers:enabled.has("whatsapp") ? numbers : [],channels: CHANNEL_ORDER.filter(c => enabled.has(c) && connected.has(c)), mailboxes: mailboxes.filter(Boolean)},
    {headers:{"Cache-Control":"private, no-store"}});
});
