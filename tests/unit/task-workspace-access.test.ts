import { expect, test } from "vitest";
import { authorizeCrmRequest } from "@/server/access/authorize";
import type { SessionContext } from "@/lib/auth/session";

async function access(tasks: "read" | "none" | "operate", path = "workspace", method = "PUT") {
  const session: SessionContext = {
    role: "member",
    userId: "user",
    organizationId: "org",
    access: {
      memberId: "member",
      confidential: true,
      policy: { scope: "mine", triage: false, modules: { tasks }, actions: [] },
    },
  };
  return authorizeCrmRequest(session, new Request("http://localhost/api/tasks/" + path, { method }));
}

test("o quadro pessoal exige acesso ao módulo, inclusive para salvar a aparência", async () => {
  expect(await access("read")).toBeUndefined();
  expect(await access("operate")).toBeUndefined();
  expect((await access("none"))?.status).toBe(403);
});

test("a permissão de leitura não permite alterar tarefas nem outros recursos", async () => {
  expect((await access("read", "workspace", "POST"))?.status).toBe(403);
  expect((await access("read", "workspace/admin"))?.status).toBe(403);
  expect((await access("read", "lists", "POST"))?.status).toBe(403);
  expect((await access("read", "id", "PATCH"))?.status).toBe(403);
});
