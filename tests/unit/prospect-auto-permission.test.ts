import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { automaticRecipientProblem } from "@/server/prospecting/auto-permission";
import { describe, expect, it } from "vitest";
import { hasExplicitWhatsAppPermission } from "@/server/prospecting/auto-permission";

describe("autorização da empresa para abordagem automática", () => {
  const phone = "5511987654321";
  const now = Date.parse("2026-12-04T10:00:00Z");
  const permission = {
    channel: "whatsapp",
    destination: "(11) 98765-4321",
    allowed: true,
    source: "Aceite no formulário",
    date: "2026-12-03T10:00:00Z",
  };
  it("aceita o telefone correspondente com origem e data", () => {
    expect(hasExplicitWhatsAppPermission([permission], phone, now)).toBe(true);
  });
  it.each([
    [],
    [{ ...permission, channel: "email" }],
    [{ ...permission, destination: "(11) 99999-1111" }],
    [{ ...permission, source: " " }],
    [{ ...permission, date: "inválida" }],
    [{ ...permission, date: "2026-12-05T10:00:00Z" }],
    [permission, { ...permission, allowed: false }],
  ])("bloqueia ausência de aceite válido e revogação", (...entries) => {
    expect(hasExplicitWhatsAppPermission(entries, phone, now)).toBe(false);
  });
});

const dbUrl = new URL(
  process.env.DATABASE_URL || "postgres://localhost/unused",
);
it.runIf(
  dbUrl.hostname === "127.0.0.1" && dbUrl.pathname === "/qa_prospect_cadence",
)(
  "bloqueia recusa, descadastro por telefone equivalente e resposta recebida",
  async () => {
    const sql = getSql(),
      org = randomUUID(),
      company = randomUUID(),
      contact = randomUUID(),
      phone = "5511987654321",
      alias = "551187654321";
    const problem = () =>
      automaticRecipientProblem(sql, org, company, contact, phone);
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
    try {
      await sql`insert into contact(id,organization_id,name,phone,wa_identity) values(${contact},${org},'QA',${phone},${contact})`;
      await sql`insert into prospect_company(id,organization_id,name,phone,permissions,contact_id)
      values(${company},${org},'QA',${phone},${sql.json([{ channel: "whatsapp", destination: phone, allowed: true, source: "Teste", date: "2022-01-01" }])}::jsonb,${contact})`;
      await sql`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${org},${phone},true,'Teste')`;
      expect(await problem()).toBeNull();
      await sql`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${org},${alias},false,'Teste')`;
      expect(await problem()).toContain("descadastro");
      await sql`delete from wa_marketing_permission where organization_id=${org} and phone=${alias}`;
      await sql`insert into prospect_cadence_refusal(organization_id,channel,destination,source) values(${org},'whatsapp',${phone},'Teste')`;
      expect(await problem()).toContain("recusa");
      await sql`delete from prospect_cadence_refusal where organization_id=${org}`;
      await sql`insert into conversation(id,organization_id,contact_id) values(${contact},${org},${contact})`;
      await sql`insert into message(id,organization_id,conversation_id,direction,text) values(${randomUUID()},${org},${contact},'in','Olá')`;
      expect(await problem()).toContain("relacionamento");
    } finally {
      await sql`delete from organization where id=${org}`;
    }
  },
);
