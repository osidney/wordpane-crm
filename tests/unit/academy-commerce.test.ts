import { test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { emptyPlan } from "@/lib/commerce";
import {
  save,
  saveSchool,
  school,
  offers,
  checkout,
  buy,
} from "@/server/academy/commerce";
import type { PortalMember } from "@/server/customer-portal/access";
const pg = postgres("postgres://postgres:postgres@127.0.0.1:5432/vocero", {
  max: 1,
  connection: { search_path: "pg_temp,pg_catalog" },
  onnotice: () => {},
});
vi.mock("@/lib/db", () => ({ getSql: () => pg }));
vi.mock("@/server/branding", () => ({
  getBranding: async () => ({ name: "Escola" }),
}));
vi.mock("@/server/proposals/issuer", () => ({ readIssuer: async () => null }));
vi.mock("@/server/contact-profile", () => ({
  readContactProfile: async () => ({ profile: {}, contact: { name: "Teste" } }),
}));
vi.mock("@/lib/crypto", () => ({ encryptSecret: (x: string) => ({ x }) }));
const course = "22222222-2222-4222-9222-111111111111";
const offer = {
  action: "offer",
  plan: "p",
  enabled: true,
  courses: [course],
  coupon: " abc10 ",
  percent: 10,
  expires: null,
  revision: null,
};
test("cupom e preço são controlados pelo servidor", () => {
  expect(save.parse(offer)).toMatchObject({ coupon: "ABC10" });
  expect(save.safeParse({ ...offer, percent: 100 }).success).toBe(false);
  expect(
    buy.safeParse({
      plan: "p",
      revision: course,
      coupon: "abcd",
      price: 100,
      discount: 95,
    }).success,
  ).toBe(false);
});
test.runIf(process.env.ACADEMY_LOCAL_TEST === "1")(
  "pacote, cupom e contrato em banco temporário",
  async () => {
    try {
      await pg.unsafe(`create temp table organization(id text primary key);
create temp table settings_module(organization_id text,module text);
create temp table customer_portal_member(organization_id text,id text,contact_id text,active boolean,role text);
create temp table contact(organization_id text,id text,archived_at timestamptz);
create temp table academy_course(organization_id text,id uuid,data jsonb,primary key(organization_id,id));
create temp table commerce_plan(organization_id text,id text,data jsonb,published boolean,primary key(organization_id,id));
create temp table commerce_contract(id text,organization_id text,contact_id text,plan_id text,external_id text,parent_id text,state text,snapshot jsonb,body text,body_hash text,starts_on date,ends_on date,minimum_until date);
create temp table commerce_order(organization_id text,id text,contract_id text,environment text,state text,part text,amount int,due date,recurring boolean);
create temp table commerce_bill(organization_id text,order_id text,environment text,due date,amount int,status text);
insert into organization values ('a'),('b');
insert into contact values ('a','x',null);
insert into customer_portal_member values('a','m','x',true,'manager');`);
      await pg.unsafe(
        readFileSync("drizzle/0207_academy_commerce.sql", "utf8")
          .replaceAll("CREATE TABLE", "CREATE TEMP TABLE")
          .replace("CREATE VIEW", "CREATE TEMP VIEW"),
      );
      await pg`insert into academy_course values('a',${course},'{"title":"Treinamento","published":true}')`;
      await pg`insert into commerce_plan values('a','p',${JSON.stringify({ ...emptyPlan, name: "Plano", mode: "direct", automatic: true, price: 5000 })}::text::jsonb,true)`;
      const brand = {
        name: "Academia",
        headline: "Boas-vindas",
        accent: "#008844",
        banner: "https://example.org/banner.png",
      };
      await saveSchool("a", { action: "brand", ...brand });
      expect(await school("a")).toMatchObject(brand);
      expect(await school("b")).toBeNull();
      expect(
        save.safeParse({ ...brand, action: "brand", banner: "javascript:test" })
          .success,
      ).toBe(false);
      await saveSchool("a", save.parse(offer));
      expect(await offers("b")).toHaveLength(0);
      const [bundle] = await offers("a");
      expect(bundle?.titles).toEqual(["Treinamento"]);
      const m = {
        org: "a",
        contactId: "x",
        id: "m",
        role: "manager",
      } as PortalMember;
      const request = buy.parse({
        plan: "p",
        revision: bundle!.revision,
        coupon: "abc10",
        price: 5000,
      });
      await expect(
        checkout(m, { ...request, coupon: "INVALID" }),
      ).rejects.toThrow(/Cupom/);
      await expect(checkout(m, { ...request, price: 1 })).rejects.toThrow(
        /catálogo/,
      );
      await expect(
        checkout({ ...m, role: "support" }, request),
      ).rejects.toThrow(/catálogo/);
      await pg`update academy_offer set expires=current_date-2`;
      await expect(checkout(m, request)).rejects.toThrow(/Cupom/);
      await pg`update academy_offer set expires=null`;
      await checkout(m, request);
      const [signed] = await pg`select body from commerce_contract`;
      expect(signed?.body).toContain("Treinamento");
      expect(signed?.body).toContain("ABC10");
      const other = "22222222-2222-4222-9222-111111111112";
      await pg`insert into academy_course values('a',${other},'{"title":"Extra","published":true}')`;
      await expect(
        saveSchool(
          "a",
          save.parse({
            ...offer,
            courses: [other],
            revision: bundle!.revision,
          }),
        ),
      ).rejects.toThrow(/contratos/);
      await expect(checkout(m, request)).rejects.toThrow(/contratação/);
      expect(
        await pg`select state,(snapshot->>'price')::int price from commerce_contract`,
      ).toMatchObject([{ state: "pending", price: 4500 }]);
    } finally {
      await pg.end();
    }
  },
);
