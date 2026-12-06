import { beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_MENU, MENU_SEPARATOR } from "@/lib/nav";

const state = vi.hoisted(() => ({
  update: Object.assign(vi.fn(), { array: (entries: string[]) => entries }),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => ({ organizationId: "team", userId: "person" }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => state.update }));
vi.mock("next/cache", () => ({ revalidatePath: state.revalidate }));

import { saveMenuOrder } from "@/app/menu-actions";

describe("Salvar ordem do menu", () => {
  beforeEach(() => vi.clearAllMocks());

  it("salva a Caixa de e-mail e os separadores no menu do usuário", async () => {
    const order = [CUSTOM_MENU, "/meu-dia", "/emails", MENU_SEPARATOR, "/inbox"];
    await saveMenuOrder(order);
    expect(state.update).toHaveBeenCalledWith(expect.anything(), order, "team", "person");
    expect(state.revalidate).toHaveBeenCalledWith("/", "layout");
  });

  it("rejeita uma entrada desconhecida sem alterar o menu", async () => {
    await expect(saveMenuOrder([CUSTOM_MENU, "/desconhecido"])).rejects.toThrow("Ordem inválida.");
    expect(state.update).not.toHaveBeenCalled();
  });
});
