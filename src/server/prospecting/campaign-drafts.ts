import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { draftCampaign, emptySegment } from "@/lib/wa-campaign";
import { senders } from "@/server/campaigns/service";
import { OutreachError, resolveProspectRecipient } from "./recipient";

const target = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("new"),
      name: z.string().trim().min(1).max(100),
      sender: z.string().min(1).max(160),
    })
    .strict(),
  z
    .object({
      kind: z.literal("draft"),
      id: z.uuid(),
      revision: z.string().regex(/^[a-f0-9]{32}$/),
    })
    .strict(),
]);
export const selection = z
  .object({
    requestId: z.uuid(),
    companyIds: z.array(z.uuid()).min(1).max(100),
    target,
  })
  .strict();
type Skipped = { companyId: string; reason: string };
type Result = {
  id: string;
  name: string;
  added: number;
  total: number;
  skipped: Skipped[];
};

export class SelectionError extends Error {
  constructor(
    public status: number,
    message: string,
    public skipped: Skipped[] = [],
  ) {
    super(message);
  }
}

export async function campaignOptions(org: string) {
  const sql = getSql();
  const [connections, drafts] = await Promise.all([
    senders(org),
    sql`select id,name,spec->>'sender' sender,md5(spec::text) revision from wa_campaign
      where organization_id=${org} and state='draft' and jsonb_typeof(spec->'contactIds')='array'
      and spec->'filters'=${JSON.stringify(emptySegment)}::text::jsonb order by created_at desc,id`,
  ]);
  const available = new Set(connections.map((c) => c.id));
  return {
    senders: connections,
    drafts: drafts.filter((d) => available.has(d.sender)),
  };
}

export async function includeProspects(
  org: string,
  input: z.infer<typeof selection>,
): Promise<Result> {
  const sql = getSql();
  const connections = await senders(org);
  const ids = [...new Set(input.companyIds)].sort();
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([input.target, ids]))
    .digest("hex");
  return sql.begin(async (tx) => {
    // A mesma chave pode chegar de duas abas antes de o recibo ser inserido.
    await tx`select pg_advisory_xact_lock(hashtextextended(${org + ":campaign-draft:" + input.requestId},0))`;
    const [receipt] =
      await tx`select fingerprint,result from prospect_campaign_receipt where organization_id=${org} and request_id=${input.requestId}`;
    if (receipt) {
      if (receipt.fingerprint !== fingerprint)
        throw new SelectionError(
          409,
          "A chave desta operação já foi usada com outra seleção.",
        );
      return receipt.result as Result;
    }
    const modules =
      await tx`select module from settings_module where organization_id=${org} and module in ('prospecting','campaigns') for share`;
    if (modules.length !== 2)
      throw new SelectionError(
        403,
        "Ative os módulos de Prospecção e Campanhas.",
      );
    let id: string,
      name: string,
      sender: string,
      existingIds: string[] = [];
    if (input.target.kind === "draft") {
      const [draft] =
        await tx`select id,name,spec,md5(spec::text) revision from wa_campaign
        where organization_id=${org} and id=${input.target.id} and state='draft' and jsonb_typeof(spec->'contactIds')='array'
        and spec->'filters'=${JSON.stringify(emptySegment)}::text::jsonb for update`;
      if (!draft || draft.revision !== input.target.revision)
        throw new SelectionError(
          409,
          "O rascunho mudou. Atualize a seleção de campanhas.",
        );
      const saved = draftCampaign.safeParse(draft.spec);
      if (!saved.success || !saved.data.contactIds)
        throw new SelectionError(
          409,
          "Confira o público deste rascunho em Campanhas.",
        );
      id = draft.id;
      name = draft.name;
      sender = saved.data.sender;
      existingIds = saved.data.contactIds;
    } else {
      id = randomUUID();
      name = input.target.name;
      sender = input.target.sender;
    }
    if (!connections.some((c) => c.id === sender))
      throw new SelectionError(422, "A conexão selecionada está indisponível.");
    const audience = new Set(existingIds);
    const existingPhones = existingIds.length
      ? await tx`select distinct regexp_replace(phone,'[^0-9]','','g') as phone from contact
      where organization_id=${org} and id=any(${existingIds}::text[]) and phone is not null`
      : [];
    const phones = new Set(existingPhones.map((c) => String(c.phone)));
    const skipped: Skipped[] = [];
    let eligible = 0,
      added = 0;
    for (const companyId of ids) {
      try {
        const recipient = await tx.savepoint((nested) =>
          resolveProspectRecipient(nested, org, companyId, sender),
        );
        eligible++;
        if (audience.has(recipient.id)) {
          skipped.push({
            companyId,
            reason: "Contato já incluído no rascunho.",
          });
        } else if (phones.has(recipient.phone)) {
          skipped.push({
            companyId,
            reason: "Telefone já incluído no rascunho.",
          });
        } else {
          audience.add(recipient.id);
          phones.add(recipient.phone);
          added++;
        }
      } catch (error) {
        if (!(error instanceof OutreachError)) throw error;
        skipped.push({ companyId, reason: error.message });
      }
    }
    if (!eligible)
      throw new SelectionError(
        422,
        skipped.length === 1
          ? skipped[0]!.reason
          : "Nenhuma das empresas selecionadas está apta para esta conexão.",
        skipped,
      );
    const contactIds = [...audience];
    if (input.target.kind === "new") {
      const first =
        sender === "meta"
          ? { kind: "meta", model: "", variables: [] }
          : { kind: "text", body: "", actions: false, booking: false };
      const spec = draftCampaign.parse({
        name,
        sender,
        contactIds,
        filters: emptySegment,
        first,
        follow: null,
        hours: 24,
      });
      await tx`insert into wa_campaign(id,organization_id,name,spec,state)
        values(${id},${org},${name},${JSON.stringify(spec)}::text::jsonb,'draft')`;
    } else if (added) {
      await tx`update wa_campaign set spec=jsonb_set(spec,'{contactIds}',${JSON.stringify(contactIds)}::text::jsonb)
        where organization_id=${org} and id=${id} and state='draft'`;
    }
    const result: Result = {
      id,
      name,
      added,
      total: contactIds.length,
      skipped,
    };
    await tx`insert into prospect_campaign_receipt(organization_id,request_id,fingerprint,result)
      values(${org},${input.requestId},${fingerprint},${JSON.stringify(result)}::text::jsonb)`;
    return result;
  });
}
