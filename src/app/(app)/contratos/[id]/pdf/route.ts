import { commerceViewer } from "@/server/commerce/admin";
import { contractFile } from "@/server/commerce/pdf";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const viewer = await commerceViewer();
  if (!viewer) return new Response(null, { status: 404 });
  return contractFile(viewer.organizationId, (await params).id);
}
