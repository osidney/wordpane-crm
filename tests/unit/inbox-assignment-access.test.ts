import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { PUT } from "@/app/api/inbox/assignment/route";
import { Assignment } from "@/components/team/assignment";
import { teamDirectory } from "@/server/team/directory";
import { canReceiveInboxEmail } from "@/server/team/access";

vi.mock("@/server/channels/connection-access", () => ({ connectionAllowed: async () => true }));
vi.mock("@/server/zernio/inbox-extra", () => ({
  verifyThread: () => true, accountAccess: async () => ({ platform: "imap", mailbox: "local" }),
}));
const email = { accountId: "conta", proof: "x".repeat(64) };

const queries = vi.hoisted(() => [] as { query: string; params: unknown[] }[]);
vi.mock("@/lib/api", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  withAuth: (handler: (session: object, req: Request) => Promise<Response>) =>
    (req: Request) => handler({ organizationId: "org", userId: "u", role: "owner" }, req),
}));
vi.mock("@/lib/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const schema = await import("@/lib/db/schema");
  const db = drizzle(async (query, params) => {
    queries.push({ query, params });
    if (query.includes('join "user"')) return { rows: [
      ["m1", "Ana", "u", true, "owner", null, false],
      ["m2", "Bia", "v", false, "member", null, false],
      ["m3", "Caio", "w", true, "member", { scope: "team", triage: true }, false],
    ] };
    if (query.includes("for share") && params.includes("m3"))
      return { rows: [["m3", "member", { scope: "team", triage: true }, false]] };
    return { rows: [] };
  });
  return { schema, getDb: () => ({
    select: db.select.bind(db),
    transaction: (run: (tx: typeof db) => unknown) => run(db),
  }) };
});

beforeEach(() => { queries.length = 0; });

function expectOperatorFilter() {
  const { query, params } = queries[0]!;
  expect(params).toEqual(expect.arrayContaining(["org", false]));
  expect(query).toContain("team_invitation_pending");
  expect(query).toContain("crm_policy is null");
  expect(query).toContain("'owner'");
  expect(query).toContain("'{modules,inbox}' in ('operate')");
}

it("limita somente a transferência aos operadores ativos e preserva responsáveis antigos", async () => {
  const team = await teamDirectory("org", "u", false, "inbox");
  expectOperatorFilter();
  expect(team.inboxOperators).toEqual(["m1", "m3"]);
  expect(team.inboxEmailOperators).toEqual(["m1"]);
  expect(team.members[0]).toEqual({ id: "m1", name: "Ana" });
  const mailMenu = renderToStaticMarkup(createElement(Assignment, {
    team, email, id: "thread", refresh: vi.fn(),
  }));
  expect(mailMenu).toContain("Assumir atendimento");
  expect(mailMenu).not.toContain("Caio");
  const menu = (owner?: string, current = team.current) => renderToStaticMarkup(createElement(Assignment, {
    team: { ...team, current }, owner, id: "conversation", refresh: vi.fn(),
  }));
  expect(menu()).toContain("Assumir atendimento");
  expect(menu()).toContain("Caio");
  expect(menu()).not.toContain("Bia");
  expect(menu("m2")).toMatch(/<option[^>]*disabled[^>]*>Bia/);
  expect(menu(undefined, "m2")).toMatch(/<select[^>]*disabled/);
});

it("preserva o diretório dos outros módulos", async () => {
  const team = await teamDirectory("org", "v");
  expect(team.current).toBe("m2");
  expect(team.members).toHaveLength(3);
  expect(team.inboxOperators).toBeUndefined();
  expect(team.inboxEmailOperators).toBeUndefined();
  expect(queries[0]!.query).not.toContain("crm_policy");
});

it("revalida a permissão do destinatário no PUT antes de alterar a conversa", async () => {
  const response = await PUT(new Request("http://localhost/api/inbox/assignment", {
    method: "PUT", body: JSON.stringify({ id: "conversation", previous: null, assignee: "m2" }),
  }));
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ error: { code: "invalid_member" } });
  expect(queries).toHaveLength(1);
  expectOperatorFilter();
  expect(queries[0]!.query).toContain("for share");
  expect(queries[0]!.params).toContain("m2");
});

it("impede atribuir um e-mail externo a um operador limitado às conversas da equipe", async () => {
  const response = await PUT(new Request("http://localhost/api/inbox/assignment", {
    method: "PUT", body: JSON.stringify({ id: "thread", previous: null, assignee: "m3", email }),
  }));
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ error: { code: "email_scope" } });
  expect(queries).toHaveLength(1);
  expectOperatorFilter();
  expect(queries[0]!.query).toContain("crm_confidential");
});

it("respeita a visibilidade da Zernio para proprietário, política padrão, fila e sigilo", () => {
  const person = { id: "m", role: "member", policy: null, confidential: false };
  const policy = { scope: "all" as const, triage: true, modules: {}, actions: [] };
  expect(canReceiveInboxEmail(person)).toBe(true);
  expect(canReceiveInboxEmail({ ...person, policy })).toBe(true);
  expect(canReceiveInboxEmail({ ...person, policy: { ...policy, triage: false } })).toBe(false);
  expect(canReceiveInboxEmail({ ...person, confidential: true })).toBe(false);
  expect(canReceiveInboxEmail({ ...person, role: "owner", confidential: true })).toBe(true);
});
