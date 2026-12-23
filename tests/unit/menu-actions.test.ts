import { beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_MENU, MENU_SEPARATOR } from "@/lib/nav";

const state = vi.hoisted(() => ({
  update: Object.assign(vi.fn(), { begin: (callback: (tx: unknown) => Promise<void>) => callback(state.update), array: (entries: string[]) => entries }),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => ({ organizationId: "team", userId: "person" }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => state.update }));
vi.mock("next/cache", () => ({ revalidatePath: state.revalidate }));

import { saveMenuOrder, saveMenuFavorites } from "@/app/menu-actions";

describe("Salvar ordem do menu", () => {
  beforeEach(() => vi.clearAllMocks());

  it("salva a Caixa de e-mail e os separadores no menu do usuário", async () => {
    const order = [CUSTOM_MENU, "/meu-dia", "/emails", MENU_SEPARATOR, "/inbox"];
    await saveMenuOrder(order);
    expect(state.update).toHaveBeenCalledWith(expect.anything(), order, "team", "person");
    expect(state.update).toHaveBeenCalledWith(expect.anything(), "team", "person", true);
    expect(state.revalidate).toHaveBeenCalledWith("/", "layout");
  });

  it("salva favoritos distintos no escopo da equipe e da pessoa", async () => {
    await saveMenuFavorites(["/emails", "/emails"]);
    expect(state.update).toHaveBeenCalledWith(expect.anything(), "team", "person", '["/emails"]');
    await expect(saveMenuFavorites(["/inexistente"])).rejects.toThrow("Favorito inválido.");
    expect(state.update).toHaveBeenCalledTimes(1);
  });

  it("rejeita uma entrada desconhecida sem alterar o menu", async () => {
    await expect(saveMenuOrder([CUSTOM_MENU, "/desconhecido"])).rejects.toThrow("Ordem inválida.");
    expect(state.update).not.toHaveBeenCalled();
  });
});

it("valida grupos, favoritos e destinos antes de gravar a organização pessoal",async()=>{
  vi.clearAllMocks();
  for(const invalid of [["@grupo:"],["@grupo:Vendas","/inbox","@grupo:vendas"],["@grupo:Vendas","/inbox","/inbox"],["@grupo:Vendas","/fora"]]){
    await expect(saveMenuOrder([CUSTOM_MENU,...invalid])).rejects.toThrow();
  }
  await expect(saveMenuOrder([],["/fora"])).rejects.toThrow();
  expect(state.update).not.toHaveBeenCalled();
  const order=[CUSTOM_MENU,"@grupo:Meu setor","/contacts",MENU_SEPARATOR,"/inbox"];
  await saveMenuOrder(order,["/agenda"]);
  expect(state.update).toHaveBeenCalledWith(expect.anything(),order,"team","person");
  expect(state.update).toHaveBeenCalledWith(expect.anything(),"team","person",'["/agenda"]');
});
