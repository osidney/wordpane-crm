import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  baseFor,
  CenterError,
  readCenter,
  saveCenter,
  unpack,
} from "@/server/ai/center";
import { published } from "@/server/ai/team-store";
import { defaults } from "@/lib/agent-finance";
import { businessTimezone } from "@/server/analytics/period";
import { todayInTz } from "@/lib/time/slots";
import { getAiCredentialPublic } from "@/server/ai/credentials";
import { envAiProvider } from "@/lib/ai/provider";
import { callProvider, ProviderHttpError } from "@/lib/ai";
import { measured, BudgetDenied } from "@/server/ai/meter";
import { catalog } from "@/lib/ai/native";
import {
  roles,
  supports,
  validFor,
  vendors,
  type Vendor,
} from "@/lib/ai/center";
export const dynamic = "force-dynamic";
const denied = () =>
  apiError(
    403,
    "permission",
    "Somente administradores podem configurar a Central de IA.",
  );
const id = z.string().uuid(),
  model = z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[a-zA-Z0-9._:/@+-]+$/);
const choice = z.object({ id, model });
const rate = z.number().min(0).max(1000000);
const conn = z.object({
  action: z.enum(["save", "test", "catalog"]),
  id: id.optional(),
  vendor: z.enum(vendors as [Vendor, ...Vendor[]]),
  name: z.string().trim().min(1).max(60),
  base: z.string().max(300),
  model: z.string().trim().max(160),
  token: z.string().trim().max(4096),
  input: rate,
  output: rate,
});
const schema = z.intersection(
  z.object({ revision: z.int().nonnegative() }),
  z.union([
    conn,
    z.object({ action: z.literal("delete"), id }),
    z.object({ action: z.literal("list"), id }),
    z.object({ action: z.literal("budget"), budget: rate }),
    z.object({
      action: z.literal("route"),
      role: z.string().max(150),
      rule: choice
        .extend({
          mode: z.enum(["custom", "economy", "balanced", "quality"]),
          backup: choice.optional(),
        })
        .nullable(),
    }),
    z.object({
      action: z.literal("compare"),
      choices: z.array(choice).min(2).max(3),
      prompt: z.string().trim().min(3).max(3200),
      criterion: z.string().max(600),
    }),
  ]),
);
const fail = (msg: string): never => {
  throw new CenterError(msg);
};
function error(e: unknown) {
  const text =
    e instanceof CenterError || e instanceof BudgetDenied
      ? e.message
      : e instanceof ProviderHttpError
        ? "O provedor recusou a chamada (HTTP " +
          e.status +
          "). Confira chave, saldo e modelo."
        : "Não foi possível concluir a operação. Confira a conexão e tente novamente.";
  return apiError(422, "ai_center", text);
}
export const GET = withAuth(async (s, req: Request) => {
  if (
    !canConfigure(s.role) ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return denied();
  const org = s.organizationId;
  const [{ settings, revision }, legacy, team, tz] = await Promise.all([
    readCenter(org),
    getAiCredentialPublic(org),
    published(org),
    businessTimezone(org),
  ]);
  const date = todayInTz(new Date(), tz);
  const month = new URL(req.url).searchParams.get("month") || date.slice(0, 7);
  if (!/^20\d\d-(0[1-9]|1[012])$/.test(month))
    return apiError(422, "month", "Mês inválido.");
  const start = month + "-01";
  const usage =
    await getSql()`select to_char(created_at at time zone ${tz},'YYYY-MM-DD') as "day",provider,model,coalesce(agent,'') agent,kind,count(*)::int calls,sum(coalesce(cost,estimate))::float8 cost,count(*) filter(where cost is null and estimate=0)::int unknown,count(*) filter(where state='failed')::int failed,sum(input_tokens+output_tokens)::float8 tokens from agent_usage_history where organization_id=${org} and created_at>=(${start}::date::timestamp at time zone ${tz}) and created_at<((${start}::date+interval '1 month') at time zone ${tz}) group by 1,2,3,4,5 order by 1`;
  return Response.json(
    {
      ...settings,
      revision,
      legacy: legacy?.status === "active" ? legacy.model : "",
      environmentModel: legacy ? "" : envAiProvider()?.model || "",
      period: month,
      usage,
      agents: team.config.agents.map(({ name, id }) => ({ name, id })),
      connections: settings.connections.map((c) => ({
        id: c.id,
        name: c.name,
        vendor: c.vendor,
        base: c.base,
        last4: c.last4,
        model: c.model,
        input: c.input,
        output: c.output,
        updated: c.updated,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
export const POST = withAuth(async (s, req: Request) => {
  if (
    !canConfigure(s.role) ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return denied();
  const org = s.organizationId;
  if (!checkRateLimit("ai-center:" + org, { max: 60, windowMs: 60000 }).allowed)
    return apiError(429, "limit", "Aguarde um minuto para tentar novamente.");
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const q = parsed.data;
  try {
    const { settings: c, revision } = await readCenter(org);
    if (q.revision !== revision)
      fail("Atualize a página antes de continuar. A configuração mudou.");
    const find = (key: string) =>
      c.connections.find((x) => x.id === key) ??
      fail("Conexão não encontrada.");
    async function run(key: string, m: string, text: string, kind: string) {
      const provider = unpack(find(key), m);
      const started = Date.now();
      let cost: number | null = null;
      const rates = provider.rates;
      const answer = await measured(
        {
          org,
          kind,
          provider: provider.vendor,
          model: m,
          rates,
          tokenRates: !!rates,
          estimate: rates
            ? (text.length * rates.inputRate + 1024 * rates.outputRate) / 1e6
            : 0,
        },
        (record) =>
          callProvider(
            provider,
            m,
            [{ role: "user", content: text }],
            30000,
            undefined,
            (i, o) => {
              record(i, o);
              if (rates)
                cost = (i * rates.inputRate + o * rates.outputRate) / 1e6;
            },
          ),
      );
      return {
        model: m,
        answer: answer.slice(0, 6000),
        cost,
        ms: Date.now() - started,
      };
    }
    if (q.action === "compare") {
      if (
        !checkRateLimit("compare:" + org, { max: 6, windowMs: 60000 }).allowed
      )
        fail("Aguarde para comparar novamente.");
      if (
        new Set(q.choices.map((a) => a.id + ":" + a.model)).size !==
        q.choices.length
      )
        fail("Escolha modelos ou conexões diferentes.");
      const results = await Promise.all(
        q.choices.map(async (a) => {
          try {
            return await run(
              a.id,
              a.model,
              "Simule uma resposta de atendimento. Retorne JSON com um campo resposta em português. Critério: " +
                q.criterion +
                "\nSituação: " +
                q.prompt,
              "comparison",
            );
          } catch (e) {
            return {
              model: a.model,
              error:
                e instanceof BudgetDenied
                  ? e.message
                  : "O modelo não respondeu. Confira a conexão.",
            };
          }
        }),
      );
      return Response.json({ results });
    }
    if (q.action === "list") {
      const x = find(q.id);
      return Response.json({ models: await catalog(unpack(x, x.model)) });
    }
    if (q.action === "budget") {
      c.budget = q.budget;
      await getSql()`insert into agent_finance(organization_id,settings) values(${org},${JSON.stringify(defaults)}::text::jsonb) on conflict(organization_id) do update set next_check=now()`;
    } else if (q.action === "route") {
      const role = q.role;
      if (
        !Object.hasOwn(roles, role) &&
        !(
          role.startsWith("agent:") &&
          (await published(org)).config.agents.some(
            (a) => "agent:" + a.id === role,
          )
        )
      )
        fail("Função ou agente inválido.");
      if (!q.rule) delete c.rules[role];
      else {
        const rule = q.rule;
        if (
          rule.backup &&
          (rule.id === rule.backup.id || ["image", "audio"].includes(role))
        )
          fail("Escolha outra conexão para contingência de texto.");
        if (["image", "audio"].includes(role) && rule.mode !== "custom")
          fail("Escolha um modelo de mídia.");

        for (const pick of [rule, rule.backup])
          if (pick) {
            const v = find(pick.id).vendor;
            if (!supports(role, v) || !validFor(role, pick.model))
              fail("Escolha um modelo compatível com esta função.");
          }
        c.rules[role] = rule;
      }
    } else if (q.action === "delete") {
      find(q.id);
      if (
        Object.values(c.rules).some(
          (r) => r.id === q.id || r.backup?.id === q.id,
        )
      )
        fail(
          "Troque as funções e contingências desta conexão antes de removê-la.",
        );
      if((await getSql()`select 1 from ai_voice_settings where organization_id=${org} and settings->>'connection'=${q.id}`).length)fail("Altere a conexão de voz antes de excluir.");
      c.connections = c.connections.filter((x) => x.id !== q.id);
    } else {
      const old = q.id ? find(q.id) : null;
      const base = baseFor(q.vendor, q.base);
      if (old && (old.vendor !== q.vendor || old.base !== base))
        fail("Cadastre uma nova conexão para mudar o endereço ou provedor.");
      const token = q.token || (old ? decryptSecret(old.secret) : "");
      if (token.length < 8 || /\s/.test(token))
        fail("Informe uma chave válida.");
      if (q.action === "catalog")
        return Response.json({
          models: await catalog({ vendor: q.vendor, baseUrl: base, token }),
        });
      if (!model.safeParse(q.model).success || !validFor("default", q.model))
        fail("Escolha um modelo de texto para validar a chave.");
      if (!old && c.connections.length >= 40)
        fail("Limite de 40 conexões atingido.");
      const credential = {
        id: old?.id || crypto.randomUUID(),
        vendor: q.vendor,
        name: q.name,
        base,
        model: q.model,
        secret: encryptSecret(token),
        last4: token.slice(-4),
        input: q.input,
        output: q.output,
        updated: new Date().toISOString(),
      };
      c.connections = c.connections
        .filter((x) => x.id !== credential.id)
        .concat(credential);
      const { ms } = await run(
        credential.id,
        q.model,
        'Retorne somente JSON: {"ok":true}',
        "connection_test",
      );
      if (q.action === "test") return Response.json({ ms });
    }
    await saveCenter(org, revision, c);
    return Response.json({ ok: true });
  } catch (e) {
    return error(e);
  }
});
