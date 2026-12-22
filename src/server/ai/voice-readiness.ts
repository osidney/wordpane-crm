import { z } from "zod";
import { available } from "@/lib/agent-team";
import { businessTimezone } from "@/server/analytics/period";
import { published } from "./team-store";

export async function pilotDirectory(org: string) {
  const [{ config, revision }, timeZone] = await Promise.all([
    published(org),
    businessTimezone(org),
  ]);
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone }).format(
    new Date(),
  );
  const specialists = config.enabled
    ? config.agents
        .filter(
          (a) =>
            a.enabled && a.permissions.includes("voice") && available(a, date),
        )
        .map(({ id, name, role }) => ({ id, name, role }))
    : [];
  return { revision, specialists };
}

const tool = z.object({
  type: z.literal("system"),
  params: z.object({
    system_tool_type: z.literal("transfer_to_number"),
    transfers: z.array(z.unknown()).max(0).nullish(),
    transfer_rules: z.array(
      z.object({
        condition: z.string().trim().min(1),
        provider_configs: z.array(
          z.object({ type: z.string(), config: z.unknown() }),
        ),
      }),
    ),
  }),
});
const handoff = z.object({
  type: z.enum([
    "twilio_warm_conference_transfer",
    "twilio_cold_blind_transfer",
  ]),
  transfer_destination: z.object({
    type: z.literal("phone"),
    destination: z.string(),
  }),
  post_dial_digits: z.nullish(z.never()),
});
const agentSchema = z.object({
  agent_id: z.string(),
  conversation_config: z.object({
    tts: z.object({ voice_id: z.string().trim().min(1) }),
    agent: z.object({
      prompt: z
        .object({
          prompt: z.string().nullish(),
          built_in_tools: z
            .object({ transfer_to_number: z.unknown() })
            .nullish(),
        })
        .nullish(),
    }),
  }),
});

export function inspectPilot(
  agent: unknown,
  phone: unknown,
  agentId: string,
  from: string,
  transfer: string,
  destination?: string,
  expectedPrompt?: string,
  sipOrigin?: string,
) {
  const a = agentSchema.safeParse(agent);
  const p = z
    .object({
      phone_number_id: z.literal(from),
      provider: z.literal(sipOrigin ? "sip_trunk" : "twilio"),
      ...(sipOrigin
        ? {
            outbound_trunk: z.object({ address: z.string().min(1) }),
            supports_outbound: z.literal(true).optional(),
          }
        : {}),
      phone_number: z.string().regex(/^\+[1-9]\d{7,14}$/),
    })
    .safeParse(phone);
  const voice = a.success && a.data.agent_id === agentId;
  const result = tool.safeParse(
    voice &&
      a.data.conversation_config.agent.prompt?.built_in_tools
        ?.transfer_to_number,
  );
  const rules = result.success
    ? result.data.params.transfer_rules.flatMap((rule) =>
        rule.provider_configs.filter(
          (c) => c.type === (sipOrigin ? "sip_trunk" : "twilio"),
        ),
      )
    : [];
  const target = (
    sipOrigin
      ? handoff.extend({
          type: z.enum([
            "sip_cold_conference_transfer",
            "sip_cold_refer_transfer",
          ]),
        })
      : handoff
  ).safeParse(rules[0]?.config);
  const valid =
    rules.length === 1 &&
    target.success &&
    target.data.transfer_destination.destination === transfer;
  const line =
    p.success &&
    (!sipOrigin || p.data.phone_number === sipOrigin) &&
    p.data.phone_number !== transfer &&
    p.data.phone_number !== destination;
  const profile =
    !!expectedPrompt &&
    voice &&
    a.data.conversation_config.agent.prompt?.prompt
      ?.trim()
      .replace(/\r\n/g, "\n") === expectedPrompt;
  return {
    voice,
    profile,
    line,
    transfer: valid,
    ready: voice && line && valid && profile,
  };
}

// Remote prompts, phone numbers and API responses must not enter diagnostic logs.
export async function inspectRemote(
  key: string,
  agentId: string,
  from: string,
  transfer: string,
  destination?: string,
  expectedPrompt?: string,
  sipOrigin?: string,
) {
  if (!/^[\w-]{1,160}$/.test(agentId))
    return inspectPilot(
      null,
      null,
      agentId,
      from,
      transfer,
      destination,
      expectedPrompt,
      sipOrigin,
    );
  async function read(path: string) {
    try {
      const r = await fetch("https://api.elevenlabs.io/v1/convai/" + path, {
        method: "GET",
        cache: "no-store",
        redirect: "error",
        headers: { "xi-api-key": key },
        signal: AbortSignal.timeout(6500),
      });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }
  const [agent, phone] = await Promise.all([
    read("agents/" + agentId),
    read("phone-numbers/" + from),
  ]);
  return inspectPilot(
    agent,
    phone,
    agentId,
    from,
    transfer,
    destination,
    expectedPrompt,
    sipOrigin,
  );
}

export function pilotPrompt(profile: {
  name: string;
  role: string;
  instructions: string;
}) {
  if (!profile.instructions?.trim()) return "";
  return [profile.name.trim(), profile.role.trim(), profile.instructions.trim()]
    .join("\n")
    .replace(/\r\n/g, "\n");
}
