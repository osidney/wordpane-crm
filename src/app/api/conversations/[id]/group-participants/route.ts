import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { nativeVisibility } from "@/server/access/scope";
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
  const contacts = new Map<string,string>();
  if(roster && canUseModule(session,"contacts",true) && canUseModule(session,"inbox",true)){
    const phones = roster.flatMap(p=>p.aliases.filter(a=>/^\d+@s\.whatsapp\.net$/.test(a)).map(a=>a.split("@")[0]!));
    if(phones.length){
      const pg=getSql();
      const matches=await pg`select p.phone,min(p.id) id from contact p join conversation c on c.contact_id=p.id and c.organization_id=p.organization_id
        where p.organization_id=${org} and p.channel='whatsapp' and p.archived_at is null and not c.is_test
        and p.phone=any(${phones}::text[]) and p.wa_identity !~ '@g[.]us$'
        and crm_contact_connection(p.channel,p.wa_identity)=crm_contact_connection('whatsapp',${identity})
        ${nativeVisibility(pg,session,"c")} group by p.phone having count(distinct p.id)=1`;
      for(const match of matches)contacts.set(match.phone,match.id);
    }
  }
  const people = (roster ?? []).map(person => ({
    ...person, contactId:contacts.get(person.aliases.find(a=>a.endsWith("@s.whatsapp.net"))?.split("@")[0]??""), name: person.name ?? person.aliases.map(alias => names.get(alias)).find(Boolean) ?? null,
  }));
  return Response.json({ people, observed, available: roster !== null });
});
