import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import type { Connection, Settings, Choice, Vendor } from "@/lib/ai/center";
import type { AiProvider } from "@/lib/ai/provider";
import { providers, supports } from "@/lib/ai/center";
type Saved = Connection & { secret: EncryptedValue };
export type Config = Omit<Settings, "connections"> & { connections: Saved[] };
export class CenterError extends Error {}
export async function readCenter(org: string) {
  const [row] = await getSql()<
    { revision: number; settings: Config }[]
  >`select revision,settings from ai_center where organization_id=${org}`;
  return (
    row ?? {
      revision: 0,
      settings: { connections: [], rules: {}, budget: 0 } as Config,
    }
  );
}
export async function saveCenter(org: string, revision: number, s: Config) {
  const sql = getSql(),
    json = JSON.stringify(s);
  const rows = revision
    ? await sql`update ai_center set settings=${json}::text::jsonb,revision=revision+1 where organization_id=${org} and revision=${revision} returning revision`
    : await sql`insert into ai_center(organization_id,settings) values(${org},${json}::text::jsonb) on conflict do nothing returning revision`;
  if (!rows.length)
    throw new CenterError(
      "A configuração mudou. Atualize a página e tente novamente.",
    );
}
export function baseFor(vendor: Vendor, custom: string) {
  if (vendor !== "custom") return providers[vendor][4];
  const base = custom.trim().replace(/\/+$/, "");
  const allowed = (process.env.AI_CUSTOM_BASE_URLS || "")
    .split(",")
    .map((x) => x.trim().replace(/\/+$/, ""));
  if (
    !base ||
    !allowed.includes(base) ||
    !/^https:\/\/[a-z\d.-]+(:\d+)?(\/[\w.-]+)*$/i.test(base)
  )
    throw new CenterError(
      "Use uma URL HTTPS autorizada em AI_CUSTOM_BASE_URLS no servidor.",
    );
  return base;
}
export function unpack(
  c: Saved,
  model: string,
): AiProvider & { vendor: Vendor } {
  return {
    vendor: c.vendor,
    connection: c.id,
    source: "org",
    baseUrl: baseFor(c.vendor, c.base),
    model,
    judgeModel: model,
    token: decryptSecret(c.secret),
    rates:
      model === c.model && c.input > 0 && c.output > 0
        ? { inputRate: c.input, outputRate: c.output }
        : undefined,
  };
}
export function routeFrom(settings: Config, role: string, agent?: string) {
  const rule =
    (agent && settings.rules["agent:" + agent]) ||
    settings.rules[role] ||
    (!["image", "audio"].includes(role) ? settings.rules.default : undefined);
  if (!rule) return;
  const resolve = (choice: Choice) => {
    const connection = settings.connections.find((x) => x.id === choice.id);
    if (!connection || !supports(role, connection.vendor))
      throw new CenterError("Revise a conexão desta função.");
    return unpack(connection, choice.model);
  };
  const main = resolve(rule);
  return { ...main, backup: rule.backup ? resolve(rule.backup) : undefined };
}
export async function assigned(org: string, role: string, agent?: string) {
  if (
    process.env.NODE_ENV === "test" &&
    process.env.VITEST &&
    !process.env.AGENT_TEST_DB &&
    !process.env.AI_CENTER_TEST_DB
  )
    return;
  return routeFrom((await readCenter(org)).settings, role, agent);
}
