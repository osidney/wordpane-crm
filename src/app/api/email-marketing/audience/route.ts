import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { audienceCommand } from "@/lib/email-marketing/audience";
import { hasEmailMarketing, marketingPermissions } from "@/server/email-marketing/access";
import {
  audienceDetail,
  audienceIndex,
  audiencePreview,
  AudienceError,
  saveList,
  setConsent,
} from "@/server/email-marketing/audience";
import { mismoOrigen } from "@/server/oauth/puerta";

const allowed = (s: SessionContext) =>
  canUseModule(s, "contacts") && !needsConversationFilter(s) && hasEmailMarketing(s);
const denied = () => apiError(403, "permission", "Sem permissão para acessar o público das campanhas.");
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
export const GET = withAuth(async (s, _req: Request) =>
  (await allowed(s)) ? json(await audienceIndex(s.organizationId)) : denied(),
);
export const POST = withAuth(async (s, req: Request) => {
  if (!mismoOrigen(req) || !(await allowed(s))) return denied();
  const parsed = await parseBody(req, audienceCommand);
  if (!parsed.ok) return parsed.response;
  const q = parsed.data,
    org = s.organizationId,
    permissions = marketingPermissions(s),
    canEdit = permissions.edit && canUseModule(s, "contacts", true);
  try {
    switch (q.op) {
      case "save":
        if (!(q.id ? permissions.edit : permissions.create)) return denied();
        return json(await saveList(org, s.userId, q));
      case "preview":
        return json(await audiencePreview(org, q));
      case "contact":
        return json(await audienceDetail(org, q.contactId, canEdit, permissions.analyze));
      default:
        if (!canEdit) return denied();
        await setConsent(org, s.userId, q);
        return json(await audienceDetail(org, q.contactId, canEdit, permissions.analyze));
    }
  } catch (e) {
    if (e instanceof AudienceError) return apiError(422, "audience", e.message);
    throw e;
  }
});
