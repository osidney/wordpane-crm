"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { appNavGroups } from "@/lib/nav";

export async function saveMenuOrder(value: string[]) {
  const session = await requireSession();
  const allowed = new Set(appNavGroups({role:"owner",proposals:true,tasks:true,prospecting:true,campaigns:true,agenda:true,recurring:true}).flatMap(group=>group.items.map(item=>item.href)));
  const order = z.array(z.string().refine(path=>allowed.has(path))).max(allowed.size).parse(value);
  if (new Set(order).size !== order.length) throw new Error("Ordem inválida.");
  const sql = getSql();
  await sql`update member set menu_order=${sql.array(order)}::text[] where organization_id=${session.organizationId} and user_id=${session.userId}`;
  revalidatePath("/", "layout");
}
