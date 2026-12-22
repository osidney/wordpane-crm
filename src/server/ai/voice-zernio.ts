import { z } from "zod";
import { ZERNIO_BASE } from "@/server/zernio";
const phone = z.string().regex(/^\+[1-9]\d{7,14}$/);
const line = z.object({
  _id: z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/),
  phoneNumber: phone,
  status: z.string(),
  sipTrunkId: z.string().nullish(),
  pstnForwardTo: z.string().nullish(),
  pstnVoiceEnabled: z.boolean().optional(),
});
export const selection = z
  .object({
    key: z.string().regex(/^[0-9a-f]{64}$/),
    id: z.string().regex(/^(?:wa:)?[a-zA-Z0-9_-]{1,120}$/),
    number: phone,
    connector: z.uuid(),
    confirmed: z.literal(true),
  })
  .strict();
export const demo = () =>
  process.env.WORDPANE_LOCAL_SIMULATOR === "1" ||
  process.env.ELEVENLABS_LOCAL_MOCK === "1";
export function forwardTo(n: string) {
  return "sip:" + phone.parse(n) + "@sip.rtc.elevenlabs.io:5061;transport=tls";
}
function headers(token: string) {
  return {
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
  };
}
export async function ownedNumbers(token: string) {
  if (demo()) throw Error();
  const res = await fetch(ZERNIO_BASE + "/phone-numbers?status=active", {
    headers: headers(token),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  if (!res.ok) throw Error();
  const raw = z
    .object({
      numbers: z.array(z.unknown()),
      connected: z.array(z.unknown()).default([]),
    })
    .parse(await res.json());
  const numbers = raw.numbers.flatMap((item) => {
    const p = line.safeParse(item);
    if (!p.success || p.data.status !== "active") return [];
    const n = p.data;
    return [
      {
        id: n._id,
        number: n.phoneNumber,
        mode: n.sipTrunkId
          ? "Tronco SIP"
          : n.pstnVoiceEnabled && n.pstnForwardTo === forwardTo(n.phoneNumber)
            ? "ElevenLabs"
            : n.pstnForwardTo || n.pstnVoiceEnabled
              ? "Rota existente"
              : "Disponível",
      },
    ];
  });
  return numbers.concat(
    raw.connected.flatMap((item) => {
      const p = z
        .object({
          accountId: line.shape._id,
          phoneNumber: phone,
          callingEnabled: z.boolean(),
        })
        .safeParse(item);
      return p.success
        ? [
            {
              id: "wa:" + p.data.accountId,
              number: p.data.phoneNumber,
              mode: p.data.callingEnabled ? "Rota existente" : "Disponível",
            },
          ]
        : [];
    }),
  );
}
async function waConfig(token: string, accountId: string) {
  const res = await fetch(
    ZERNIO_BASE + "/whatsapp/calling?accountId=" + accountId,
    {
      headers: headers(token),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    },
  );
  if (!res.ok) throw Error();
  return z
    .object({
      phoneNumberDocId: line.shape._id,
      phoneNumber: phone,
      callingEnabled: z.boolean(),
      forwardTo: z.string().nullish(),
      recordingEnabled: z.boolean(),
      sipAuthPasswordConfigured: z.boolean().optional(),
    })
    .parse(await res.json());
}
export async function enableForward(
  token: string,
  elevenKey: string,
  agentId: string,
  cmd: z.infer<typeof selection>,
) {
  if (demo() || process.env.CRM_ZERNIO_VOICE !== "1") return "blocked";
  const target = selection.parse(cmd);
  const lines = await ownedNumbers(token);
  if (
    !lines.some(
      (l) =>
        l.id === target.id &&
        l.number === target.number &&
        l.mode === "Disponível",
    )
  )
    return "stale";
  const agents = await fetch(
    "https://api.elevenlabs.io/v1/convai/phone-numbers",
    {
      headers: { "xi-api-key": elevenKey },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    },
  );
  if (!agents.ok) return "check";
  const matches = z
    .array(
      z.object({
        phone_number: z.string(),
        provider: z.string(),
        assigned_agent: z.object({ agent_id: z.string() }).nullish(),
        inbound_trunk: z.unknown(),
        supports_inbound: z.boolean().optional(),
      }),
    )
    .parse(await agents.json())
    .filter((p) => p.phone_number === target.number);
  const [p] = matches;
  if (
    matches.length !== 1 ||
    !p ||
    p.provider !== "sip_trunk" ||
    !p.inbound_trunk ||
    p.supports_inbound === false ||
    p.assigned_agent?.agent_id !== agentId
  )
    return "check";
  const wa = target.id.startsWith("wa:") ? target.id.slice(3) : null;
  const current = wa ? await waConfig(token, wa) : null;
  if (
    current &&
    (current.phoneNumber !== target.number ||
      current.callingEnabled ||
      current.forwardTo ||
      current.recordingEnabled ||
      current.sipAuthPasswordConfigured)
  )
    return "stale";
  const res = await fetch(
    ZERNIO_BASE +
      "/phone-numbers/" +
      (current
        ? current.phoneNumberDocId + "/whatsapp/calling"
        : target.id + "/voice"),
    {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({
        ...(wa ? { accountId: wa, recordingEnabled: false } : {}),
        forwardTo: forwardTo(target.number),
      }),
      signal: AbortSignal.timeout(12000),
      redirect: "error",
    },
  );
  if (!res.ok) return "unknown";
  if (wa) {
    const after = await waConfig(token, wa);
    return after.callingEnabled &&
      !after.recordingEnabled &&
      after.phoneNumber === target.number &&
      after.forwardTo === forwardTo(target.number)
      ? "ok"
      : "unknown";
  }
  return (await ownedNumbers(token)).some(
    (l) =>
      l.id === target.id &&
      l.number === target.number &&
      l.mode === "ElevenLabs",
  )
    ? "ok"
    : "unknown";
}
