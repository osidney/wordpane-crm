import { receiveCall } from "@/server/ai/agent-calls";
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    return new Response(null, {
      status: await receiveCall((await ctx.params).id, req),
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
