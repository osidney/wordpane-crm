import { describe, it, expect } from "vitest";
import {
  editorialSummary,
  legacySocialLink,
  socialSection,
} from "@/lib/social-hub";
import {
  appNavGroups,
  isNavActive,
  orderNavGroups,
  CUSTOM_MENU,
} from "@/lib/nav";
import { pageModule } from "@/lib/auth/crm-access";

describe("Redes sociais", () => {
  it("preserva a posição antiga sem duplicar automações", () => {
    const groups = appNavGroups({
      role: "owner",
      instagramAutomations: true,
      marketing: true,
    });
    const list = orderNavGroups(groups, [
      CUSTOM_MENU,
      "/automacoes-instagram",
      "/inbox",
    ]).flatMap((g) => g.items);
    expect(list[0]?.href).toBe("/redes-sociais");
    expect(list.filter((i) => i.label === "Redes sociais")).toHaveLength(1);
    expect(list.some((i) => i.href === "/automacoes-instagram")).toBe(false);
    expect(isNavActive("/automacoes-instagram", "/redes-sociais")).toBe(true);
    expect(pageModule("/redes-sociais")).toBe("marketing");
  });
  it("não concede o Estúdio ao administrador de automações", () => {
    const admin = appNavGroups({
      role: "admin",
      instagramAutomations: true,
      marketing: false,
    }).flatMap((g) => g.items);
    expect(admin.find((i) => i.label === "Redes sociais")?.href).toBe(
      "/automacoes-instagram",
    );
    expect(
      appNavGroups({ role: "member" })
        .flatMap((g) => g.items)
        .some((i) => i.label === "Redes sociais"),
    ).toBe(false);
  });
  it("preserva os destinos e parâmetros dos links da Agenda", () => {
    expect(
      legacySocialLink({ section: "social", post: "a", keyId: "b&c" }),
    ).toBe("/redes-sociais?section=biblioteca&post=a&keyId=b%26c");
    expect(legacySocialLink({ section: "social", job: "a", keyId: "b" })).toBe(
      "/redes-sociais?section=equipe&job=a&keyId=b",
    );
    expect(legacySocialLink({ section: "comments" })).toBe(
      "/redes-sociais?section=comentarios",
    );
    expect(
      legacySocialLink({ section: "social", adsError: "auth" }),
    ).toBeNull();
    expect(legacySocialLink({ section: "traffic" })).toBeNull();
    expect(socialSection("inválida")).toBe("visao-geral");
  });
  it("separa rascunhos de agendadas e ordena por instante sem alterar a biblioteca", () => {
    const entries = [
      "scheduled",
      "published",
      "draft",
      "scheduled",
      "partial",
      "cancelled",
    ].map((state, i) => ({
      state,
      document: { schedule: i ? "2027-01-04" : "2027-01-05" },
    }));
    const result = editorialSummary(entries);
    expect(result).toMatchObject({ published: 1, drafts: 1, scheduled: 2 });
    expect(result.next).toEqual([entries[3], entries[0]]);
    expect(result.review).toEqual([entries[4]]);
  });
});
