import { cookies } from "next/headers";
import { EsperandoCard } from "@/components/settings/esperando-card";
import { avisoEsperandoDeCookie, ESPERANDO_COOKIE } from "@/lib/esperando";
import { initialBudget } from "@/lib/settings-center";
import { UsageBudget } from "@/components/settings/usage-budget";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSessionOrNull } from "@/lib/auth/session";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, hasPermission } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { activity, readPreference } from "@/server/settings/center";
import {
  defaultAlerts,
  emptyCompany,
  labels,
  type Preference,
} from "@/lib/settings-center";
import {
  PreferenceEditor,
  ImportData,
} from "@/components/settings/preference-editor";
import s from "@/components/settings/center.module.css";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import { followupBuilderHref } from "@/lib/followup";
import { mayManageRules } from "@/server/followup/service";
import { canManageInstagramAutomations } from "@/server/instagram/automation-store";
import { modulesFor } from "@/server/modules/catalog";
import { SOURCE_LABELS } from "@/server/contact-source";
const titles = {
  ...labels,
  security: "Segurança",
  data: "Importar e exportar",
  audit: "Auditoria",
  rules: "Regras automáticas",
  usage: "Consumo de IA",
};
async function revoke(form: FormData) {
  "use server";
  const user = await getSessionOrNull(),
    current = await leerSesion(await headers());
  const id = form.get("id");
  if (!user || !current || typeof id !== "string" || current.session.id === id)
    return;
  await getSql()`delete from session where id=${id} and user_id=${user.userId} and active_organization_id=${user.organizationId}`;
  revalidatePath("/settings/security");
}
export default async function Section({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const user = await getSessionOrNull();
  if (
    !user ||
    !Object.hasOwn(titles, section) ||
    section === "budget" ||
    section === "login" ||
    (!canConfigure(user.role) && !["alerts", "security"].includes(section))
  )
    notFound();
  const org = user.organizationId,
    sql = getSql();
  async function body() {
    if (!user) notFound();
    if (section === "audit") {
      const log = await activity(org, 100);
      return (
        <section className={s.box}>
          <h2>Últimas alterações na central</h2>
          <p>
            Preferências e configurações de serviços · até 100 registros ·
            horário de Brasília
          </p>
          {log.map((x, i) => (
            <div key={i} className={s.row}>
              <b>{x.action}</b>
              {x.name}
              <small>
                {new Date(x.created_at).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })}
              </small>
            </div>
          ))}
          {!log.length && <p>Nenhuma alteração registrada.</p>}
        </section>
      );
    }
    if (section === "security") {
      const current = await leerSesion(await headers());
      if (!current) notFound();
      const sessions =
        await sql`select id,user_agent,updated_at from session where user_id=${user.userId} and (active_organization_id=${org} or id=${current.session.id}) and expires_at>now() order by updated_at desc`;
      return (
        <section className={s.box}>
          <h2>Minhas sessões</h2>
          {sessions.map((x) => (
            <div className={s.row} key={x.id}>
              <div className={s.grow}>
                <b>{x.user_agent || "Dispositivo"}</b>
                <small>
                  {new Date(x.updated_at).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}{" "}
                  · Brasília
                </small>
              </div>
              {x.id === current.session.id ? (
                <span className={s.tag}>Sessão atual</span>
              ) : (
                <form action={revoke}>
                  <input type="hidden" name="id" value={x.id} />
                  <button className={s.btn}>Encerrar sessão</button>
                </form>
              )}
            </div>
          ))}
        </section>
      );
    }
    if (section === "data") {
      if (!canUseModule(user, "contacts")) notFound();
      return (
        <section className={s.box}>
          <h2>Contatos</h2>
          <div className={s.row}>
            <span>Confira os dados antes de concluir a importação.</span>
            <ImportData />
          </div>
          {hasPermission(user, "exportContacts") && (
            <div className={s.row}>
              Baixe uma cópia dos contatos.
              <a download className={s.btn} href="/api/contacts/export">
                Exportar CSV
              </a>
            </div>
          )}
        </section>
      );
    }
    if (section === "rules") {
      const mods = await modulesFor(org);
      const active = (id: string) => mods.some((m) => m.id === id && m.active);
      return (
        <section className={s.box}>
          <h2>Automações da equipe</h2>
          {[
            ["Aniversários", "/settings/birthdays"],
            [
              "Follow-ups",
              active("followup") &&
              mayManageRules(user) &&
              canUseModule(user, "inbox")
                ? followupBuilderHref
                : "/settings/modules/followup",
            ],
            [
              "Instagram",
              active("instagram_automations") &&
              canManageInstagramAutomations(user)
                ? instagramWorkspaceHref
                : "/settings/modules/instagram_automations",
            ],
          ].map(([name, href]) => (
            <div className={s.row} key={name}>
              <b>{name}</b>
              <Link className={s.btn} href={href!}>
                Gerenciar
              </Link>
            </div>
          ))}
        </section>
      );
    }
    if (section === "usage") {
      const [audio] =
        await sql`select count(a.transcript)::int as transcripts,count(a.summary)::int as summaries from audio_note a join conversation c on a.conversation_id=c.id and a.organization_id=c.organization_id join message m on m.id=a.message_id and m.organization_id=a.organization_id where a.organization_id=${org} and not c.is_test and m.created_at>=date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`;
      const [x] =
        await sql`select count(*)::int as replies,count(distinct m.conversation_id)::int as chats,count(*) filter(where m.ai_voice_reply_key is not null)::int as voice from message m join conversation c on m.conversation_id=c.id and c.organization_id=m.organization_id where m.organization_id=${org} and not c.is_test and m.direction='out' and m.ai_generated and m.status in ('sent','read','delivered') and m.created_at>=date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`;
      const pref = await readPreference(org, "budget");
      return (
        <>
          <p>
            Mês atual · respostas confirmadas e áudios processados, excluindo
            conversas de teste.
          </p>
          <UsageBudget
            initial={
              pref.data?.section === "budget" ? pref.data.value : initialBudget
            }
            revision={pref.revision}
            counts={{
              replies: Number(x?.replies) - Number(x?.voice),
              voice: Number(x?.voice),
              transcripts: Number(audio?.transcripts),
              summaries: Number(audio?.summaries),
            }}
          />
        </>
      );
    }
    if (section === "departments" && !hasPermission(user, "managePermissions"))
      notFound();
    const people =
      section === "departments"
        ? await sql<
            { id: string; name: string }[]
          >`select m.id,u.name from member m join "user" u on u.id=m.user_id where m.organization_id=${org} order by u.name`
        : [];
    const { data, revision } = await readPreference(
      org,
      section as Preference["section"],
      section === "alerts" ? user.userId : "",
    );
    const initial =
      data ??
      ((section === "company"
        ? { section, value: emptyCompany }
        : section === "alerts"
          ? { section, value: defaultAlerts }
          : { section, value: [] }) as Preference);
    return (
      <>
        {section === "sources" && (
          <section className={s.box}>
            <h2>Origens padrão</h2>
            <div className={s.tabs}>
              {Object.values(SOURCE_LABELS).map((x) => (
                <span key={x} className={s.tag}>
                  {x}
                </span>
              ))}
            </div>
          </section>
        )}
        {section === "departments" && (
          <p>
            Organize os integrantes por departamento. As permissões são
            administradas separadamente.
          </p>
        )}
        <PreferenceEditor
          key={section}
          initial={initial}
          revision={revision}
          people={people}
        />
        {section === "alerts" && (
          <EsperandoCard
            inicial={avisoEsperandoDeCookie(
              (await cookies()).get(ESPERANDO_COOKIE)?.value,
            )}
          />
        )}
      </>
    );
  }
  return (
    <main className={s.page}>
      <h1>{titles[section as keyof typeof titles]}</h1>
      {await body()}
    </main>
  );
}
