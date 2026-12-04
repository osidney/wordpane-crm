import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import { acceptProposal, ProposalError } from "@/server/proposals/service";
import { fulfillAcceptedProposal } from "@/server/proposals/fulfillment";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  if (!mismoOrigen(req))
    return apiError(403, "origin", "Origem não autorizada.");
  const input = await parseBody(req, z.object({ confirm: z.literal(true) }));
  if (!input.ok) return input.response;
  try {
    const { org, id } = await acceptProposal((await params).token);
    // A aceitação já está persistida. A fila retoma a emissão ou o envio se o provedor cair.
    await fulfillAcceptedProposal(org, id).catch(() => undefined);
    return Response.json(
      { accepted: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof ProposalError)
      return apiError(e.status, "proposal", e.message);
    return apiError(
      503,
      "unavailable",
      "Não foi possível registrar o aceite. Tente novamente.",
    );
  }
}
