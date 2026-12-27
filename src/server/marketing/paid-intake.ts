import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { graphRequest } from "@/lib/meta/client";
import { FormError } from "@/server/forms/payload";
export const providers = z.enum(["meta", "google", "tiktok", "site"]);
export type Provider = z.infer<typeof providers>;
type Body = Record<string, unknown>;
const object = z.record(z.string(), z.unknown());
export const credsSchema = z.object({
  key: z
    .string()
    .trim()
    .min(16)
    .max(256)
    .regex(/^[!-~]+$/),
  appSecret: z.string().trim().max(300).default(""),
  token: z.string().trim().max(4096).default(""),
});
export type RouteConfig = {
  provider: Provider;
  page: string;
  form: string;
  credentials: z.infer<typeof credsSchema>;
};
export function same(a: string, b: string) {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}
const text = (v: unknown) =>
  typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
const id = (v: unknown) => (text(v) === "0" ? "" : text(v));
const digits = z.string().regex(/^\d{1,40}$/);
const asId = digits.or(z.number().int().safe().positive().transform(String));
export function parseBody(raw: Buffer) {
  // IDs de campanhas podem ultrapassar Number.MAX_SAFE_INTEGER.
  const parsed = JSON.parse(
    raw.toString("utf8"),
    (_key: string, v: unknown, ctx?: { source?: string }) => {
      if (
        typeof v === "number" &&
        !Number.isSafeInteger(v) &&
        Number.isInteger(v)
      ) {
        if (!ctx?.source || !/^\d+$/.test(ctx.source))
          throw new FormError(422, "ID inválido.");
        return ctx.source;
      }
      return v;
    },
  );
  return object.parse(parsed);
}

export function authenticate(
  config: RouteConfig,
  raw: Buffer,
  headers: Headers,
) {
  const { provider, credentials: c } = config;
  const reject = () => {
    throw new FormError(403, "Credencial inválida.");
  };
  if (provider === "meta") {
    const sig =
      "sha256=" + createHmac("sha256", c.appSecret).update(raw).digest("hex");
    if (
      !c.appSecret ||
      !c.token ||
      !same(headers.get("x-hub-signature-256") ?? "", sig)
    )
      reject();
  } else if (
    provider !== "google" &&
    !same(headers.get("authorization") ?? "", "Bearer " + c.key)
  )
    reject();
  const b = parseBody(raw);
  if (provider === "google" && !same(text(b.google_key), c.key)) reject();
  return b;
}
export function metaRefs(body: Body, page: string, form: string) {
  const payload = z
    .object({
      object: z.literal("page"),
      entry: z
        .array(
          z.object({
            id: asId,
            changes: z.array(
              z.object({ field: z.string(), value: z.unknown() }),
            ),
          }),
        )
        .max(100),
    })
    .parse(body);
  const refs = payload.entry.flatMap((e) =>
    e.id !== page
      ? []
      : e.changes.flatMap((change) => {
          if (change.field !== "leadgen") return [];
          const v = z
            .object({
              leadgen_id: asId,
              page_id: asId,
              form_id: asId,
              ad_id: asId.optional(),
            })
            .parse(change.value);
          return v.page_id === page && (!form || v.form_id === form) ? [v] : [];
        }),
  );
  return [...new Map(refs.map((v) => [v.leadgen_id, v])).values()];
}
export async function getMetaLead(
  ref: ReturnType<typeof metaRefs>[number],
  token: string,
) {
  const lead = object.parse(
    await graphRequest<unknown>(
      digits.parse(ref.leadgen_id) +
        "?fields=id,form_id,ad_id,adset_id,campaign_id,is_organic,field_data",
      { token },
    ),
  );
  if (id(lead.id) !== ref.leadgen_id || id(lead.form_id) !== ref.form_id)
    throw new FormError(422, "Referência inválida.");
  return { ...lead, lead_id: ref.leadgen_id, ad_id: lead.ad_id ?? ref.ad_id };
}
function answers(provider: Provider, b: Body): Body {
  if (provider === "site" || provider === "tiktok") return b;
  const rows = provider === "google" ? b.user_column_data : b.field_data;
  return Object.fromEntries(
    z
      .array(object)
      .max(150)
      .parse(rows)
      .map((f) => [
        text(f.column_id ?? f.name).toLowerCase(),
        text(
          f.string_value ?? (Array.isArray(f.values) ? f.values[0] : undefined),
        ),
      ]),
  );
}
export function normalize(provider: Provider, body: Body) {
  const submission = z
    .string()
    .trim()
    .min(1)
    .max(512)
    .parse(id(body.lead_id) || id(body.submission_id));
  const fields = answers(provider, body);
  const source: Record<string, string> = { provider_lead_id: submission };
  const form = id(body.form_id);
  if (form) source.provider_form_id = form.slice(0, 150);
  const sent = provider === "site";
  const campaign = id(body.campaign_id) || id(body.utm_campaign),
    ad = id(body.ad_id) || id(body.creative_id) || id(body.utm_content),
    group = id(body.adset_id) || id(body.adgroup_id) || id(body.ad_group_id);
  const organic = provider === "meta" && body.is_organic === true;
  if (!sent) {
    source.utm_source = provider;
    source.utm_medium = organic ? "organic" : "cpc";
  }
  if (provider === "google" && text(body.gcl_id))
    source.gclid = text(body.gcl_id).slice(0, 512);
  if (!organic) {
    if (campaign) source.utm_campaign = campaign.slice(0, 150);
    if (ad) source.utm_content = ad.slice(0, 150);
    if (group) source.ad_group_id = group.slice(0, 150);
    if (id(body.audience_name))
      source.audience_name = text(body.audience_name).slice(0, 150);
  }
  const name =
    text(fields.full_name) ||
    text(fields.name) ||
    text(fields.nome) ||
    [text(fields.first_name), text(fields.last_name)].filter(Boolean).join(" ");
  const normalized = {
    ...fields,
    name: name || "Lead do formulário",
    phone: text(fields.phone_number) || text(fields.phone),
    email: text(fields.email) || text(fields.work_email),
    gclid: text(body.gcl_id) || text(body.gclid),
  };
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([provider, form, submission]))
    .digest("hex");
  return {
    source,
    request: new Request("https://intake.invalid", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": fingerprint,
      },
      body: JSON.stringify(normalized),
    }),
  };
}
