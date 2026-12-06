import type { ReactNode } from "react";
import { requireCrmPage } from "@/server/access/page";

export default async function ModuleLayout({ children }: { children: ReactNode }) {
  await requireCrmPage("prospecting");
  return children;
}
