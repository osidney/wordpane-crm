import { canUseModule } from "./auth/crm-access";
import { isVerticalId } from "./verticals";

// Conta só módulos ativos e distintos que a pessoa pode consultar.
export function showBusinessHub(user: Parameters<typeof canUseModule>[0], active: readonly string[]) {
  const visible = new Set<string>();
  for (const id of active) {
    if ((id === "gym" || isVerticalId(id)) && canUseModule(user, id)) visible.add(id);
    if (visible.size >= 2) return true;
  }
  return false;
}
