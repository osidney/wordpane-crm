import { getSql } from "@/lib/db";
import { canUseModule, hasConversationPolicy, hasPermission, needsConversationFilter, type CrmModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { canReadBooking, canReadContact, canReadConversation } from "./scope";

const denied = () => Response.json({ error: { code: "permission", message: "Seu perfil não permite este acesso." } }, { status: 403 });
const missing = () => Response.json({ error: { code: "not_found", message: "Registro não encontrado." } }, { status: 404 });
const apiModules: Record<string, CrmModule> = {
  mailbox: "mailbox",
  conversations: "inbox", inbox: "inbox", zernio: "inbox", templates: "inbox", "quick-replies": "inbox", uazapi: "inbox", media: "inbox",
  labels: "contacts", contacts: "contacts", "contact-lookup": "contacts", "contact-registration": "contacts", pipeline: "pipeline", "sales-tools": "pipeline",
  tasks: "tasks", bookings: "calendar", agenda: "calendar", calendar: "calendar",
  agro: "agro", proposals: "proposals", prospecting: "prospecting", campaigns: "campaigns", "email-marketing": "emailMarketing", asaas: "finance", inter: "finance", "billing-registration": "finance",
  analytics: "results", intelligence: "agent", agent: "agent", kb: "agent", lab: "lab", settings: "settings", onboarding: "settings", seed: "settings",
};

async function bodyOf(req: Request) {
  const body: unknown = await req.clone().json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
}

export async function readableLead(session: SessionContext, id: string) {
  const [row] = await getSql()< { contact: string }[] >`select contact_id as contact from lead
    where id=${id} and organization_id=${session.organizationId}`;
  return !!row && canReadContact(session, row.contact);
}

export async function authorizeCrmRequest(session: SessionContext, req: Request): Promise<Response | undefined> {
  if (session.role === "owner" || !session.access) return;
  const path = new URL(req.url).pathname;
  let resource: string, id: string | undefined, part: string | undefined, extra: string | undefined;
  try {
    [resource = "", id, part, extra] = path.split("/").slice(2).map(decodeURIComponent);
  } catch { return missing(); }
  const scoped = needsConversationFilter(session);
  const configured = !!session.access.policy;
  if (!scoped && !configured) return;
  const write = req.method !== "GET" && req.method !== "HEAD";
  const url = new URL(req.url);

  if ((resource === "app" || resource === "pwa") && id === "push" && !part) return; // A própria rota autoriza a adesão e permite cancelar após perder acesso.
  if (resource === "events" || resource === "profile" || resource === "mentions") return; // Menções validam módulo e registro no próprio serviço.
  if (resource === "uazapi" && id === "catalog") return; // A rota verifica as permissões e a conexão.
  if (path === "/api/settings/reply-signature/templates" && req.method === "POST" && (await bodyOf(req)).personal === true)
    return canUseModule(session, "inbox", true) ? undefined : denied();
  if (resource === "settings" && id === "uazapi" && !write && canUseModule(session,"inbox")) return;
  if (resource === "team-access" || (resource === "settings" && (id === "team-access" || id === "connection-access"))) {
    return hasPermission(session, "managePermissions") ? undefined : denied();
  }
  if (resource === "pipeline" && id === "action-reminders") return; // Cada fonte verifica seu módulo e escopo.
  // O quadro pessoal só grava preferências do próprio membro, sem alterar tarefas.
  if (path === "/api/tasks/workspace" && req.method === "PUT")
    return canUseModule(session, "tasks") ? undefined : denied();
  // A confirmação é restrita às mensagens recebidas pelo próprio membro.
  if (path === "/api/inbox/team" && req.method === "PATCH")
    return canUseModule(session, "inbox") ? undefined : denied();
  if (resource === "calendar" && id === "settings" && !write) {
    return ["calendar", "tasks", "inbox"].some(section => canUseModule(session, section as CrmModule)) ? undefined : denied();
  }
  if (resource === "agent" && id === "brain-status" && !write && scoped)
    return denied(); // Status inclui configuração interna do agente.

  // O público também usa POST para consultar a ficha e simular filtros.
  if (resource === "email-marketing" && id === "audience" && !part && req.method === "POST") {
    const { op } = await bodyOf(req);
    if (op === "contact" || op === "preview") return canUseModule(session, "emailMarketing") ? undefined : denied();
  }
  let section = apiModules[resource];
  if (resource === "contacts" && part === "billing" || resource === "tasks" && id === "charges") section = "finance";
  if (resource === "contacts" && part === "start-conversation") section = "inbox";
  if (resource === "contacts" && part === "restore-funnel") section = "pipeline";
  if (resource === "contacts" && part === "proposals") section = "proposals";
  if (resource === "sales-tools" && (url.searchParams.has("summary") || write)) {
    const body = write ? await bodyOf(req) : {};
    if (!write || body.action === "snooze" || body.action === "dismiss") {
      if (!canUseModule(session, "inbox", write) || (scoped && (url.searchParams.has("account") ||
        !await canReadConversation(session, String(write ? body.conversation ?? "" : url.searchParams.get("summary") ?? ""))))) return denied();
      return;
    }
  }
  if (resource === "contacts" && id === "export" && !hasPermission(session, "exportContacts")) return denied();
  if (resource === "settings" && (!canUseModule(session, "settings", write) || scoped)) return denied();
  if (!section || !canUseModule(session, section, write)) return denied();

  if (resource === "contacts" && !id && write && !canUseModule(session, "pipeline", true)) {
    const body = await bodyOf(req);
    if (body.stageId) return denied();
  }
  if (resource === "campaigns" && write) {
    const { op } = await bodyOf(req);
    if (["launch", "resume", "test"].includes(String(op)) && !hasPermission(session, "launchCampaigns")) return denied();
  }
  if (resource === "asaas" && write) {
    const { action } = await bodyOf(req);
    if (["encerrar", "cancelPayment", "removeDraft"].includes(String(action)) && !hasPermission(session, "cancelBilling")) return denied();
  }
  if (!scoped) return;

  // Caixas externas e consultas agregadas devem ter o próprio escopo antes
  // de serem disponibilizadas a quem usa visibilidade limitada.
  if (resource === "zernio") return hasConversationPolicy(session) ? denied() : undefined;
  if (["contact-registration", "billing-registration", "sales-tools"].includes(resource)) return denied();
  if (resource === "contacts" && id && !["import", "export"].includes(id) && !await canReadContact(session, id)) return missing();
  if (resource === "contacts" && id === "import") return denied();
  if (resource === "conversations" && id && id !== "search-messages") {
    if (!await canReadConversation(session, id)) return missing();
    if (part === "messages" && ["forward", "forward-image"].includes(extra ?? "")) {
      const { sourceMessageId } = await bodyOf(req);
      const [source] = await getSql()< { conversation: string }[] >`select conversation_id as conversation from message
        where organization_id=${session.organizationId} and id=${typeof sourceMessageId === "string" ? sourceMessageId : ""}`;
      if (!source || !await canReadConversation(session, source.conversation)) return missing();
    }
  }
  if (resource === "media") {
    const { memberId, policy } = session.access!;
    const [allowed] = await getSql()`select 1 from message m join conversation c on c.id=m.conversation_id and c.organization_id=m.organization_id
      where m.organization_id=${session.organizationId} and m.media_asset_id=${id ?? ""} and not c.is_test
        and crm_can_read_conversation(c,${memberId},${policy?.scope ?? "all"},${policy?.triage ?? true}) limit 1`;
    if (!allowed) return missing();
  }
  if (resource === "inbox" && ["archive", "assignment"].includes(id ?? "")) {
    const body = await bodyOf(req);
    if (body.email || body.accountId) return hasConversationPolicy(session) ? missing() : undefined;
    if (!await canReadConversation(session, String(body.id ?? body.conversationId ?? ""))) return missing();
    if (id === "assignment" && body.previous == null && body.assignee !== session.access.memberId &&
        !hasPermission(session, "managePermissions")) return denied();
  }
  if ((resource === "pipeline" && id === "leads" && part) || (resource === "tasks" && id === "charges" && part)) {
    if (!await readableLead(session, part)) return missing();
  }
  if (resource === "asaas" && id === "leads" && part && !await readableLead(session, part)) return missing();
  if (resource === "bookings") {
    if (id && !await canReadBooking(session, id)) return missing();
    if (!id && write) {
      const body = await bodyOf(req);
      if (body.kind === "session" && (
        typeof body.contactId !== "string" || !await canReadContact(session, body.contactId) ||
        (typeof body.conversationId === "string" && !await canReadConversation(session, body.conversationId))
      )) return missing();
    }
  }
  if (resource === "agenda" && id === "chat") {
    let conversationId = url.searchParams.get("conversationId");
    if (write && part !== "audio") {
      const body = await bodyOf(req);
      if (req.method === "DELETE") {
        const [job] = await getSql()`select conversation_id from scheduled_chat
          where organization_id=${session.organizationId} and id::text=${String(body.id ?? "")}`;
        conversationId = job?.conversation_id ?? null;
      } else {
        const target = body.target as { conversationId?: string } | undefined;
        conversationId = target?.conversationId ?? null;
      }
    }
    if (typeof conversationId !== "string") return hasConversationPolicy(session) ? missing() : undefined;
    if (!await canReadConversation(session, conversationId)) return missing();
  }
}
