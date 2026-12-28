import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import {
  commercialCommand,
  type CommercialSelection,
} from "@/lib/prospect-commercial";
import { checkCommercialAccess } from "@/server/prospecting/commercial-batch";
import {
  planConversion,
  type Candidate,
  type Person,
  type Offer,
} from "@/server/prospecting/commercial-plan";

const first: Candidate = {
  id: randomUUID(),
  name: "Primeira",
  phone: "(11) 99999-0001",
  whatsapp: null,
  cnpj: null,
  email: "contact@example.org",
  website: null,
  contact_id: null,
  lead_id: null,
  status: "new",
  search_id: null,
};
const found: Person = {
  id: "contact",
  name: first.name,
  phone: "5511999990001",
  email: first.email,
  cnpj: null,
  available: true,
};
const prior: Offer = {
  id: "lead",
  company_id: null,
  is_primary: true,
  owner_id: "previous",
  contact_id: "contact",
  available: true,
  matches: true,
};
const selection: CommercialSelection = {
  ids: [first.id],
  labelIds: [],
  ownerIds: ["seller1", "seller2"],
  deal: {
    service: "Campanha",
    funnelId: "principal",
    stageId: "initial",
    cycle: "monthly",
  },
};

describe("conversão comercial", () => {
  it("exige confirmação da prévia e limita a seleção a 100 empresas únicas", () => {
    expect(
      commercialCommand.safeParse({ ...selection, action: "preview" }).success,
    ).toBe(true);
    expect(
      commercialCommand.safeParse({
        ...selection,
        action: "apply",
        requestId: randomUUID(),
      }).success,
    ).toBe(false);
    expect(
      commercialCommand.safeParse({
        ...selection,
        action: "preview",
        ids: [first.id, first.id],
      }).success,
    ).toBe(false);
    expect(
      commercialCommand.safeParse({
        ...selection,
        action: "preview",
        ids: Array.from({ length: 101 }, () => randomUUID()),
      }).success,
    ).toBe(false);
  });
  it("trava conversões fora do escopo da equipe e separa acesso a contatos e funil", () => {
    const session = {
      role: "member",
      organizationId: "org",
      userId: "user",
      access: {
        memberId: "me",
        confidential: false,
        policy: {
          scope: "all" as const,
          triage: true,
          actions: [],
          modules: {
            prospecting: "operate" as const,
            contacts: "operate" as const,
            pipeline: "read" as const,
          },
        },
      },
    };
    expect(() => checkCommercialAccess(session, false)).not.toThrow();
    expect(() => checkCommercialAccess(session, true)).toThrow(/permissão/);
    expect(() =>
      checkCommercialAccess(
        { ...session, access: { ...session.access, connectionLimited: true } },
        false,
      ),
    ).toThrow(/permissão/);
  });
  it("reserva a vinculação de um serviço existente à decisão humana", () => {
    expect(
      planConversion(selection, [first], [found], [prior])[0],
    ).toMatchObject({ operation: "link", leadId: "lead", ownerId: "previous" });
    expect(
      planConversion(selection, [first], [found], [prior], true)[0],
    ).toMatchObject({ operation: "skip", status: "duplicate" });
    expect(
      planConversion(
        selection,
        [first],
        [found],
        [{ ...prior, matches: false }],
      )[0],
    ).toMatchObject({
      operation: "create",
      ownerId: "seller1",
      contactId: found.id,
    });
    expect(
      planConversion(
        selection,
        [first],
        [found],
        [{ ...prior, available: false }],
      )[0],
    ).toMatchObject({ operation: "skip", status: "conflict" });
  });
  it("revisa cadastros ambíguos, inclusive quando o WhatsApp difere do telefone", () => {
    const company = { ...first, whatsapp: "11999990002", email: null };
    const another = { ...found, id: "another", phone: "5511999990002" };
    const people = [found, another];
    expect(planConversion(selection, [company], people, [])[0]?.status).toBe(
      "conflict",
    );
    expect(
      planConversion(
        selection,
        [{ ...company, contact_id: found.id }],
        people,
        [],
      )[0]?.contactId,
    ).toBe(found.id);
    expect(
      planConversion(
        selection,
        [company],
        [{ ...found, available: false }],
        [],
      )[0]?.status,
    ).toBe("conflict");
    expect(
      planConversion(
        selection,
        [{ ...company, cnpj: "00000000000191" }],
        [{ ...found, cnpj: "00000000000200" }],
        [],
      )[0]?.status,
    ).toBe("conflict");
  });
  it("distribui somente as novas oportunidades e mantém as linhas bloqueadas fora do rodízio", () => {
    const rows = planConversion(
      selection,
      [
        first,
        { ...first, id: "dup" },
        { ...first, id: "missing", phone: null, email: null },
        { ...first, id: "second", phone: "11999990002", email: null },
        { ...first, id: "third", phone: "11999990003", email: null },
      ],
      [],
      [],
    );
    expect(rows.map((r) => r.status)).toEqual([
      "new",
      "duplicate",
      "conflict",
      "new",
      "new",
    ]);
    expect(rows.map((r) => r.ownerId)).toEqual([
      "seller1",
      null,
      null,
      "seller2",
      "seller1",
    ]);
  });
});
