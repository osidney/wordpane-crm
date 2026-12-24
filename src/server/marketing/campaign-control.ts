"use server";
import { getSql } from "@/lib/db";
import { randomUUID } from "node:crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import { marketingOwner } from "./access";
import {
  type Draft,
  networks,
  request,
  lookup,
  denied,
  enabled,
  applyCampaign,
} from "./campaign-adapter";
const drafts = new Map<string, Draft>();
export async function reviewCampaign(
  input: unknown,
): Promise<{ error?: string; ticket?: string; summary?: string }> {
  const s = await marketingOwner(),
    parsed = request.safeParse(input);
  if (
    !s ||
    !enabled() ||
    !parsed.success ||
    !checkRateLimit("marketing:review:" + s.organizationId, {
      max: 20,
      windowMs: 60000,
    }).allowed
  )
    return denied;
  const p = parsed.data;
  const record = await lookup(s.organizationId, p);
  if (!record?.manager_id) return denied;
  const ticket = randomUUID();
  for (const [k, d] of drafts) if (d.expires < Date.now()) drafts.delete(k);
  drafts.set(ticket, {
    org: s.organizationId,
    user: s.userId,
    input: p,
    name: record.campaign_name,
    manager: record.manager_id,
    currency: record.currency,
    expires: Date.now() + 120000,
  });
  const verb =
    p.operation === "active"
      ? "Retomar a campanha"
      : p.operation === "paused"
        ? "Pausar a campanha"
        : "Alterar o orçamento diário para " + record.currency + " " + p.amount;
  return {
    ticket,
    summary:
      verb +
      " · " +
      record.campaign_name +
      " · " +
      networks[p.provider] +
      " · conta " +
      p.account +
      " · campanha " +
      p.campaign,
  };
}
export async function confirmCampaign(
  ticket: string,
  approved: boolean,
): Promise<{ error?: string; message?: string }> {
  const s = await marketingOwner(),
    draft = drafts.get(ticket);
  if (
    !s ||
    !enabled() ||
    approved !== true ||
    !draft ||
    draft.org !== s.organizationId ||
    draft.user !== s.userId ||
    draft.expires <= Date.now()
  )
    return denied;
  drafts.delete(ticket);
  const db = getSql(),
    p = draft.input;
  await db`insert into marketing_campaign_change(organization_id,id,owner_id,provider,account_id,campaign_id,campaign_name,currency,operation,amount)
 values(${draft.org},${ticket},${draft.user},${p.provider},${p.account},${p.campaign},${draft.name},${draft.currency},${p.operation},${p.amount ?? null})`;
  const result = await applyCampaign(draft);
  if (result.message)
    await db`update marketing_campaign_change set outcome='accepted' where organization_id=${draft.org} and id=${ticket}`;
  return result;
}
