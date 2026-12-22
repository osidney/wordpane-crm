import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { Intelligence } from "@/components/intelligence/hub";

export const dynamic = "force-dynamic";
export default async function IntelligencePage() {
  const session = await requireSession();
  if (session.role !== "owner") notFound();
  return <Intelligence />;
}
