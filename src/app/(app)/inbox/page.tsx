import { showInstagramAutomations } from "@/server/instagram/automation-store";
import { config as wordpaneClientAreaConfig } from "@/server/clientfence/service";
import { conversationBusinessModules } from "@/server/verticals/conversation";
import { shopOrdersEnabled } from "@/server/shop-orders/service";
import { feedbackSettings } from "@/server/feedback/service";
import { verticalActive } from "@/server/verticals/access";
import { canUseModule, hasPermission, hasConversationPolicy, needsConversationFilter } from "@/lib/auth/crm-access";
import { allowedConnections } from "@/server/channels/connection-access";
import { agendaEnabled } from "@/server/agenda/flag";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { teamDirectory } from "@/server/team/directory";
import Link from "next/link";
import { portalEnabled } from "@/server/customer-portal/access";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import { InboxClient } from "@/components/inbox/inbox-client";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { CHANNEL_ORDER } from "@/lib/channels";
import { enabledChannelsForOrg } from "@/server/channels/enabled";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  /**
   * 014 — Qué bandejas existen se decide en el servidor, no mirando los datos.
   * Si se dedujera de las conversaciones cargadas, la marca de canal aparecería
   * y desaparecería sola: una instancia con Instagram encendido pero sin DMs
   * todavía se vería como una instancia de un solo canal, y el primer mensaje
   * repintaría la lista entera.
   */
  const session = await getSessionOrNull();
  const enabled = await enabledChannelsForOrg(session?.organizationId);
  const channels = CHANNEL_ORDER.filter((c) => enabled.has(c));

  // 026 — Eliminar una conversación es de quien administra el negocio. El
  // servidor lo exige en la ruta; esto solo decide si la opción se enseña.
  const otherAccounts = session && await extraInboxEnabled(session.organizationId) && !hasConversationPolicy(session) ? await allowedConnections(session,await listedAccounts(session.organizationId),account=>"zernio:"+account.accountId) : [];
  const customerPortal = !!session && canUseModule(session, "inbox") && !needsConversationFilter(session) && await portalEnabled(session.organizationId);
  const legal = !!session && canUseModule(session,"legal",true) && canUseModule(session,"contacts") && await verticalActive(session.organizationId,"legal");
  const feedback = session && canUseModule(session,"inbox",true) ? Boolean(await feedbackSettings(session.organizationId)) : false;
  const showBusinessRecords = !!session && canUseModule(session,"inbox") && (await conversationBusinessModules(session)).length>0;
  const shopOrders = !!session && canUseModule(session,"inbox") && await shopOrdersEnabled(session.organizationId);
  const wordpaneTickets = !!session && canUseModule(session, "inbox", true) &&
    Boolean((await wordpaneClientAreaConfig(session.organizationId))?.enabled);
  const instagramComments = !!session && channels.includes("instagram") && await showInstagramAutomations(session);
  const inbox = <InboxClient instagramComments={instagramComments} wordpaneTickets={wordpaneTickets} showBusinessRecords={showBusinessRecords} shopOrders={shopOrders} feedback={feedback} legal={legal} customerPortal={customerPortal} canOperateInbox={!!session && canUseModule(session, "inbox", true)} team={session ? await teamDirectory(session.organizationId,session.userId,true) : {members:[],current:""}} agenda={agendaEnabled()} emailAccounts={otherAccounts.filter(a=>isEmailPlatform(a.platform))} channels={channels} canDelete={canConfigure(session?.role) && !!session && canUseModule(session, "inbox", true)} canManageAccess={!!session && hasPermission(session, "managePermissions") && canUseModule(session, "inbox", true)} />;
  if (!otherAccounts.some(a=>!isEmailPlatform(a.platform))) return inbox;
  return <div className="flex h-full min-h-0 flex-col">
    <div className="border-b px-4 py-2 text-sm"><Link className="text-primary" href="/inbox/zernio">Conversas de outras redes · Zernio</Link></div>
    <div className="min-h-0 flex-1">{inbox}</div>
  </div>;
}
