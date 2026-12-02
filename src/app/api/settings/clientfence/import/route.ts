import { z } from "zod";
import { parseBody } from "@/lib/api";
import { fenceRoute } from "@/server/clientfence/http";
import { channels, importPortal } from "@/server/clientfence/import";
const input = z.object({
  account: z.string().min(1),
  status: z.enum(["all", "active", "inactive", "suspended", "canceled"]),
  confirm: z
    .object({
      token: z.string().length(64),
      ids: z.array(z.number().int().positive()).min(1),
    })
    .optional(),
});
export const GET = fenceRoute(true, async (s, _req: Request) =>
  Response.json({ channels: await channels(s.organizationId) })
);
export const POST = fenceRoute(true, async (s, req: Request) => {
  const b = await parseBody(req, input);
  if (!b.ok) return b.response;
  return Response.json(
    await importPortal(
      s.organizationId,
      b.data.account,
      b.data.status,
      b.data.confirm
    )
  );
});
