import { describe, expect, it } from "vitest";
import { acceptsCampaigns, consentEvidence, todayInBrazil } from "@/lib/campaign-consent";

describe("autorização de campanhas", () => {
  it("exige uma resposta explícita", () => {
    expect(acceptsCampaigns("  QUERO receber campanhas! ")).toBe(true);
    for (const text of ["sim","Não quero receber campanhas","Quero receber campanhas?", "SAIR",null])
      expect(acceptsCampaigns(text)).toBe(false);
  });
  it("exige confirmação, origem e data de aceite válida", () => {
    const evidence = {confirmed:true,source:"Loja física",date:todayInBrazil()};
    expect(consentEvidence.safeParse(evidence).success).toBe(true);
    for (const patch of [{confirmed:false},{source:"  "},{date:"2026-02-30"},{date:"2999-01-01"}])
      expect(consentEvidence.safeParse({...evidence,...patch}).success).toBe(false);
  });
});
