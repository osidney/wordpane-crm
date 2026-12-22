import type { NavGroup } from "./nav";

// The drawer already applies module permissions, visibility and personal ordering.
export function pwaShortcuts(groups: NavGroup[]) {
  return groups.flatMap(group => group.items).slice(0, 4);
}
