import { eq, getTableColumns, isNotNull, sql } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { z } from "zod";
import { choices, mapping, type Design } from "@/lib/form-studio";
import { FormError, readSubmission } from "./payload";

export async function formsActive(org: string) {
  const [r] =
    await getSql()`select exists(select 1 from settings_module where organization_id=${org} and module='forms') or exists(select 1 from form_hook where organization_id=${org}) as active`;
  return !!r?.active;
}
export async function publicHook(id: string) {
  if (!z.uuid().safeParse(id).success) return;
  const h = schema.formHook;
  const [key] = await getDb()
    .select({ org: h.organizationId })
    .from(h)
    .where(eq(h.id, id));
  if (!key) return;
  const [hook] = await getDb()
    .select({
      ...getTableColumns(h),
      version: sql<number | null>`(select max(v.version) from form_publication v
        where v.organization_id = ${h.organizationId} and v.hook_id = ${h.id})`,
    })
    .from(h)
    .where(
      scoped(h.organizationId, key.org, eq(h.id, id), isNotNull(h.published)),
    );
  return hook;
}
export async function nativeSubmission(req: Request, d: Design) {
  const reader = req.body?.getReader();
  if (
    !reader ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    throw new FormError(415, "Envie o formulário em JSON.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    if ((size += r.value.length) > 65536) {
      await reader.cancel();
      throw new FormError(413, "Formulário muito grande.");
    }
    chunks.push(r.value);
  }
  const raw = z
    .record(z.string(), z.string().trim().max(3000))
    .safeParse(JSON.parse(Buffer.concat(chunks).toString()));
  if (!raw.success || raw.data.trap)
    throw new FormError(422, "Confira as respostas.");
  const values: Record<string, string> = {};
  for (const x of d.fields) {
    const v = x.kind === "hidden" ? x.hint : raw.data[x.id] || "";
    if (
      (x.required && !v) ||
      (v &&
        ((["select", "radio"].includes(x.kind) && !choices(x).includes(v)) ||
          (x.kind === "accept" && v !== "Sim") ||
          (x.kind === "date" && !z.iso.date().safeParse(v).success) ||
          (x.kind === "email" && !z.email().safeParse(v).success) ||
          (x.kind === "phone" &&
            !/^\d{7,15}$/.test(v.replace(/[\s()+.-]/g, "")))))
    )
      throw new FormError(422, "Confira o campo “" + x.label + "”.");
    values[x.id] = v;
  }
  for (const key of [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "ad_group_id",
    "audience_name",
    "gclid",
    "gbraid",
    "wbraid","ttclid","msclkid","li_fat_id","twclid","epik","oppref",
    "fbc",
    "fbclid",
    "page_url",
  ])
    if (raw.data[key]) values[key] = raw.data[key];
  const m = mapping(d);
  if (!m.success) throw new FormError(409, "Formulário indisponível.");
  return readSubmission(
    new Request(req.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    }),
    m.data,
  );
}
