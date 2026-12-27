import assert from "node:assert/strict";
import { getSql } from "@/lib/db";
import {
  connect,
  salvyPage,
  provision,
  finish,
} from "@/server/salvy/connection";

async function main() {
  assert.equal(
    new URL(process.env.DATABASE_URL ?? "").pathname,
    "/wordpane_salvy_qa",
  );
  const db = getSql();
  const key = "salvy_test_fake_key_for_integration";
  let count = 0,
    fail = false;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://api.salvy.com.br");
    if (options?.method === "POST") {
      count++;
      if (fail) throw new Error("Interrompido após envio");
      return Response.json({
        productType: "mobile-did",
        status: "available",
        name: "Equipe",
        phoneNumber: "+5541963475701",
        id: "did",
      });
    }
    if (url.pathname.endsWith("area-codes"))
      return Response.json({ data: [{ areaCode: 41, available: true }] });
    return Response.json({ data: [], pagination: { page: 1, totalPages: 1 } });
  };
  const org = "qa-salvy",
    other = "qa-outra";
  try {
    await db`insert into organization(id,name) values(${org},'Exemplo'),(${other},'Outra')`;
    await connect(org, key);
    const record =
      await db`select * from salvy_connection where organization_id=${org}`;
    assert(!JSON.stringify(record).includes(key));
    const read = async () => (await salvyPage(org, 1)).connection!;
    const data = await read();
    assert(!JSON.stringify(data).includes(key));
    assert(!(await salvyPage(other, 1)).connection);
    const order = (version: string, id = org) =>
      provision(id, version, { areaCode: 41, name: "Equipe" });
    await assert.rejects(order(data.revision, other));
    const results = await Promise.allSettled([
      order(data.revision),
      order(data.revision),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(count, 1);
    fail = true;
    const next = await read();
    await assert.rejects(order(next.revision));
    const uncertain = await read();
    assert(uncertain.pending);
    await assert.rejects(order(uncertain.revision));
    await assert.rejects(finish(org, uncertain.revision, true));
    assert.equal(count, 2);
    await db`update salvy_connection set pending=jsonb_set(pending,'{started}','0') where organization_id=${org}`;
    await finish(org, uncertain.revision, false);
    await finish(org, (await read()).revision, true);
    assert(!(await salvyPage(org, 1)).connection);
    console.log(
      "Salvy simulada. Isolamento, chave protegida, concorrência, falha incerta e desconexão validados.",
    );
  } finally {
    globalThis.fetch = original;
    await db`delete from organization where id in (${org},${other})`;
    await db.end();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
