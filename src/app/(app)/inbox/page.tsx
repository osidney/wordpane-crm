import { showInstagramAutomations } from "@/server/instagram/automation-store";
import { config as wordpaneClientAreaConfig } from "@/server/clientfence/service";
import { conversationBusinessModules } from "@/server/verticals/conversation";
import { shopOrdersEnabled } from "@/server/shop-orders/service";
import { feedbackSettings } from "@/server/feedback/service";
import { verticalActive } from "@/server/verticals/access";
import { canUseModule, hasPermission, hasConversationPolicy, needsConversationFilter } from "@/lib/auth/crm-access";
import { allowedConnections } from "@/server/channels/connection-access";
import { asaasEnabled } from "@/server/asaas/access";
import { agendaEnabled } from "@/server/agenda/flag";

import { teamDirectory } from "@/server/team/directory";

import { portalEnabled } from "@/server/customer-portal/access";
import { extraInboxEnabled, listedAccounts } from "@/server/zernio/inbox-extra";
import {marketingEnabled} from "@/server/marketing/access";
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
  const enabled = await enabledChannelsForOrg(session?.organizationId, { includeWame: true, viewer: session });
  const channels = CHANNEL_ORDER.filter((c) => enabled.has(c));

  // 026 — Eliminar una conversación es de quien administra el negocio. El
  // servidor lo exige en la ruta; esto solo decide si la opción se enseña.
  const otherAccounts = session && await extraInboxEnabled(session.organizationId) && !hasConversationPolicy(session) ? await allowedConnections(session,await listedAccounts(session.organizationId),account=>"zernio:"+account.accountId) : [];
  const customerPortal = !!session && canUseModule(session, "inbox") && !needsConversationFilter(session) && await portalEnabled(session.organizationId);
  const legal = !!session && canUseModule(session,"legal",true) && canUseModule(session,"contacts") && await verticalActive(session.organizationId,"legal");
  const feedback = session && canUseModule(session,"inbox",true) ? Boolean(await feedbackSettings(session.organizationId)) : false;
  const showBusinessRecords = !!session && canUseModule(session,"inbox") && (await conversationBusinessModules(session)).length>0;
  const shopOrders = !!session && canUseModule(session,"inbox") && await shopOrdersEnabled(session.organizationId);
  const food = !!session && canUseModule(session, "inbox") && canUseModule(session, "food") &&
    await verticalActive(session.organizationId, "food");
  const wordpaneTickets = !!session && canUseModule(session, "inbox", true) &&
    Boolean((await wordpaneClientAreaConfig(session.organizationId))?.enabled);
  const instagramComments = !!session && channels.includes("instagram") && await showInstagramAutomations(session);
  const showCommunity = session?.role==="owner" && canUseModule(session,"inbox",true) && canUseModule(session,"marketing",true) && !needsConversationFilter(session) && await marketingEnabled(session.organizationId);
  const inbox = <InboxClient
    showMeeting={agendaEnabled() && !!session && canUseModule(session, "calendar") && canUseModule(session, "inbox")}
    canBill={!!session && asaasEnabled() && canUseModule(session, "finance")}
    canViewProposals={!!session && canUseModule(session, "proposals")}
    canSendProposal={!!session && canConfigure(session.role) && canUseModule(session, "proposals", true)}
    canSendBill={!!session && canUseModule(session, "finance", true)}
    foodHistory={food && !!session && canUseModule(session, "contacts")}
    foodWrite={food && !!session && canUseModule(session, "food", true)}
    showCommunity={showCommunity} instagramComments={instagramComments} wordpaneTickets={wordpaneTickets} showBusinessRecords={showBusinessRecords} shopOrders={shopOrders} food={food} feedback={feedback} legal={legal} customerPortal={customerPortal} canOperateInbox={!!session && canUseModule(session, "inbox", true)} team={session ? await teamDirectory(session.organizationId,session.userId,true,"inbox") : {members:[],current:""}} agenda={agendaEnabled() && !!session && canUseModule(session, "calendar", true)} emailAccounts={otherAccounts} channels={channels} canDelete={canConfigure(session?.role) && !!session && canUseModule(session, "inbox", true)} canManageAccess={!!session && hasPermission(session, "managePermissions") && canUseModule(session, "inbox", true)} />;
  return inbox;
}
