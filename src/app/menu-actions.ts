"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import {
  CUSTOM_MENU,
  MENU_GROUP,
  MAX_MENU_GROUPS,
  validGroupName,
  MAX_MENU_SEPARATORS,
  MENU_HREFS,
  MENU_SEPARATOR,
} from "@/lib/nav";

export async function saveMenuOrder(value: string[], pinned?: string[]) {
  const session = await requireSession();
  const allowed = new Set(MENU_HREFS);
  const order = z
    .array(z.string())
    .max(allowed.size + MAX_MENU_SEPARATORS + MAX_MENU_GROUPS + 1)
    .parse(value);
  const custom = order[0] === CUSTOM_MENU;
  const entries = custom ? order.slice(1) : order;
  const headings = entries.filter((e) => e.startsWith(MENU_GROUP));
  const names = headings.map((e) => e.slice(MENU_GROUP.length));
  if (
    names.length &&
    (!custom ||
      !entries[0]?.startsWith(MENU_GROUP) ||
      names.length > MAX_MENU_GROUPS ||
      names.some((name) => !validGroupName(name)) ||
      new Set(names.map((n) => n.toLocaleLowerCase("pt-BR"))).size !==
        names.length)
  )
    throw Error("Menus inválidos.");
  const links = entries.filter(
    (entry) => entry !== MENU_SEPARATOR && !entry.startsWith(MENU_GROUP),
  );
  const favorites = z
    .array(z.string())
    .max(allowed.size)
    .optional()
    .parse(pinned);
  if (favorites?.some((path) => !allowed.has(path)))
    throw Error("Favorito inválido.");
  if (
    links.some((href) => !allowed.has(href)) ||
    new Set(links).size !== links.length ||
    entries.length - links.length - names.length >
      (custom ? MAX_MENU_SEPARATORS : 0)
  )
    throw new Error("Ordem inválida.");
  const sql = getSql();
  await sql.begin(async (tx) => {
    if (favorites)
      await tx`insert into crm_preference(organization_id,section,subject,value)
      values(${session.organizationId},'menu-favorites',${session.userId},${JSON.stringify([...new Set(favorites)])}::text::jsonb)
      on conflict(organization_id,section,subject) do update set value=excluded.value,updated_at=now(),revision=crm_preference.revision+1`;
    await tx`update member set menu_order=${tx.array(order)}::text[] where organization_id=${session.organizationId} and user_id=${session.userId}`;
    await tx`insert into crm_preference(organization_id,section,subject,value)
      values(${session.organizationId},'menu-manual',${session.userId},to_jsonb(${order.length > 0}::boolean))
      on conflict(organization_id,section,subject) do update set value=excluded.value,updated_at=now(),revision=crm_preference.revision+1`;
  });
  revalidatePath("/", "layout");
}

export async function saveMenuFavorites(value: string[]) {
  const session = await requireSession();
  const allowed = new Set(MENU_HREFS);
  const favorites = z.array(z.string()).max(allowed.size).parse(value);
  if (favorites.some((href) => !allowed.has(href)))
    throw Error("Favorito inválido.");
  await getSql()`insert into crm_preference(organization_id,section,subject,value)
    values(${session.organizationId},'menu-favorites',${session.userId},${JSON.stringify([...new Set(favorites)])}::text::jsonb)
    on conflict(organization_id,section,subject) do update set value=excluded.value,updated_at=now(),revision=crm_preference.revision+1`;
  revalidatePath("/", "layout");
}
