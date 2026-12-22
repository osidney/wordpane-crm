import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { customerList, customerReport } from "@/server/intelligence/customer";

const query = z.object({
  contact: z.string().trim().min(1).max(160).optional(),
  q: z.string().trim().max(160).default(""),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});
export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Apenas o proprietário pode consultar a inteligência comercial.",
    );
  const params = query.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!params.success) return apiError(422, "invalid", "Revise a busca.");
  const { contact, q, offset } = params.data;
  const data = contact
    ? await customerReport(s, contact)
    : await customerList(s, q, offset);
  return data
    ? Response.json(data, { headers: { "Cache-Control": "private, no-store" } })
    : apiError(404, "missing", "Contato indisponível.");
});
