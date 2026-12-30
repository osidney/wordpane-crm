import { lowestPrice } from "@/app/cardapio/[slug]/portal";
import { moneyFood, priceFoodCart } from "@/lib/food";
import { interactiveSchema } from "@/lib/uazapi-interactive";
import type { FoodDeskView, FoodDraftInput } from "@/server/food/conversation";
import type { ShopDraft } from "./shop-draft";

export type MenuInput = Extract<FoodDraftInput, { mode: "menu" | "cart" | "selection" }>;

export function menuDraft({ shop, menu }: Pick<FoodDeskView, "shop" | "menu">, input: MenuInput, url: string): ShopDraft {
  const lines = [shop.name];
  const selected = input.mode === "selection";
  const cart = input.mode === "cart";
  const foodAction = selected ? "Ver opções e pedir" : cart ? "Revisar sacola" : "Abrir cardápio";
  if (input.mode === "selection") {
    lines.push("Separei estas opções para você.", "");
    for (const id of input.selection) {
      const product = menu.find(p => p.id === id);
      if (!product) continue;
      const optional = product.recipe.sizes.length || product.recipe.groups.length;
      lines.push("• " + product.name + " · " + (optional ? "a partir de " : "") + lowestPrice(product));
    }
  } else if (input.mode === "cart") {
    const priced = priceFoodCart(input.items, menu);
    lines.push("Confira a sua sacola antes de finalizar.", "");
    for (const row of priced.lines) {
      lines.push([row.qty + "× " + row.name, row.size, row.extras.join(", "), moneyFood(row.qty * row.cents)].filter(Boolean).join(" · "));
    }
    lines.push("Subtotal sem entrega · " + moneyFood(priced.subtotal));
  } else lines.push("Confira nosso cardápio e escolha o que deseja pedir.");

  const options = [shop.delivery && "Entrega", shop.pickup && "Retirada"].filter(Boolean).join(" ou ");
  lines.push("", [options, shop.open ? "Preparo em cerca de " + shop.prep + " min" :
    shop.scheduled && !shop.paused ? "Agende para outro horário" : "Fechado agora"].filter(Boolean).join(" · "));
  lines.push(foodAction, url);
  return {
    title: (cart ? "Sacola" : selected ? "Lista" : "Cardápio") + " · " + shop.name,
    text: lines.join("\n"), foodAction, url, imageUrl: shop.logo,
  };
}

// Se o canal ou o texto não comportar o botão, o rascunho normal continua intacto.
export function foodButtonDraft(text: string, selection?: ShopDraft) {
  if (!selection?.url || !selection.foodAction || !text.endsWith("\n" + selection.foodAction + "\n" + selection.url)) return;
  const body = text.slice(0, -selection.url.length - selection.foodAction.length - 2).trim();
  const parsed = interactiveSchema.safeParse({
    type: "buttons", text: body, buttons: [{ text: selection.foodAction, id: selection.url, type: "URL" }],
  });
  return parsed.success && parsed.data.type === "buttons" ? parsed.data : undefined;
}
