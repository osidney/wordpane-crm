import { parseBody } from "@/lib/api";
import { productInput } from "@/lib/proposals";
import {
  documentRoute,
  requireId,
  type ProposalParams,
} from "@/server/proposals/http";
import { archiveProduct, saveProduct } from "@/server/proposals/service";
export const PATCH = documentRoute(
  async (s, req, { params }: ProposalParams) => {
    const input = await parseBody(req, productInput);
    if (!input.ok) return input.response;
    return Response.json({
      product: await saveProduct(
        s.organizationId,
        input.data,
        requireId((await params).id),
      ),
    });
  },
);
export const DELETE = documentRoute(
  async (s, req, { params }: ProposalParams) => {
    await archiveProduct(s.organizationId, requireId((await params).id));
    return new Response(null, { status: 204 });
  },
);
