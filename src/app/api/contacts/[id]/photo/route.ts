import { withAuth } from "@/lib/api";
import { contactPhoto } from "@/server/contact-photo";

export const GET = withAuth(async (session, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  try {
    const url = await contactPhoto(session.organizationId, id);
    return Response.json({ url }, { headers: { "Cache-Control": url ? "private, max-age=300" : "no-store", Vary: "Cookie" } });
  } catch {
    return Response.json({ url: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
});
