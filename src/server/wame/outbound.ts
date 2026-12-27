import { WAME_CHANNELS, type WameChannel } from "@/lib/wame";
import { wameKey } from "./instance";

type Receipt = { ok: true; id: string } | { ok: false; uncertain: boolean };
const rejected: Receipt = { ok: false, uncertain: false };
const unknown: Receipt = { ok: false, uncertain: true };

// Nem o erro do fetch (URL privada), nem o corpo da resposta podem ir para o histórico.
export async function sendWameText(key: string, channel: WameChannel, peer: string, text: string): Promise<Receipt> {
  const parsed = wameKey.safeParse(key);
  if (!parsed.success || !WAME_CHANNELS.includes(channel) || !text.trim() ||
      !/^[a-zA-Z0-9_+.~][a-zA-Z0-9_+.~-]{0,255}$/.test(peer)) return rejected;
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return rejected;
  try {
    const response = await fetch(`https://server.wame.api.br/${parsed.data}/message/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ provider: channel, to: peer, text }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return response.status < 500 && response.status !== 408 ? rejected : unknown;
    const body = await response.json();
    if (body?.status >= 400 || body?.error || body?.data?.status === "FAILED") return rejected;
    if (body?.provider && body.provider !== channel) return unknown;
    const receipt = body?.data?.key?.id ?? body?.data?.messages?.[0]?.id ?? body?.messages?.[0]?.id
      ?? body?.data?.message_id ?? body?.data?.id;
    const id = Number.isSafeInteger(receipt) && receipt > 0 ? String(receipt) : receipt;
    if (typeof id !== "string" || !/^[a-zA-Z0-9_.+~:/=-]{1,1024}$/.test(id) ||
        id.includes("://") || id.includes(parsed.data) || id.includes(Buffer.from(parsed.data).toString("base64url"))) return unknown;
    return { ok: true, id };
  } catch {
    return unknown;
  }
}
