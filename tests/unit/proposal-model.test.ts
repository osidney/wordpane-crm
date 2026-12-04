import {describe,expect,it} from "vitest";
import {proposalInput,total} from "@/lib/proposals";

const draft = {
  contactId: "ct_demo",
  title: "Implantação",
  billingType: "PIX",
  validUntil: "2026-12-10",
  dueDate: "2026-12-12",
  visibleFields: ["email"],
  items: [
    { name: "Serviço", quantity: 3, unitCents: 1990 },
    { name: "Produto", quantity: 1, unitCents: 9999 },
  ],
};

describe("composição comercial da proposta", () => {
  it("calcula itens manuais e de catálogo em centavos", () => {
    const parsed = proposalInput.parse(draft);
    expect(total(parsed.items)).toBe(15969);
    expect(parsed.items[0]?.productId).toBeNull();
  });
  it("recusa prazos impossíveis e valores fora da faixa suportada pelo faturamento", () => {
    expect(proposalInput.safeParse({...draft,dueDate:"2026-12-09"}).success).toBe(false);
    expect(proposalInput.safeParse({...draft,validUntil:"2026-02-30"}).success).toBe(false);
    expect(proposalInput.safeParse({...draft,items:[{name:"Item",quantity:100000,unitCents:2147483647}]}).success).toBe(false);
    expect(proposalInput.safeParse({...draft,items:[{name:"Item",quantity:1,unitCents:0}]}).success).toBe(false);
  });
  it("mantém campos privativos fora das opções públicas", () => {
    expect(proposalInput.safeParse({...draft,visibleFields:["people","notes"]}).success).toBe(false);
    expect(proposalInput.safeParse({...draft,visibleFields:[]}).success).toBe(true);
  });
});
