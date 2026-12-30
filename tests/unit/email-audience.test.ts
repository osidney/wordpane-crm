import { describe, it, expect } from "vitest";
import {
  audienceCommand,
  matchesAudience,
  previewAudience,
  recipientStatus,
  segmentAudience,
  uf,
  type AudienceContact,
  type AudienceFilter,
  type AudienceRule,
} from "@/lib/email-marketing/audience";

const tag = { id: "1e574452-de81-451d-9a1e-f39525b5b9a8", name: "Newsletter" };
const base: AudienceContact = {
  contactId: "c1",
  name: "João",
  email: "contato@example.com",
  city: "Curitiba",
  region: "PR",
  orders: 2,
  days: 90,
  tags: [tag],
  status: "yes",
};
const rule: AudienceRule = { field: "tag", inverse: false, value: tag.id };
const all: AudienceFilter = { match: "all", rules: [] };

describe("Segmentação de e-mail", () => {
  it("aplica a condição em todas ou em qualquer regra e considera os limites inclusivos", () => {
    const rules: AudienceRule[] = [
      rule,
      { field: "orders", inverse: false, value: 2 },
      { field: "days", inverse: false, value: 90 },
      { field: "region", inverse: false, value: "PR" },
    ];
    expect(matchesAudience(base, { match: "all", rules })).toBe(true);
    const inverted = rules.map((r) => ({ ...r, inverse: true }));
    expect(matchesAudience(base, { match: "any", rules: inverted })).toBe(false);
    expect(matchesAudience({ ...base, days: 91 }, { match: "any", rules: inverted })).toBe(true);
    expect(matchesAudience({ ...base, orders: 1 }, { match: "all", rules })).toBe(false);
    expect(matchesAudience({ ...base, tags: [] }, { match: "all", rules })).toBe(false);
  });
  it("não toma campos ausentes por uma região diferente ou compra antiga", () => {
    expect(
      matchesAudience(
        { ...base, days: null, region: "" },
        {
          match: "any",
          rules: [
            { field: "days", value: 90, inverse: true },
            { field: "region", value: "PR", inverse: true },
          ],
        },
      ),
    ).toBe(false);
    expect(uf("  sao paulo ")).toBe("SP");
    expect(uf("RS")).toBe("RS");
  });
  it("exige consentimento explícito, aplica bloqueios e não usa a permissão do WhatsApp", () => {
    const granted = { valid: true, blocked: false, consented: true };
    expect(recipientStatus({ ...granted, reason: "unsubscribe" })).toBe("out");
    expect(recipientStatus({ ...granted, reason: "complaint" })).toBe("complaint");
    expect(recipientStatus({ ...granted, reason: "bounce" })).toBe("bounce");
    expect(recipientStatus({ ...granted, consented: false })).toBe("missing");
    expect(recipientStatus({ ...granted, blocked: true })).toBe("blocked");
    expect(recipientStatus({ ...granted, valid: false })).toBe("invalid");
    expect(recipientStatus(granted)).toBe("yes");
  });
  it("deduplica só os contatos aptos dentro da lista antes de pesquisar ou paginar", () => {
    const rows = segmentAudience(
      [
        { ...base, contactId: "c0", tags: [] },
        { ...base, contactId: "cx", status: "missing" },
        base,
        { ...base, contactId: "c2", name: "Ana" },
      ],
      { ...all, rules: [rule] },
    );
    expect(rows.map((c) => c.status)).toEqual(["missing", "yes", "duplicate"]);
    const result = previewAudience(rows, { op: "preview", filter: all, page: 2, search: "anA", tab: "no" });
    expect(result.rows.map((c) => c.contactId)).toEqual(["c2"]);
    expect(result.page).toBe(1);
    expect(result.counts).toMatchObject({ missing: 1, yes: 1, duplicate: 1 });
    const more = Array.from({ length: 13 }, (_, i) => ({ ...base, contactId: String(i) }));
    expect(
      previewAudience(more, { op: "preview", filter: all, page: 2, search: "joao", tab: "yes" }).rows,
    ).toHaveLength(1);
  });
  it("rejeita filtros adulterados e permissão sem comprovante", () => {
    const body = { op: "save", name: "VIP", filter: all };
    expect(
      audienceCommand.safeParse({ ...body, filter: { ...all, rules: Array(6).fill(rule) } }).success,
    ).toBe(false);
    expect(
      audienceCommand.safeParse({ ...body, filter: { ...all, rules: [{ ...rule, value: "bad" }] } }).success,
    ).toBe(false);
    const grant = {
      op: "grant",
      contactId: "c1",
      email: "ana@example.com",
      evidence: { source: "Lista", date: "2025-01-01", confirmed: true },
    };
    expect(
      audienceCommand.safeParse({ ...grant, evidence: { ...grant.evidence, confirmed: false } }).success,
    ).toBe(false);
    expect(
      audienceCommand.safeParse({ ...grant, evidence: { ...grant.evidence, date: "2999-01-01" } }).success,
    ).toBe(false);
    expect(audienceCommand.safeParse(grant).success).toBe(true);
  });
});
