import { fenceTools } from "@/lib/fence-agent";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { parseBody } from "@/lib/api";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { fenceRoute } from "@/server/clientfence/http";
import { config } from "@/server/clientfence/service";
import { call, portalUrl, FenceError, list } from "@/server/clientfence/api";
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("disable") }),
  z.object({
    action: z.enum(["test", "enable"]),
    baseUrl: z.string().max(512),
    key: z.string().trim().max(4096),
    helpdeskId: z.number().int().positive().nullable().optional(),
    autoTicketDelayMinutes: z.number().int().min(5).max(10080).nullable().optional(),
    resolutionDelayMinutes: z.number().int().min(5).max(120).nullable().optional(),
    saleProducts: z.array(z.number().int().positive()).max(200).optional(),
    agentTools: z.array(z.enum(fenceTools)).max(3).optional(),
    documentField: z
      .string()
      .regex(/^(?:|company_number|company_vat|custom_(?:[1-9]|1\d|20))$/),
  }),
]);
export const GET = fenceRoute(true, async (s, _req: Request) => {
  const c = await config(s.organizationId);
  return Response.json({
    enabled: c?.enabled ?? false,
    baseUrl: c?.baseUrl ?? "",
    helpdeskId: c?.helpdeskId ?? null,
    resolutionDelayMinutes: c?.resolutionDelayMinutes ?? null,
    autoTicketDelayMinutes: c?.autoTicketDelayMinutes ?? null,
    saleProducts: c?.saleProducts ?? [],
    hasKey: !!c,
    agentTools: c?.agentTools ?? [],
    documentField: c?.documentField ?? "",
  });
});
export const POST = fenceRoute(true, async (s, req: Request) => {
  const b = await parseBody(req, input);
  if (!b.ok) return b.response;
  const c = schema.clientfenceConnection,
    org = s.organizationId;
  if (b.data.action === "disable") {
    await getDb()
      .update(c)
      .set({ enabled: false, revision: randomUUID() })
      .where(scoped(c.organizationId, org));
    return Response.json({ enabled: false });
  }
  const { action, key, documentField } = b.data,
    baseUrl = portalUrl(b.data.baseUrl),
    old = await config(org);
  const secret =
    key || (old?.baseUrl === baseUrl ? decryptSecret(old.apiKey) : "");
  if (!secret)
    throw new FenceError("Informe a chave da API para este endereço.");
  const access = { baseUrl, key: secret };
  await call(access, "profile/get", {});
  // A neutral numeric filter tests module permissions without loading a client directory.
  await Promise.all(
    (
      [
        "client/get_list",
        "order/get_list",
        "invoice/get_list",
        "support/ticket_get_list",
      ] as const
    ).map(async (method) =>
      list.parse(await call(access, method, { id: 2147483647, per_page: 1 })),
    ),
  );
  if (action === "enable") {
    const helpdeskId = b.data.helpdeskId === undefined
      ? old?.baseUrl === baseUrl ? old.helpdeskId : null
      : b.data.helpdeskId;
    const autoTicketDelayMinutes = !helpdeskId ? null : b.data.autoTicketDelayMinutes === undefined
      ? old?.baseUrl === baseUrl ? old.autoTicketDelayMinutes : null
      : b.data.autoTicketDelayMinutes;
    const values = {
      baseUrl,
      apiKey: encryptSecret(secret),
      helpdeskId,
      autoTicketDelayMinutes,
      autoTicketSince: autoTicketDelayMinutes === null ? null
        : old?.enabled && old.baseUrl === baseUrl && old.autoTicketSince ? old.autoTicketSince : new Date(),
      resolutionDelayMinutes: !helpdeskId ? null : b.data.resolutionDelayMinutes === undefined
        ? old?.baseUrl === baseUrl ? old.resolutionDelayMinutes : null
        : b.data.resolutionDelayMinutes,
      saleProducts:
        b.data.saleProducts ??
        (old?.baseUrl === baseUrl ? old.saleProducts : []),
      enabled: true,
      documentField,
      agentTools: b.data.agentTools ?? old?.agentTools ?? [],
      revision: randomUUID(),
    };
    await getDb()
      .insert(c)
      .values({ organizationId: org, ...values })
      .onConflictDoUpdate({ target: c.organizationId, set: values });
  }
  return Response.json({ tested: true, enabled: action === "enable" });
});
