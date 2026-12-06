"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { appNavGroups, CUSTOM_MENU, MAX_MENU_SEPARATORS, MENU_SEPARATOR } from "@/lib/nav";

export async function saveMenuOrder(value: string[]) {
  const session = await requireSession();
  const allowed = new Set(appNavGroups({role:"owner",proposals:true,tasks:true,prospecting:true,campaigns:true,mailbox:true,agenda:true,recurring:true}).flatMap(group=>group.items.map(item=>item.href)));
  const order = z.array(z.string()).max(allowed.size + MAX_MENU_SEPARATORS + 1).parse(value);
  const custom = order[0] === CUSTOM_MENU;
  const entries = custom ? order.slice(1) : order;
  const links = entries.filter((entry) => entry !== MENU_SEPARATOR);
  if (
    links.some((href) => !allowed.has(href)) ||
    new Set(links).size !== links.length ||
    entries.length - links.length > (custom ? MAX_MENU_SEPARATORS : 0)
  ) throw new Error("Ordem inválida.");
  const sql = getSql();
  await sql`update member set menu_order=${sql.array(order)}::text[] where organization_id=${session.organizationId} and user_id=${session.userId}`;
  revalidatePath("/", "layout");
}
