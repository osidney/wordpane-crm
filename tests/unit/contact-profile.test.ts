import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import {
  contactProfileSchema,
  emptyContactProfile,
  webLink,
} from "@/lib/contact-profile";
import {
  readContactProfile,
  writeContactProfile,
} from "@/server/contact-profile";
import { readProfile, saveProfile } from "@/server/asaas/profile";

it("normaliza links e documento e valida pessoas adicionais", () => {
  expect(webLink.parse("empresa.com.br")).toBe("https://empresa.com.br/");
  for (const url of [
    "javascript:alert(1)",
    "data:text/html,x",
    "https://user:pass@example.test",
  ])
    expect(webLink.safeParse(url).success).toBe(false);
  expect(
    contactProfileSchema.parse({
      kind: "company",
      cpfCnpj: "11.222.333/0001-81",
    }).cpfCnpj,
  ).toBe("11222333000181");
  expect(
    contactProfileSchema.safeParse({ people: [{ name: "Vendas" }] }).success,
  ).toBe(false);
});
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.CONTACT_PROFILE_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
  /^\/qa_contacts_\w+$/.test(url.pathname);
describe.runIf(enabled)("Ficha, identidade e pagador", () => {
  const org = randomUUID();
  const id = randomUUID();
  const other = randomUUID();
  const name = "Empresa de teste";
  const phone = "5551999990100";
  const payer = {
    name,
    phone: phone.slice(2),
    cpfCnpj: "11222333000181",
    email: "financeiro@example.test",
    postalCode: "90000000",
    address: "Rua A",
    addressNumber: "24",
    complement: "",
    province: "Centro",
    city: "Porto Alegre",
    state: "RS",
  };
  beforeAll(async () => {
    const sql = getSql();
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
    await sql`insert into contact(id,organization_id,name,phone,wa_identity) values(${id},${org},${name},${phone},${"uazacct:loja:" + phone}),(${other},${org},'Outra conta',${phone},${phone})`;
  });
  afterAll(async () => {
    await getSql()`delete from organization where id=${org}`;
  });
  it("aproveita o cadastro preexistente, edita sem perder o vínculo Uazapi e preserva o pagador distinto", async () => {
    await saveProfile(org, id, payer);
    const old = (await readContactProfile(org, id))!;
    expect(old.profile).toMatchObject({
      kind: "company",
      cpfCnpj: payer.cpfCnpj,
      email: payer.email,
    });
    expect(await readContactProfile(other, id)).toBeNull();
    const nextPhone = "5551999990200";
    const form = {
      ...old.contact,
      phone: nextPhone,
      notes: "Nota",
      revision: old.revision,
      profile: {
        ...old.profile,
        address: "Rua B",
        people: [
          {
            name: "Alice",
            email: "alice@example.test",
            role: "Diretora",
            phone: "",
          },
        ],
      },
    };
    const updated = await writeContactProfile(org, id, form);
    expect(updated.profile.people[0]?.role).toBe("Diretora");
    expect(await readProfile(org, id)).toMatchObject({
      address: "Rua B",
      phone: nextPhone,
    });
    const [result] =
      await getSql()`select wa_identity,directory_profile::text as stored from contact where id=${id}`;
    expect(result!.wa_identity).toBe("uazacct:loja:" + nextPhone);
    expect(result!.stored).not.toContain("Rua B");
    await expect(writeContactProfile(org, id, form)).rejects.toMatchObject({
      status: 409,
    });
    const separate = {
      ...payer,
      name: "Pagador terceiro",
      cpfCnpj: "12345678909",
    };
    await saveProfile(org, id, separate);
    const current = (await readContactProfile(org, id))!;
    expect(current.profile.cpfCnpj).toBe(payer.cpfCnpj);
    await writeContactProfile(org, id, {
      ...form,
      revision: current.revision,
      profile: { ...current.profile, address: "Rua C" },
    });
    expect(await readProfile(org, id)).toEqual(separate);
    expect((await readContactProfile(org, id))!.profile.address).toBe("Rua C");
  });
  it("recusa colisão na mesma conta e preserva identidades sociais", async () => {
    const sql = getSql();
    const social = randomUUID(),
      duplicate = randomUUID();
    await sql`insert into contact(id,organization_id,name,channel,phone,wa_identity) values(${social},${org},'Instagram','instagram',null,'ig:101'),(${duplicate},${org},'WhatsApp','whatsapp','5511999993000','5511999993000')`;
    async function patch(target: string) {
      const prev = (await readContactProfile(org, target))!;
      return writeContactProfile(org, target, {
        ...prev.contact,
        phone: "5511999993000",
        notes: "",
        profile: emptyContactProfile(),
        revision: prev.revision,
      });
    }
    await expect(patch(other)).rejects.toMatchObject({ status: 409 });
    await patch(social);
    expect(
      (await sql`select wa_identity from contact where id=${social}`)[0]!
        .wa_identity,
    ).toBe("ig:101");
  });
});
