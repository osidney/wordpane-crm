import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { notFound } from "next/navigation";
import { canConfigure } from "@/lib/auth/roles";
import { requireSession } from "@/lib/auth/session";
import { academyEnabled } from "@/server/academy/access";
import { Courses } from "./courses";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string }>;
}) {
  const s = await requireSession();
  if (
    !canConfigure(s.role) ||
    !canUseModule(s, "settings", true) ||
    needsConversationFilter(s) ||
    !(await academyEnabled(s.organizationId))
  )
    notFound();
  return (
    <Courses
      canSend={canUseModule(s, "inbox", true)}
      initial={(await searchParams).aba}
    />
  );
}
