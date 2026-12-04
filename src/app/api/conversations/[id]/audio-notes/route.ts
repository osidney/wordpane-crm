import { withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
export const GET = withAuth(
  async (s, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const notes =
      await getSql()`select n.message_id as id,case when show_transcript then transcript end as transcript,case when show_summary then summary end as summary,state,n.error from audio_note n join message m on m.id=n.message_id and m.organization_id=n.organization_id where n.organization_id=${s.organizationId} and n.conversation_id=${(await ctx.params).id} and m.type<>'revoked'`;
    return Response.json(
      { notes },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  },
);
