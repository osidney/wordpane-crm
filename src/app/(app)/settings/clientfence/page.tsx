import { notFound } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { config,pendingWork } from "@/server/clientfence/service";
import { FenceSettings } from "@/components/clientfence/settings";
export default async function Page() {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role)) notFound();
  const c = await config(s.organizationId);
  return (
    <>
    <FenceSettings
      initial={{
        baseUrl: c?.baseUrl ?? "",
        helpdeskId:c?.helpdeskId??null,saleProducts:c?.saleProducts??[],hasKey: !!c,agentTools:c?.agentTools??[],
        enabled: c?.enabled ?? false,
        documentField: c?.documentField ?? "",
      }}
    />
    <section className="mt-6 max-w-xl"><h2 className="font-semibold">Automações a conferir</h2>
    {(await pendingWork(s.organizationId)).map((w,i)=><a className="block py-1 text-sm underline" key={i} href={"/inbox?conversation="+encodeURIComponent(w.conversation_id)}>{w.label}</a>)}</section></>
  );
}
