import { PlatformLink } from "./platform-link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSessionOrNull, type SessionContext } from "@/lib/auth/session";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { getAuth } from "@/lib/auth";
import { getSql } from "@/lib/db";
import { deviceName } from "@/lib/app-installation";
import { CustomizationHeading } from "./customization-heading";
import { ShieldCheck } from "lucide-react";
import { MySessionList } from "./my-session-list";
import styles from "./customization.module.css";

async function revoke(id: string) {
  "use server";
  const user = await getSessionOrNull();
  const h = await headers();
  const current = await leerSesion(h);
  if (!user || !current || current.user.id !== user.userId || typeof id !== "string" || current.session.id === id) return false;
  try {
    // The browser only receives the session ID. Resolve the credential here
    // after checking both ownership and membership in the active organization.
    const [target] = await getSql()`select token from session where id=${id} and user_id=${user.userId} and active_organization_id=${user.organizationId} and expires_at>now()`;
    if (target) {
      const result = await getAuth().api.revokeSession({ headers: h, body: { token: target.token } });
      if (!result.status) return false;
    }
    revalidatePath("/settings/apps");
    revalidatePath("/settings/security");
    return true;
  } catch {
    return false;
  }
}

export async function PersonalSessions({ user }: { user: SessionContext }) {
  const current = await leerSesion(await headers());
  if (!current || current.user.id !== user.userId) notFound();
  const sessions = await getSql()`select id,user_agent,updated_at from session where user_id=${user.userId} and (active_organization_id=${user.organizationId} or id=${current.session.id}) and expires_at>now() order by updated_at desc`;
  const [link]=user.role==="owner" ? await getSql()`select p.origin,case when p.pairing_until>now() and left(p.pairing,1)='{' then p.pairing::jsonb - 'subject' end as pending from platform_access p join "user" u on p.owner=u.id and p.email=u.email
    where p.org=${user.organizationId} and p.owner=${user.userId}` : [];
  return <section className={styles.panel}>
    <CustomizationHeading icon={ShieldCheck} title={"Minhas sessões · "+sessions.length} description="Acessos ativos da sua conta nesta instalação. Horário de Brasília." />
    <div className="p-4">
      <MySessionList items={sessions.map(row=>({id:row.id,device:deviceName(row.user_agent),at:new Date(row.updated_at).toISOString(),current:row.id===current.session.id}))} revoke={revoke}/>
    </div>
    {user.role==="owner" && <PlatformLink blocked={Boolean(link)} pending={link?.pending} initial={link?.origin ?? null}/>}
  </section>;
}
