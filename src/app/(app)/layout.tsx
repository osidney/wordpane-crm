import { Assistant } from "@/components/intelligence/assistant";
import {FieldCatalog} from "@/components/settings/record-fields"
import {readPreference} from "@/server/settings/center"
import { formsActive } from "@/server/forms/studio";
import { canUseModule, hasPermission, needsConversationFilter, pageModule } from "@/lib/auth/crm-access";
import { enabledVerticals } from "@/server/verticals/access";
import { gymEnabled } from "@/server/gym/service";
import { mailboxEnabled } from "@/server/mailbox/access";
import { readMenuOrder } from "@/server/menu-order";
import { academyEnabled } from "@/server/academy/access";
import { marketingEnabled } from "@/server/marketing/access";
import { interEnabled } from "@/server/inter/flag";
import { commerceAdmin,commerceEnabled,fiscalEnabled } from "@/server/commerce-access";
import { proposalsEnabled } from "@/server/proposals/access";
import { showInstagramAutomations } from "@/server/instagram/automation-store";
import { followupEnabled } from "@/server/followup/access";
import { tasksEnabled } from "@/server/tasks/access";
import { prospectingEnabled } from "@/server/prospecting/access";
import {hasEmailMarketing} from "@/server/email-marketing/access";
import {enabled as campaignsEnabled} from "@/server/campaigns/service";
import {asaasEnabled} from "@/server/asaas/access";
import { profilePhoto } from "@/server/profile-photo";
import { notFound, redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { getSessionOrNull } from "@/lib/auth/session";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { aparienciaActual } from "@/server/apariencia";
import { getBranding } from "@/server/branding";
import { FirstAccess } from "@/components/onboarding/first-access";
import { readCrmAccess as portalAccess } from "@/server/access/scope";
import { PortalFeed } from "@/components/inbox/portal-feed";
import {portalVisible} from "@/server/customer-portal/inbox";
import { AppShell } from "@/components/app-shell";
import { SessionKeepalive } from "@/components/session-keepalive";
import { resolveCommit } from "@/lib/version";
import { agendaEnabled } from "@/server/agenda/flag";
import { avisoIaDe } from "@/server/ai/aviso";
import { AvisoIaBanner } from "@/components/avisos/aviso-ia";
import { avisoEsperandoDeCookie, ESPERANDO_COOKIE } from "@/lib/esperando";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  const requestHeaders = await headers();
  const path = requestHeaders.get("x-crm-page") ?? "";
  const section = pageModule(path);
  const managesPermissions = hasPermission(session, "managePermissions");
  const permissionPage = path === "/settings/team" || path === "/settings/team/permissions" || path === "/settings/team/connections";
  if (section && (session.access?.policy || needsConversationFilter(session)) &&
      (!canUseModule(session, section) || (section === "settings" && needsConversationFilter(session))) &&
      !(permissionPage && managesPermissions)) notFound();
  const [branding,alerts,fields,sources]=await Promise.all([
  getBranding(session.organizationId),
  readPreference(session.organizationId,"alerts",session.userId),
  readPreference(session.organizationId,"fields"),
  readPreference(session.organizationId,"sources")
  ])
  const authSession = await leerSesion(requestHeaders);
  // 062 — Para el botón de sol y luna: salta a la pareja del tema actual.
  const { apariencia } = await aparienciaActual(session.organizationId);
  // El agente encendido y sin con qué pensar se ve desde fuera igual que un
  // bot roto. Se resuelve en el servidor y en el layout para que se vea desde
  // CUALQUIER pantalla, no solo desde el panel de un contacto (#85).
  const aviso = await avisoIaDe(session.organizationId);
  // 077 — Qué ve esta persona de «Esperando» (cintillo, aviso, sonido) se
  // resuelve aquí para que el primer pintado ya lo sepa. Vive en su cookie,
  // como la apariencia; sin ella, lo de siempre: cintillo y aviso con sonido.
  const avisoEsperando = avisoEsperandoDeCookie((await cookies()).get(ESPERANDO_COOKIE)?.value);

  return (
    <AppShell
      userKey={session.organizationId + ":" + session.userId}
      initialAlerts={alerts.data}
      {...await readMenuOrder(session)}
      branding={branding}
      userPhoto={authSession ? profilePhoto(authSession.user.email, authSession.user.image) : undefined}
      userName={authSession?.user.name ?? "Usuário"}
      role={session.role}
      access={session.access}
      apariencia={apariencia}
      // Se resuelve aquí, en el servidor: el cliente no ve `SOURCE_COMMIT`.
      // Baja con su procedencia, para que la insignia no presente como
      // verificado un commit que no salió del build (#50).
      commit={resolveCommit()}
      // Qué módulos opcionales existen se decide en el servidor y baja por
      // prop, igual que los canales de la Bandeja. El nav es un componente de
      // cliente: no puede —ni debe— leer variables de entorno.
      mailbox={canUseModule(session, "mailbox") && await mailboxEnabled(session.organizationId)}
      academy={canUseModule(session,"settings",true) && !needsConversationFilter(session) && await academyEnabled(session.organizationId)}
      marketing={session.role==="owner" && await marketingEnabled(session.organizationId)}
      commerce={commerceAdmin(session) && await commerceEnabled(session.organizationId)}
      inter={canUseModule(session,"finance") && await interEnabled(session.organizationId)}
      fiscal={commerceAdmin(session) && await fiscalEnabled(session.organizationId)}
      proposals={await proposalsEnabled(session.organizationId)}
      verticals={await enabledVerticals(session.organizationId)}
      gym={canUseModule(session,"gym") && await gymEnabled(session.organizationId)}
      instagramAutomations={await showInstagramAutomations(session)}
      followup={canUseModule(session,"inbox") && await followupEnabled(session.organizationId)}
      tasks={await tasksEnabled(session.organizationId)}
      prospecting={await prospectingEnabled(session.organizationId)}
      forms={canUseModule(session,"settings") && await formsActive(session.organizationId)}
      emailMarketing={await hasEmailMarketing(session)}
      campaigns={canUseModule(session, "campaigns") && await campaignsEnabled(session.organizationId)}
      recurring={asaasEnabled()}
      agenda={agendaEnabled()}
      aviso={<AvisoIaBanner aviso={aviso} />}
      esperando={{ userId: session.userId, ...avisoEsperando }}
    >
      {/* 073 — La sesión la renueva el navegador: ver `leerSesion`. */}
      <SessionKeepalive />
      {session.role==="owner" && <Assistant simulation={process.env.WORDPANE_LOCAL_SIMULATOR==="1"}/>}
      <FirstAccess key={session.organizationId + ":" + session.userId} name={authSession?.user.name ?? ""} company={branding.name} />
      <FieldCatalog fields={fields.data} sources={sources.data}>{await portalVisible(session)?<PortalFeed key={session.organizationId+":"+session.userId} current={session.access?.memberId??(await portalAccess(session.organizationId,session.userId)).memberId}>{children}</PortalFeed>:children}</FieldCatalog>
    </AppShell>
  );
}
