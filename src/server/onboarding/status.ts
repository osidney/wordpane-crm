import { listUazAccounts } from "@/server/uazapi/settings";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { estadoIaDe, mensajeDeEstado } from "@/lib/ai/provider";
import { agendaEnabled } from "@/server/agenda/flag";
import { verifyCalendar } from "./calendar-verifiers";
import { leerConfigDespacho, urlSaludCerebro } from "@/server/brains/config";
import { getBrainHealth } from "@/server/bot/status";

/**
 * Qué le falta a esta instancia para que el agente conteste (issue #86).
 *
 * Puerto de `onboarding/status.ts` de la edición en la nube recortado a lo que la raíz
 * tiene: el perfil del agente, la credencial de IA (la fila de Ajustes → IA
 * o, de respaldo, `OPENROUTER_*` del entorno), el número de WhatsApp y, solo
 * con `AGENDA=on`, la agenda. Nada de modelo de plataforma, dueño invitado,
 * cerebro compartido, cobertura ni evidencia de prueba: aquí una instancia es
 * un negocio y quien la instala es quien la configura.
 *
 * Cada paso sale de la MISMA fuente que ya decide si esa pieza funciona
 * (`estadoIaDe`, el `status` de la conexión, el catálogo de conectores): la
 * guía no inventa su propia noción de «listo».
 */
export type ReadinessStatus =
  | "ready"
  | "pending"
  | "unsupported"
  | "not_applicable";

export type ReadinessKey = "profile" | "ai" | "whatsapp" | "brain" | "calendar";

export type ReadinessStep = {
  key: ReadinessKey;
  label: string;
  status: ReadinessStatus;
  /** Qué hacer para dejarlo listo; en `ready`, qué quedó. */
  nextAction: string;
  href: string | null;
  /**
   * Lo que está MAL, cuando no es simplemente que falte el paso: la llave
   * rechazada, el token de WhatsApp vencido, un conector sin credencial. La
   * guía lo pinta en ámbar debajo del paso.
   */
  problem: string | null;
};

export type OnboardingStatus = {
  steps: ReadinessStep[];
  /** El agente ya está encendido: el CRM le despacha al cerebro (036). */
  enabled: boolean;
};

type Db = ReturnType<typeof getDb>;

export async function onboardingStatus(
  organizationId: string,
  db: Db = getDb()
): Promise<OnboardingStatus> {
  const [profile] = await db
    .select({
      name: schema.agentProfile.name,
      instructions: schema.agentProfile.instructions,
      enabled: schema.agentProfile.enabled,
    })
    .from(schema.agentProfile)
    .where(scoped(schema.agentProfile.organizationId, organizationId))
    .limit(1);
  const [kb] = await db
    .select({ id: schema.kbEntry.id })
    .from(schema.kbEntry)
    .where(scoped(schema.kbEntry.organizationId, organizationId))
    .limit(1);
  const [metaChannel] = await db
    .select({ status: schema.metaCredentials.status })
    .from(schema.metaCredentials)
    .where(scoped(schema.metaCredentials.organizationId, organizationId))
    .limit(1);
  const accounts = await listUazAccounts(organizationId);
  const uaz = accounts.find(a => a.connected) ?? accounts[0];
  const channel = uaz ? {status:uaz.connected?"connected":"reconnect_required"} : metaChannel;
  const ia = await estadoIaDe(organizationId);

  const steps: ReadinessStep[] = [
    pasoPerfil(profile, Boolean(kb)),
    {
      key: "ai",
      label: "Provedor de IA",
      status: ia.activa ? "ready" : "pending",
      nextAction: ia.activa
        ? ia.origen === "org"
          ? "Chave salva em Configurações → IA"
          : "Configuração do ambiente (OPENROUTER_*)"
        : "Informe a chave do provedor e escolha o modelo em Configurações → IA",
      href: "/settings/ai",
      // «Sin configurar» es lo obvio del paso; lo que sí hay que decir es por
      // qué una llave que el dueño YA pegó no sirve.
      problem:
        !ia.activa && ia.motivo !== "sin_configurar"
          ? mensajeDeEstado(ia)
          : null,
    },
    {
      key: "whatsapp",
      label: "WhatsApp",
      status: channel?.status === "connected" ? "ready" : "pending",
      nextAction:
        channel?.status === "connected"
          ? "Número conectado"
          : channel
            ? "Reconecte o número com um token válido"
            : "Conectar número",
      href: "/settings/whatsapp",
      problem:
        uaz && !uaz.connected ? "Vincule a instância Uazapi em Configurações." : channel?.status === "reconnect_required"
          ? "A Meta recusou o token do WhatsApp. Reconecte o número."
          : null,
    },
    await pasoCerebro(),
  ];

  if (agendaEnabled()) {
    steps.push(await pasoAgenda(organizationId, db));
  } else {
    // Sin la bandera, la agenda no existe en esta instancia (015): el paso se
    // reporta para que la guía sepa que no aplica, sin enlace a una pantalla
    // que respondería 404.
    steps.push({
      key: "calendar",
      label: "Agenda",
      status: "not_applicable",
      nextAction:
        "A agenda está desativada nesta instalação (variável AGENDA).",
      href: null,
      problem: null,
    });
  }

  return { steps, enabled: profile?.enabled ?? false };
}

type Perfil = { name: string; instructions: string | null; enabled: boolean };

/**
 * 036 — «Conecta tu agente». El CRM ya no trae agente: contesta el cerebro al
 * que se le despacha (Nea u otro). La dirección vive en el entorno
 * (`BRAIN_DISPATCH_URL`, spec 036 D3), así que el paso no tiene pantalla a la
 * que llevar: dice qué falta y lleva a la guía. Listo cuando el despacho está
 * configurado y el `/health` del cerebro contesta.
 */
async function pasoCerebro(): Promise<ReadinessStep> {
  const base = { key: "brain" as const, label: "Seu agente", href: null };
  const despacho = leerConfigDespacho();
  if (!despacho.active) {
    return {
      ...base,
      status: "pending",
      nextAction:
        "Inicie a Elo junto ao CRM e configure BRAIN_DISPATCH_URL e BOT_API_KEY no ambiente",
      problem:
        despacho.problem === "url"
          ? "BRAIN_DISPATCH_URL precisa ser uma URL válida."
          : despacho.problem === "sin_llave"
            ? "Configure BOT_API_KEY com pelo menos 16 caracteres para assinar as interações."
            : null,
    };
  }
  const salud = await getBrainHealth(urlSaludCerebro() ?? undefined);
  if (salud && !salud.reachable) {
    return {
      ...base,
      status: "pending",
      nextAction: `Seu agente (${despacho.host}) está configurado, mas não responde`,
      problem: `O endpoint /health de ${salud.host || despacho.host} não responde. Verifique se o serviço está em execução.`,
    };
  }
  return {
    ...base,
    status: "ready",
    nextAction: salud?.version
      ? `Conectado: ${despacho.host} (versão ${salud.version})`
      : `Conectado: ${despacho.host}`,
    problem: null,
  };
}

/**
 * El agente está «configurado» cuando tiene con qué contestar: instrucciones
 * o conocimiento. El nombre viene con default («Asistente»), así que no es
 * lo que distingue a un perfil trabajado de uno recién sembrado.
 */
function pasoPerfil(profile: Perfil | undefined, hayConocimiento: boolean): ReadinessStep {
  const listo =
    Boolean(profile?.name.trim()) &&
    (Boolean(profile?.instructions?.trim()) || hayConocimiento);
  return {
    key: "profile",
    label: "Configuração do agente",
    status: listo ? "ready" : "pending",
    nextAction: listo
      ? "Nome, instruções e base de conhecimento revisados"
      : "Dê um nome ao agente e adicione instruções ou informações da empresa",
    href: "/agent",
    problem: null,
  };
}

async function pasoAgenda(organizationId: string, db: Db): Promise<ReadinessStep> {
  const [settings] = await db
    .select({
      connector: schema.calendarSettings.connector,
      weeklyHours: schema.calendarSettings.weeklyHours,
    })
    .from(schema.calendarSettings)
    .where(scoped(schema.calendarSettings.organizationId, organizationId))
    .limit(1);
  const [zoom] = await db
    .select({ status: schema.zoomCredentials.status })
    .from(schema.zoomCredentials)
    .where(scoped(schema.zoomCredentials.organizationId, organizationId))
    .limit(1);
  const [google] = await db
    .select({ status: schema.googleCredentials.status })
    .from(schema.googleCredentials)
    .where(scoped(schema.googleCredentials.organizationId, organizationId))
    .limit(1);

  const status = verifyCalendar(settings, {
    zoom: zoom?.status === "connected",
    google: google?.status === "connected",
  });

  let problem: string | null = null;
  if (status === "unsupported") {
    problem = `O conector “${settings?.connector}” não está disponível. Escolha outro em Configurações → Agenda.`;
  } else if (status === "pending" && settings && settings.connector !== "enlace-fijo") {
    const nombre = settings.connector === "zoom" ? "Zoom" : "Google";
    const cred = settings.connector === "zoom" ? zoom : google;
    problem = cred
      ? `${nombre} recusou a credencial salva. Reconecte em Configurações → Agenda.`
      : `Conecte ${nombre}. Preencha as credenciais em Configurações → Agenda.`;
  }

  return {
    key: "calendar",
    label: "Agenda",
    status,
    nextAction:
      status === "ready"
        ? "Horários e conector configurados"
        : "Salve os horários e o tipo de reunião em Configurações → Agenda",
    href: "/settings/calendar",
    problem,
  };
}
