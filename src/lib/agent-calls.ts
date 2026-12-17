import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const callCommand = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create"),
    name: z.string().trim().min(1).max(80),
    agent: z
      .string()
      .trim()
      .regex(/^[\w-]{1,160}$/),
  }),
  z.object({
    op: z.literal("toggle"),
    id: z.uuid(),
    enabled: z.boolean(),
    secret: z.string().trim().min(16).max(512).optional(),
  }),
  z.object({ op: z.literal("remove"), id: z.uuid() }),
]);

export function validCallSignature(
  bytes: Buffer,
  header: string,
  secret: string,
  now = Date.now(),
) {
  const parts = header.split(",").map((item) => item.trim());
  const dates = parts.filter((p) => p.startsWith("t="));
  const time = dates[0]?.slice(2);
  if (
    !time ||
    dates.length !== 1 ||
    !/^\d{10}$/.test(time) ||
    Math.abs(Math.floor(now / 1000) - Number(time)) > 1800
  )
    return false;
  const expected = createHmac("sha256", secret)
    .update(time + ".")
    .update(bytes)
    .digest();
  return parts.some(
    (p) =>
      /^v0=[a-f\d]{64}$/i.test(p) &&
      timingSafeEqual(expected, Buffer.from(p.slice(3), "hex")),
  );
}

const seconds = z.number().int().nonnegative().max(31536000);
const timestamp = z.number().int().positive().max(9999999999);
const dataSchema = z.object({
  type: z.literal("post_call_transcription"),
  event_timestamp: timestamp,
  data: z.object({
    agent_id: z.string(),
    conversation_id: z.string().regex(/^[\w-]{1,200}$/),
    transcript: z
      .array(
        z.object({
          tool_calls: z.unknown().optional(),
          tool_results: z.unknown().optional(),
          role: z.enum(["agent", "user"]),
          message: z.string().nullish(),
          time_in_call_secs: seconds.nullish(),
        }),
      )
      .max(5000),
    metadata: z
      .object({
        start_time_unix_secs: timestamp.nullish(),
        call_duration_secs: seconds.nullish(),
        phone_call: z
          .object({
            external_number: z.string().nullish(),
            direction: z.string().nullish(),
          })
          .nullish(),
      })
      .nullish(),
    analysis: z
      .object({
        transcript_summary: z.string().nullish(),
        data_collection_results: z.record(z.string(), z.unknown()).nullish(),
      })
      .nullish(),
  }),
});

export function parseCall(raw: unknown, agent: string) {
  const parsed = dataSchema.safeParse(raw);
  if (!parsed.success || parsed.data.data.agent_id !== agent) return null;
  const { data, event_timestamp } = parsed.data;
  const phone = data.metadata?.phone_call;
  const number = phone?.external_number?.trim() ?? "";
  const insights = data.analysis?.data_collection_results;
  function insight(key: string) {
    const item = z
      .object({ value: z.string().trim() })
      .safeParse(insights?.[key]);
    return item.success ? item.data.value : "";
  }
  // A tool request alone is not proof that a human answered the phone.
  const transfer = insight("transferencia").toLowerCase();
  const attempts = data.transcript
    .flatMap((t) => [t.tool_calls, t.tool_results])
    .flatMap((rows) => (Array.isArray(rows) ? rows : []))
    .filter((row) => row?.tool_name === "transfer_to_number");
  const callback =
    attempts.some((row) => row.is_error === true) ||
    ["falha", "indisponivel", "indisponível", "sem_resposta"].includes(transfer)
      ? "Verificar retorno após transferência sem atendimento"
      : attempts.length && transfer !== "atendida"
        ? "Conferir se a equipe recebeu a ligação"
        : "";
  const direction = phone?.direction;
  return {
    callback,
    remoteId: data.conversation_id,
    started: data.metadata?.start_time_unix_secs ?? event_timestamp,
    number: /^\+?[1-9]\d{7,14}$/.test(number)
      ? number.replace(/^\+/, "")
      : null,
    duration: data.metadata?.call_duration_secs,
    direction:
      direction === "inbound"
        ? "Recebida"
        : direction === "outbound"
          ? "Realizada"
          : "Conversa de voz",
    summary: data.analysis?.transcript_summary,
    interest: insight("interesse"),
    objections: insight("objecoes"),
    attention: insight("pontos_de_atencao"),
    next: insight("proxima_acao"),
    lines: data.transcript.flatMap((t) =>
      t.message?.trim()
        ? [
            {
              speaker: t.role === "agent" ? "Agente" : "Cliente",
              text: t.message.trim(),
              time: t.time_in_call_secs,
            },
          ]
        : [],
    ),
  };
}

export type AgentCall = NonNullable<ReturnType<typeof parseCall>> & {
  name: string;
  taskCreated?: boolean;
};
export type Connector = {
  id: string;
  agent_id: string;
  name: string;
  enabled: boolean;
  configured: boolean;
};
