import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { memberPhotos } from "@/server/team/directory";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({ DATABASE_URL: process.env.PIPELINE_TEST_DB }),
}));

const url = new URL(process.env.PIPELINE_TEST_DB || "postgres://localhost/unused");
it.runIf(url.hostname === "127.0.0.1" && /^\/qa_crm_\w+$/.test(url.pathname))(
  "busca somente fotos dos responsáveis solicitados dentro da empresa",
  async () => {
    const sql = getSql();
    const org = randomUUID(), other = randomUUID();
    const user = randomUUID(), member = randomUUID(), outside = randomUUID();
    const image = "data:image/jpeg;base64,/9j/2Q==";
    try {
      await sql`insert into organization(id,name) values (${org},'QA'),(${other},'Outra')`;
      await sql`insert into "user"(id,name,email,image) values (${user},'Ana',${user+"@example.invalid"},${image})`;
      await sql`insert into member(id,user_id,organization_id) values
        (${member},${user},${org}),(${outside},${user},${other})`;
      expect(await memberPhotos(org, new Set([member, outside]))).toEqual({ [member]: image });
      expect(await memberPhotos(org, new Set([outside]))).toEqual({});
      expect(await memberPhotos(org, new Set())).toEqual({});
    } finally {
      await sql`delete from organization where id in (${org},${other})`;
      await sql`delete from "user" where id=${user}`;
      await sql.end();
    }
  },
);
