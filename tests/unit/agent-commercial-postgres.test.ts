import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { assessEvidence } from "@/lib/agent-evidence";
import type { Agent } from "@/lib/agent-team";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { commercialFacts, commercialSnapshot } from "@/server/ai/current-sources";

const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "valida preços e propostas da conversa com PostgreSQL isolado",
  async () => {
    if (
      !url ||
      new URL(url).hostname !== "127.0.0.1" ||
      new URL(url).searchParams.has("host")
    )
      throw Error("Use um banco local descartável.");
    const pg = postgres(url, { max: 1, ...PG_CONNECTION_OPTIONS });
    const org = crypto.randomUUID(),
      other = crypto.randomUUID();
    const contact = crypto.randomUUID(),
      second = crypto.randomUUID(),
      thread = crypto.randomUUID();
    const product = crypto.randomUUID(),
      proposal = crypto.randomUUID();
    const agent: Agent = {
      id: "a",
      name: "Lia",
      role: "SDR",
      enabled: true,
      tone: "",
      model: "",
      knowledge: "",
      instructions: "",
      cost: 0,
      permissions: ["catalog", "offer"],
    };
    // A única conexão mantém todas as leituras reais e os fixtures na mesma transação.
    vi.stubGlobal("__wordpanecrmSql", pg);
    try {
      await pg`begin`;
      await pg`insert into organization (id, name) values (${org}, 'Empresa'), (${other}, 'Outra')`;
      await pg`insert into settings_module (organization_id, module)
      values (${org}, 'proposals'), (${other}, 'proposals') on conflict do nothing`;
      await pg`insert into contact (id, organization_id, wa_identity, name)
      values (${contact}, ${org}, '1234', 'Cliente'), (${second}, ${org}, '5678', 'Outro cliente')`;
      await pg`insert into conversation (id, organization_id, contact_id) values (${thread}, ${org}, ${contact})`;
      await pg`insert into proposal_product (id, organization_id, name, unit_cents, archived_at) values
      (${product}, ${org}, 'Plano 360', 30000, null),
      (gen_random_uuid(), ${org}, 'Plano antigo', 10000, now()),
      (gen_random_uuid(), ${other}, 'Plano externo', 20000, null)`;
      for (const [id, customer, title, days, status, cents] of [
        [proposal, contact, "Aurora", 0, "published", 27000],
        [crypto.randomUUID(), contact, "Expirada", -1, "published", 26000],
        [crypto.randomUUID(), contact, "Rascunho", 1, "draft", 25000],
        [crypto.randomUUID(), second, "Privada", 1, "published", 24000],
      ] as const) {
        await pg`insert into crm_proposal (id, organization_id, contact_id, title, total_cents,
        billing_type, due_date, valid_until, status, content, payer_snapshot)
        values (${id}, ${org}, ${customer}, ${title}, ${cents}, 'PIX', current_date + 15,
          (now() at time zone 'America/Sao_Paulo')::date + ${days}::int, ${status},
          '{"deliveryTerms":"5 dias"}', '{}')`;
      }

      const facts = await commercialFacts(org, agent, thread);
      expect(facts.catalog).toBe("loaded");
      expect(facts.entries).toMatchObject([
        { id: product, kind: "catalog", name: "Plano 360", cents: 30000 },
        { id: proposal, kind: "proposal", name: "Aurora", cents: 27000 },
      ]);
      expect(facts.prompt).toContain("Plano 360");
      expect(facts.prompt).toContain("Proposta Aurora");
      expect(facts.prompt).not.toMatch(
        /antigo|externo|Expirada|Rascunho|Privada/,
      );
      const check = (text: string, reply: string, sources = facts) =>
        assessEvidence({ ...sources, text, reply, hits: [] });
      const price = "Quanto custa o Plano 360?";
      const quote = "Qual o valor da minha proposta?";
      const quoted = "A proposta Aurora é de R$ 270,00 com entrega em 5 dias.";
      expect(
        check(price, "O Plano 360 custa R$ 300,00. Quer uma proposta?").outcome,
      ).toBe("verified");
      expect(check(quote, quoted).outcome).toBe("verified");
      expect(check(quote, "R$ 260,00.").outcome).toBe("blocked");
      expect(check(quote, "R$ 240,00.").outcome).toBe("blocked");
      expect(check(price, "R$ 100,00.").outcome).toBe("blocked");
      expect(check(price, "R$ 200,00.").outcome).toBe("blocked");

      const catalogOnly = await commercialFacts(
        org,
        { ...agent, permissions: ["catalog"] },
        thread,
      );
      expect(catalogOnly.entries).toEqual([facts.entries[0]]);
      expect(check(quote, quoted, catalogOnly).outcome).toBe("blocked");
      expect(await commercialFacts(org, agent)).toEqual(catalogOnly);
      expect(
        await commercialFacts(
          org,
          { ...agent, permissions: ["offer"] },
          thread,
        ),
      ).toEqual({ prompt: "", catalog: "forbidden", entries: [] });
      const isolated = await commercialFacts(other, agent, thread);
      expect(isolated.entries).toMatchObject([
        { name: "Plano externo", kind: "catalog" },
      ]);
      expect(isolated.prompt).not.toMatch(/Aurora|Plano 360/);

      const description = "Atendimento especializado. ".repeat(15) + "Fidelidade de 6 meses.";
      await pg`update proposal_product set description=${description}
        where organization_id=${org} and id=${product}`;
      const updated = await commercialFacts(org, agent, thread);
      expect(updated.prompt).toContain("Fidelidade de 6 meses.");
      const reply = "Plano 360 custa R$ 300,00 com fidelidade de 6 meses.";
      expect(check(price, reply, updated).outcome).toBe("verified");
      await pg`update proposal_product set description=${description.replace("6 meses", "9 meses")}
        where organization_id=${org} and id=${product}`;
      const newer = await commercialFacts(org, agent, thread);
      expect(commercialSnapshot(newer)).not.toBe(commercialSnapshot(updated));
      expect(check(price, reply, newer).outcome).toBe("blocked");
    } finally {
      vi.unstubAllGlobals();
      try {
        await pg`rollback`;
      } finally {
        await pg.end();
      }
    }
  },
);
