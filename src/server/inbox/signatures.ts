import { getSql } from "@/lib/db";
import { models, type Model, type SignatureInfo } from "@/lib/reply-signature";

export async function signatureInfo(
  org: string,
  user: string,
  conversation?: string,
): Promise<SignatureInfo | undefined> {
  const [row] = await getSql()`
    select u.name, o.name as company, coalesce('custom:'||d.custom_id,d.model,case when c.message_signature_enabled then 'name' else 'off' end) as standard,coalesce('custom:'||p.custom_id,p.model,'inherit') as choice,
    (select json_agg(json_build_object('id',t.id,'title',t.title,'body',t.body,'personal',t.owner_id is not null) order by t.title,t.id)
     from reply_signature_template t where t.organization_id=o.id and (t.owner_id is null or (c.id is not null and t.owner_id=u.id))) as templates
    from organization o join member m on m.organization_id=o.id
    join "user" u on u.id=m.user_id
    left join conversation c on c.organization_id=o.id and c.id=${conversation ?? null}
    left join reply_signature_default d on d.organization_id=o.id
    left join reply_signature_choice p on p.organization_id=o.id and p.user_id=u.id and p.conversation_id=c.id
    where o.id=${org} and u.id=${user} and (${conversation ?? null}::text is null or c.id is not null)
  `;
  if (!row) return;
  return {
    name: row.name,
    company: row.company,
    standard: row.standard as Model,
    choice: row.choice,
    templates: row.templates ?? [],
  } as SignatureInfo;
}

import { z } from "zod";
export const modelSchema = z.union([
  z.enum(models),
  z.templateLiteral(["custom:", z.uuid()]),
]);
export const templateFields = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .refine((s) => ![...s].some((c) => c.charCodeAt(0) < 32)),
  body: z
    .string()
    .trim()
    .min(1)
    .max(400)
    .refine(
      (text) =>
        !/[{}]/.test(text.replace(/{{(nome|primeiro_nome|empresa)}}/g, "")) &&
        !text.includes("\0"),
    ),
});
