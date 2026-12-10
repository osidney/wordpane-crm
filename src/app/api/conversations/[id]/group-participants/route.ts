import { apiError, withAuth } from "@/lib/api";
import { isUazGroup, uazAddress, uazKey } from "@/lib/uaz-account";
import { getConversation } from "@/server/inbox/queries";
import { groupRoster, observedGroupNames } from "@/server/uazapi/group-participants";
import { uazCredentials } from "@/server/uazapi/settings";

export const dynamic = "force-dynamic";

export const GET = withAuth(async (session, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const org = session.organizationId;
  const row = await getConversation(org, id);
  const identity = row?.contact.waIdentity;
  if (!identity || row.conversation.channel !== "whatsapp" || row.conversation.isTest || !isUazGroup(identity)) {
    return apiError(404, "not_found", "Grupo não encontrado.");
  }
  const access = await uazCredentials(org, uazKey(identity));
  const [roster, observed] = await Promise.all([
    access?.connected && access.groupsEnabled ? groupRoster(org, access, uazAddress(identity)) : null,
    observedGroupNames(org, id),
  ]);
  const names = new Map(observed.map(item => [item.id, item.name]));
  const people = (roster ?? []).map(person => ({
    ...person, name: person.name ?? person.aliases.map(alias => names.get(alias)).find(Boolean) ?? null,
  }));
  return Response.json({ people, observed, available: roster !== null });
});
