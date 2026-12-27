import { prepareWameWebhook } from "@/server/wame/inbound";
import { recibirEvento } from "@/server/webhooks/recibir";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const event = await prepareWameWebhook(req, token);
  if (event instanceof Response) return event;
  // A fila recebe apenas os campos permitidos, inclusive para a deduplicação.
  return recibirEvento("wame", event, JSON.stringify(event), "WAME");
}
