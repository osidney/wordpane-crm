import { it, vi, expect } from "vitest";
import { customerList, customerReport } from "@/server/intelligence/customer";

const captures = vi.hoisted(() => [] as { query: string; params: unknown[] }[]);
vi.mock("@/lib/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const schema = await import("@/lib/db/schema");
  const db = drizzle(async (query, params) => {
    captures.push({ query, params });
    if (query.includes('from "contact"') && params.includes("ct_ok"))
      return { rows: [["Joana", null, "5511"]] };
    if (query.includes('from "message"'))
      return {
        rows: [
          [
            "cv_ok",
            "whatsapp",
            "2026-12-04 15:34:02",
            "in",
            false,
            "Prefiro e-mail pela manhã. senha:scopedsecret",
            true,
          ],
        ],
      };
    return { rows: [] };
  });
  return { schema, getDb: () => db, getSql: () => async () => [] };
});
const owner = { userId: "u", organizationId: "org_a", role: "owner" };
it("aplica a empresa em cada consulta e não retorna um contato indisponível", async () => {
  const term = "x%_";
  await customerList(owner, term, 0);
  expect(captures[0]?.query).not.toContain(term);
  expect(captures[0]?.params).toContain(term);
  expect(captures[0]?.query).toContain("restricted_chat.crm_confidential");
  const before = captures.length;
  expect(await customerReport(owner, "ct_forbidden")).toBeNull();
  expect(captures.length).toBe(before + 1);
  const data = await customerReport(owner, "ct_ok");
  expect(data?.analysis.facts[0]?.confidence).toBe("Baixa");
  expect(data?.turns[0]?.text).toContain("[oculto]");
  expect(JSON.stringify(data)).not.toContain("scopedsecret");
  for (const { query, params } of captures) {
    expect(query).toContain("organization_id");
    expect(params).toContain(owner.organizationId);
  }
  const messages = captures.find((r) => r.query.includes('from "message"'));
  expect(messages?.params).toEqual(
    expect.arrayContaining(["ct_ok", "sent", "delivered", "read", "revoked"]),
  );
  expect(messages?.query).toContain('"show_transcript"');
  expect(messages?.query).toContain('"is_test"');
  expect(messages?.query).toContain("crm_confidential");
});
