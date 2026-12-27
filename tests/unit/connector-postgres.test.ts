import { it, expect, vi } from "vitest";
import { startIntegrationWebhooks } from "@/server/api-v1/webhook-worker";
import { encryptSecret } from "@/lib/crypto";
import { createHmac } from "node:crypto";
const delivered = vi.hoisted(() => vi.fn());
vi.mock("node:https", async (original) => ({
  ...(await original<typeof import("node:https")>()),
  request: delivered,
}));
import postgres from "postgres";
import {
  listSources,
  manageSource,
  visibleSources,
} from "@/server/ai/knowledge";
import { ticket } from "@/server/ai/agent-connectors";
import { PATCH } from "@/app/api/settings/integration-webhooks/route";
import type { Agent } from "@/lib/agent-team";
const org = crypto.randomUUID();
const lookup = vi.hoisted(() => vi.fn(async () => "Preço revisado"));
vi.mock("@/server/ai/agent-connectors", async (original) => ({
  ...(await original<typeof import("@/server/ai/agent-connectors")>()),
  consult: lookup,
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 4).toString("base64") }),
}));
vi.mock("@/server/api-v1/ajustes", () => ({
  withApiSettingsAuth:
    (fn: (s: object, r: Request) => unknown) => (r: Request) =>
      fn({ organizationId: org }, r),
}));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/server/ai/team-store", () => ({
  published: async () => ({ config: { agents: [profile] } }),
}));
const profile = {
  enabled: true,
  id: "lia",
  permissions: ["knowledge"],
} as Agent;
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "conexão criptografada, revisão e isolamento da fila de teste",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Banco descartável local");
    const pg = postgres(url);
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const other = crypto.randomUUID();
    try {
      await pg`insert into organization(id,name) values(${org},'QA'),(${other},'Outro')`;
      const cfg = {
        kind: "erp",
        address: "https://dados.example.com",
        secret: "chaveprivada",
        fields: "nome",
        path: "",
        range: "",
      } as const;
      const args = {
        op: "add",
        connector: "erp",
        body: "Preço inicial",
        name: "Produtos",
        scope: "agent",
        target: "lia",
        frequency: 1,
        url: "",
        receipt: ticket(org, cfg),
      } as const;
      expect(await manageSource(other, args)).toBe(false);
      expect(await manageSource(org, args)).toBe(true);
      const [source] = await listSources(org);
      expect(source?.connector).toBe("erp");
      expect(JSON.stringify(source)).not.toContain(cfg.secret);
      expect(
        JSON.stringify(
          await pg`select content from agent_knowledge where organization_id=${org}`,
        ),
      ).not.toContain(cfg.secret);
      const id = source!.id;
      await manageSource(org, { id, revision: source!.revision, op: "check" });
      expect(lookup).toHaveBeenCalledWith(cfg);
      expect((await visibleSources(org, profile))[0]?.body).toBe(args.body);
      const [changed] = await listSources(org);
      expect(changed?.pending).toBe("Preço revisado");
      expect(
        await manageSource(org, {
          ...args,
          op: "save",
          body: changed!.pending!,
          id,
          revision: changed!.revision,
          receipt: undefined,
        }),
      ).toBe(true);
      expect((await visibleSources(org, profile))[0]?.body).toBe(
        "Preço revisado",
      );
      const [hook] =
        await pg`insert into crm_integration_hook(organization_id,name,url,events,secret) values(${org},'QA','https://example.invalid',array['agent.replied'],${JSON.stringify(encryptSecret("test-secret"))}::text::jsonb) returning id`;
      const update = (action: string) =>
        PATCH(
          new Request("http://localhost/api/settings/integration-webhooks", {
            method: "PATCH",
            body: JSON.stringify({
              action,
              id: hook!.id,
              events: ["agent.stage_changed"],
              enabled: false,
            }),
          }),
        );
      expect((await update("subscriptions")).ok).toBe(true);
      expect((await update("test")).ok).toBe(true);
      if (new URL(url).pathname === "/qa_crm_hook_worker") {
        const calls: { headers: Record<string, string>; body: string }[] = [];
        delivered.mockImplementation(
          (
            _url: URL,
            options: { headers: Record<string, string> },
            reply: (r: object) => void,
          ) => ({
            on: () => undefined,
            end: (body: string) => {
              calls.push({ headers: options.headers, body });
              reply({
                statusCode: calls.length === 1 ? 503 : 204,
                destroy: () => undefined,
              });
            },
          }),
        );
        vi.stubEnv("API_V1", "on");
        const original = globalThis.setTimeout;
        const timer = vi.spyOn(globalThis, "setTimeout");
        const pending: Array<() => void> = [];
        timer.mockImplementation(((
          fn: () => void,
          ms: number,
          ...args: unknown[]
        ) => {
          if (ms === 5000 || ms === 15000) {
            pending.push(fn);
            return { unref: () => undefined };
          }
          return original(fn, ms, ...args);
        }) as unknown as typeof setTimeout);
        try {
          startIntegrationWebhooks();
          for (const delay of [5000, 15000]) {
            pending.shift()!();
            await vi.waitFor(() => expect(pending.length).toBeGreaterThan(0), {
              timeout: 4000,
            });
            const [r] =
              await pg`select status,attempts from crm_integration_delivery where hook_id=${hook!.id}`;
            expect(r?.status).toBe(delay === 5000 ? "pending" : "delivered");
            expect(r?.attempts).toBe(delay === 5000 ? 1 : 2);
            await pg`update crm_integration_delivery set next_attempt=now() where hook_id=${hook!.id}`;
          }
          expect(calls).toHaveLength(2);
          expect(calls[1]!.body).toBe(calls[0]!.body);
          for (const { headers, body } of calls)
            expect(headers["x-wordpane-signature"]).toBe(
              "sha256=" +
                createHmac("sha256", "test-secret")
                  .update(headers["x-wordpane-timestamp"] + "." + body)
                  .digest("hex"),
            );
        } finally {
          timer.mockRestore();
          vi.unstubAllEnvs();
        }
      }
      expect((await update("toggle")).ok).toBe(true);
      expect((await update("test")).status).toBe(404);
      const jobs =
        await pg`select h.events,d.event,d.data from crm_integration_delivery d join crm_integration_hook h on h.id=d.hook_id where h.id=${hook!.id}`;
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        events: ["agent.stage_changed"],
        event: "integration.test",
        data: { test: true },
      });
      await pg`update crm_integration_hook set organization_id=${other},enabled=true where id=${hook!.id}`;
      expect((await update("test")).status).toBe(404);
    } finally {
      await pg`delete from organization where id in (${org},${other})`;
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
);
