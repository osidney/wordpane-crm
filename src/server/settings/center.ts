import { getSql } from "@/lib/db";
import { isBrandingManaged } from "@/server/branding";
import { preferences, labels, type Preference } from "@/lib/settings-center";
import type { SessionContext } from "@/lib/auth/session";
export async function readPreference(
  org: string,
  section: Preference["section"],
  subject = "",
) {
  if ((section === "login" || section === "portal-login") && await isBrandingManaged())
    return { data: null, revision: 0 };
  const [row] =
    await getSql()`select value,revision from crm_preference where organization_id=${org} and section=${section} and subject=${subject}`;
  const parsed = preferences.safeParse({ section, value: row?.value });
  return {
    data: parsed.success ? parsed.data : null,
    revision: Number(row?.revision ?? 0),
  };
}
export async function loginTheme(org: string) {
  const { data } = await readPreference(org, "login");
  return data?.section === "login" ? data.value : null;
}
export async function activity(org: string, limit = 10) {
  return getSql()<
    { action: string; name: string; created_at: Date }[]
  >`select a.action,coalesce(u.name,'Sistema') as name,a.created_at from crm_settings_activity a left join "user" u on u.id=a.actor where a.organization_id=${org} order by a.id desc limit ${limit}`;
}
export async function recordPreference(
  s: SessionContext,
  p: Preference,
  revision: number,
) {
  const org = s.organizationId,
    subject = p.section === "alerts" ? s.userId : "";
  return getSql().begin(async (tx) => {
    if ((p.section === "login" || p.section === "portal-login") && await isBrandingManaged(tx))
      return "locked" as const;
    const json = JSON.stringify(p.value);
    const [saved] =
      revision === 0
        ? await tx`insert into crm_preference(organization_id,section,subject,value) values(${org},${p.section},${subject},${json}::text::jsonb) on conflict do nothing returning revision`
        : await tx`update crm_preference set value=${json}::text::jsonb,revision=revision+1,updated_at=now() where organization_id=${org} and section=${p.section} and subject=${subject} and revision=${revision} returning revision`;
    if (!saved) return null;
    await tx`insert into crm_settings_activity(organization_id,actor,action) values(${org},${s.userId},${"Alteração em " + labels[p.section]})`;
    return saved.revision as number;
  });
}

const areas: Record<string, string> = {
  ai: "IA",
  appearance: "Aparência",
  branding: "Marca",
  funnels: "Funis",
  smtp: "SMTP",
  team: "Equipe",
  "team-access": "Permissões",
  "connection-access": "Acesso por conexão",
  whatsapp: "WhatsApp",
  wame: "Canais WAME",
  uazapi: "WhatsApp Uazapi",
  instagram: "Instagram",
  messenger: "Messenger",
  tiktok: "TikTok",
  "zernio-extra": "Zernio",
  "integration-webhooks": "Webhooks",
  "api-keys": "Chaves de API",
};
export async function logSetting(s: SessionContext, req: Request) {
  const [, , , area, action] = new URL(req.url).pathname.split("/");
  if (
    !area ||
    !Object.hasOwn(areas, area) ||
    ["test", "check", "verify", "models", "status", "preview"].includes(
      action ?? "",
    )
  )
    return;
  if (area === "wame" && action === "webhook") {
    await getSql()`insert into crm_settings_activity(organization_id,actor,action) values(${s.organizationId},${s.userId},'Consulta da URL privada da WAME')`;
    return;
  }
  const name = areas[area];
  await getSql()`insert into crm_settings_activity(organization_id,actor,action) values(${s.organizationId},${s.userId},${"Configuração de " + name + " · " + (req.method === "DELETE" ? "remoção" : "atualização")})`;
}
