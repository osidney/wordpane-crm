import { getSessionOrNull } from "@/lib/auth/session";
import { commerceAdmin } from "@/server/commerce-access";
import { fiscalDocument } from "@/server/fiscal/service";
export async function GET(request: Request) {
  const session = await getSessionOrNull();
  if (!session || !commerceAdmin(session))
    return new Response(null, { status: 404 });
  return fiscalDocument(
    session.organizationId,
    new URL(request.url).searchParams,
    null,
  );
}
