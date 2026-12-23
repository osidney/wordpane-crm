import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";

export async function readMenuOrder(session: SessionContext) {
  const [row] = await getSql()`
    select m.menu_order, p.value favorites, custom.value manual from member m
    left join crm_preference p on p.organization_id=m.organization_id and p.section='menu-favorites' and p.subject=m.user_id
    left join crm_preference custom on custom.organization_id=m.organization_id and custom.section='menu-manual' and custom.subject=m.user_id
    where m.organization_id=${session.organizationId} and m.user_id=${session.userId}`;
  return {
    manualMenu: row?.manual === true,
    menuOrder: (row?.menu_order ?? []) as string[],
    menuFavorites: Array.isArray(row?.favorites)
      ? row.favorites.filter((v): v is string => typeof v === "string")
      : undefined,
  };
}
