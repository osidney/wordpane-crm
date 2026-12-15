import { z } from "zod";
import { getSql } from "@/lib/db";
import { apiError, parseBody } from "@/lib/api";
import { documentRoute } from "@/server/proposals/http";
import { canReadConversation } from "@/server/access/scope";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { offer } from "@/lib/agent-offers";
import {
  createOffer,
  readOffers,
  salesContext,
} from "@/server/ai/sales-offers";
const allowed = async (s: SessionContext, id: string) =>
  s.role === "owner" &&
  canUseModule(s, "proposals", true) &&
  canUseModule(s, "pipeline") &&
  canUseModule(s, "inbox") &&
  (await canReadConversation(s, id));
const denied = () =>
  apiError(403, "forbidden", "Sem acesso a esta negociação.");
const thread = z.string().min(1).max(512);
export const GET = documentRoute(async (s, req: Request) => {
  const id = thread.safeParse(
    new URL(req.url).searchParams.get("conversation"),
  );
  if (!id.success || !(await allowed(s, id.data))) return denied();
  return Response.json(await readOffers(s.organizationId, id.data));
});
const body = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("draft"),
    conversation: thread,
    order: offer,
    approve: z.boolean(),
  }),
  z.strictObject({
    op: z.literal("decline"),
    conversation: thread,
    extra: z.uuid(),
  }),
  z.strictObject({
    op: z.literal("link"),
    conversation: thread,
    base: z.uuid(),
    extra: z.uuid(),
    reason: z.string().trim().min(3).max(200),
  }),
  z.strictObject({
    op: z.literal("unlink"),
    conversation: thread,
    base: z.uuid(),
    extra: z.uuid(),
  }),
]);
export const POST = documentRoute(async (s, req: Request) => {
  const parsed = await parseBody(req, body);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data,
    org = s.organizationId,
    id = d.conversation,
    pg = getSql();
  if (!(await allowed(s, id))) return denied();
  if (d.op === "draft")
    return Response.json(
      await createOffer(org, id, s.userId, d.order, d.approve),
    );
  const { products } = await salesContext(org, id);
  const valid = (key: string) =>
    products.some((p) => p.id === key && p.unitCents > 0);
  if (
    !valid(d.extra) ||
    (d.op !== "decline" && (!valid(d.base) || d.base === d.extra))
  )
    return apiError(422, "product", "Confira os produtos selecionados.");
  if (d.op === "decline")
    await pg`insert into agent_declined_extra(organization_id,conversation_id,extra_id) values(${org},${id},${d.extra}) on conflict do nothing`;
  else if (d.op === "link")
    await pg`insert into agent_complement(organization_id,base_id,extra_id,reason) values(${org},${d.base},${d.extra},${d.reason}) on conflict(organization_id,base_id,extra_id) do update set reason=excluded.reason`;
  else
    await pg`delete from agent_complement where organization_id=${org} and base_id=${d.base} and extra_id=${d.extra}`;
  return Response.json(await readOffers(org, id));
});
