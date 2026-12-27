import { it, expect, vi } from "vitest";
import postgres from "postgres";
import {
  approvedMemory,
  editableMemory,
  writeMemory,
} from "@/server/ai/team-memory";
import type { SessionContext } from "@/lib/auth/session";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") }),
}));
const url = process.env.MEMORY_TEST_DB;
const role: SessionContext = {
  organizationId: "test",
  role: "member",
  userId: "user",
  access: {
    memberId: "member",
    confidential: false,
    policy: {
      scope: "all",
      triage: true,
      modules: { contacts: "read", inbox: "operate" },
      actions: [],
    },
  },
};

it("nega a memória sem permissão de edição dos contatos", async () => {
  expect(await editableMemory(role, "id")).toBeNull();
  expect(await writeMemory(role, "id", "id", null, "texto")).toBe("denied");
});

it.skipIf(!url)(
  "salva apenas memória aprovada, isolada por contato, organização e versão",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Use um PostgreSQL local descartável.");
    const pg = postgres(url, { max: 2 });
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const org = crypto.randomUUID(),
      id = crypto.randomUUID(),
      user = crypto.randomUUID(),
      other = crypto.randomUUID();
    const owner = { organizationId: org, userId: user, role: "owner" };
    try {
      await pg`insert into organization(id,name) values(${org},'Empresa')`;
      await pg`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.invalid"})`;
      for (const key of [id, other]) {
        await pg`insert into contact(wa_identity,id,organization_id,name) values(${key},${key},${org},'Teste')`;
        await pg`insert into conversation(id,organization_id,contact_id,ai_enabled) values(${key},${org},${key},true)`;
      }
      await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${id},${org},${id},'in','Teste')`;
      await pg`insert into agent_turn(organization_id,id,revision,conversation_id,message_id,mode,reason,state,stage,channel,result) values(${org},${id},1,${id},${id},'auto','Teste','sent','','wa','{"summary":"Sugestão"}')`;
      expect((await editableMemory(owner, id))?.suggestion).toBe("Sugestão");
      expect(await approvedMemory(org, id)).toBeNull();
      expect(await writeMemory(owner, id, other, null, "erro")).toBe(
        "conflict",
      );
      const save = () =>
        writeMemory(owner, id, id, null, "Prefere reuniões cedo");
      expect((await Promise.all([save(), save()])).sort()).toEqual([
        "conflict",
        "saved",
      ]);
      const [stored] =
        await pg`select content from agent_contact_memory where organization_id=${org} and contact_id=${id}`;
      expect(JSON.stringify(stored?.content)).not.toContain("Prefere");
      expect(await approvedMemory(org, id)).toBe("Prefere reuniões cedo");
      expect(await approvedMemory("outro", id)).toBeNull();
      expect(await approvedMemory(org, other)).toBeNull();
      await pg`update contact set wa_identity='1234-678@g.us' where organization_id=${org} and id=${id}`;
      expect(await approvedMemory(org, id)).toBeNull();
      expect(await editableMemory(owner, id)).toBeNull();
      await pg`update contact set wa_identity=${id},ai_paused=true where organization_id=${org} and id=${id}`;
      expect(await approvedMemory(org, id)).toBeNull();
      await pg`update contact set ai_paused=false where organization_id=${org} and id=${id}`;
      await pg`update conversation set ai_enabled=false where organization_id=${org} and id=${id}`;
      expect(await approvedMemory(org, id)).toBeNull();
      const version = (await editableMemory(owner, id))!.version;
      expect(await writeMemory(owner, id, id, version, null)).toBe("saved");
      expect(await writeMemory(owner, id, id, version, "texto antigo")).toBe(
        "conflict",
      );
      expect(await editableMemory(owner, id)).toMatchObject({
        text: "",
        suggestion: "",
      });
      await pg`update conversation set is_test=true where organization_id=${org} and id=${id}`;
      expect(await editableMemory(owner, id)).toBeNull();
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${user}`;
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
);
