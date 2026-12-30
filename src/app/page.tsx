import { headers } from "next/headers";
import { foodDomain } from "@/server/food/domain";
import { redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const menu=await foodDomain((await headers()).get("host"));
  if(menu) redirect("/cardapio/"+menu);
  const session = await getSessionOrNull();
  redirect(session ? "/meu-dia" : "/login");
}
