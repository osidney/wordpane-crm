import { searchSources } from "@/server/ai/knowledge-search";
import postgres from "postgres";
import { it, expect, vi } from "vitest";
import {
  visibleSources,
  listSources,
  manageSource,
  processKnowledge,
} from "@/server/ai/knowledge";
import { command, diffText } from "@/lib/knowledge-sources";
import type { Agent } from "@/lib/agent-team";

const page = vi.hoisted(() => vi.fn(async (_: string) => "Atualizado"));
vi.mock("@/server/ai/source-page", () => ({ readPage: page }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 6).toString("base64") }),
}));
const profile = {
  enabled: true,
  id: "a",
  permissions: ["knowledge"],
  policy: { department: "Suporte" },
} as Agent;
vi.mock("@/server/ai/team-store", () => ({
  published: async () => ({
    config: {
      agents: [
        profile,
        { ...profile, id: "b", policy: { department: "Outro" } },
      ],
    },
  }),
}));

const source = {
  op: "add",
  name: "FAQ",
  body: "Confidencial",
  scope: "company",
  target: "",
  frequency: 1,
  url: "https://example.org/faq",
} as const;
it("aceita somente agendamento de página HTTPS sem credenciais ou parâmetros e escopo definido", () => {
  expect(command.safeParse(source).success).toBe(true);
  for (const change of [
    { url: "" },
    { url: "http://example.org" },
    { url: "https://example.org/?key=a" },
    { url: "https://user:pass@example.org" },
    { frequency: 2 },
    { scope: "department" },
    { target: "a" },
  ]) {
    expect(command.safeParse({ ...source, ...change }).success).toBe(false);
  }
});
it("destaca adição e remoção no contexto", () => {
  expect(diffText("a c", "a b c").map((x) => x.diff)).toEqual(["", "b "]);
  expect(diffText("agora", "ora").map((x) => x.diff)).toEqual(["ag", ""]);
});
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "isola bases por organização e perfil, preserva versão até revisão e respeita revogação",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Somente teste local");
    const pg = postgres(url),
      db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg },
      org = crypto.randomUUID();
    db.__wordpanecrmSql = pg;
    try {
      await pg`insert into organization(id,name) values(${org},'QA')`;
      expect(await manageSource(org, source)).toBe(true);
      expect(await manageSource(org, source)).toBe(false);
      for (const scope of ["department", "agent"] as const) {
        expect(
          await manageSource(org, {
            ...source,
            scope,
            target: scope === "department" ? "Suporte" : "a",
            url: "",
            frequency: 0,
          }),
        ).toBe(true);
      }
      expect(await visibleSources(org, profile)).toHaveLength(3);
      expect(
        await visibleSources(org, { ...profile, permissions: [] }),
      ).toEqual([]);
      expect(await visibleSources(org, { ...profile, id: "missing" })).toEqual(
        [],
      );
      expect(await visibleSources(org, { ...profile, id: "b" })).toHaveLength(
        1,
      );
      expect(
        await visibleSources(org, {
          ...profile,
          policy: { ...profile.policy, department: "Outro" },
        } as Agent),
      ).toHaveLength(2);
      expect(await visibleSources(crypto.randomUUID(), profile)).toEqual([]);
      const [raw] =
        await pg`update agent_knowledge set next_check=now()-interval '1 hour' where organization_id=${org} and frequency>0 returning content`;
      expect(JSON.stringify(raw!.content)).not.toContain(source.body);
      await processKnowledge();
      const current = async () =>
        (await listSources(org)).find((s) => s.scope === "company")!;
      const pending = await current();
      expect(pending).toMatchObject({
        pending: "Atualizado",
        version: 1,
        nextCheck: null,
      });
      expect(
        (await visibleSources(org, profile)).every(
          (r) => r.body === source.body,
        ),
      ).toBe(true);
      const id = pending.id;
      expect(
        await manageSource(org, {
          ...source,
          id,
          revision: pending.revision,
          op: "save",
          body: "Atualizado",
        }),
      ).toBe(true);
      expect(
        await manageSource(org, {
          op: "delete",
          id,
          revision: pending.revision,
        }),
      ).toBe(false);
      expect(await current()).toMatchObject({
        body: "Atualizado",
        version: 2,
        pending: null,
      });
      const act = async (op: "check" | "reject" | "toggle") =>
        manageSource(org, { op, id, revision: (await current()).revision });
      page.mockRejectedValueOnce(new Error());
      await act("check");
      expect((await current()).history[0]?.action).toContain("Falha");
      page.mockResolvedValue("Rejeitada");
      await act("check");
      await act("reject");
      await act("check");
      expect(await current()).toMatchObject({
        body: "Atualizado",
        version: 2,
        pending: null,
      });
      const search = () => searchSources(org, profile, "Atualizado");
      expect(await search()).toHaveLength(1);
      await act("toggle");
      expect(await search()).toHaveLength(0);
      expect(await visibleSources(org, profile)).toHaveLength(2);
      const draft = { ...profile };
      profile.permissions = [];
      expect(await visibleSources(org, draft)).toEqual([]);
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg.end();
      delete db.__wordpanecrmSql;
    }
  },
);
