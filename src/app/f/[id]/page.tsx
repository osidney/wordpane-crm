import { notFound } from "next/navigation";
import { publicHook } from "@/server/forms/studio";
import { visitor } from "@/lib/form-studio";
import { Paper } from "@/components/forms/paper";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params,
    h = await publicHook(id);
  if (!h?.published) notFound();
  return (
    <main className="min-h-dvh overflow-auto bg-bg-subtle p-3">
      <Paper design={visitor(h.published)} id={id} version={h.version} />
    </main>
  );
}
