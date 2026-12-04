import { parseBody } from "@/lib/api";
import { productInput } from "@/lib/proposals";
import { documentRoute } from "@/server/proposals/http";
import { listProducts, saveProduct } from "@/server/proposals/service";
export const GET = documentRoute(async (s) =>
  Response.json({ products: await listProducts(s.organizationId) }),
);
export const POST = documentRoute(async (s, req) => {
  const input = await parseBody(req, productInput);
  if (!input.ok) return input.response;
  return Response.json(
    { product: await saveProduct(s.organizationId, input.data) },
    { status: 201 },
  );
});
