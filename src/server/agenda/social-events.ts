import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { managers } from "@/lib/management";
import { event, type UnifiedEntry, type UnifiedInput } from "./unified-types";

const socialStatus: Record<string, string> = {
  draft: "Rascunho com data prevista",
  client_review: "Aguardando aprovação do cliente",
  client_changes: "Alterações solicitadas",
  client_approved: "Aprovada · falta publicar",
  scheduled: "Agendada",
  sending: "Enviando",
  changing: "Em alteração",
  processing: "Processando",
  published: "Publicada",
  partial: "Publicação parcial",
  failed: "Falha na publicação",
  unknown: "Confirmar na Zernio",
};
const editorialStatus: Record<string, string> = {
  waiting: "Na fila de criação",
  working: "Criando conteúdo",
  review: "Revisar pauta",
  blocked: "Criação bloqueada",
  expired: "Prazo expirado",
};
const automations: Record<string, string> = {
  bound: "Automação ativa",
  replay: "Sincronizando comentários",
  blocked: "Automação bloqueada",
  unconfirmed: "Automação sem confirmação",
  check_edit: "Revisar automação",
};
const targetStatus: Record<string, string> = {
  ...socialStatus,
  cancelled: "Cancelada",
  canceled: "Cancelada",
  pending: "Pendente",
};
const platforms: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  twitter: "X",
  x: "X",
  threads: "Threads",
  tiktok: "TikTok",
  googlebusiness: "Google",
  pinterest: "Pinterest",
  bluesky: "Bluesky",
  reddit: "Reddit",
  snapchat: "Snapchat",
};
type Row = {
  id: string;
  key_id: string;
  at: Date;
  state: string;
  title: string;
  media_type: string;
  multi: boolean;
  owner: string | null;
  customer: string | null;
  accounts: string[];
  targets: { accountId: string; status: string; instagramId?: string }[];
  labels: { id: string; label: string }[];
  automation: string | null;
  instagram_status: string | null;
  mode: string | null;
  run_at: Date | null;
};
function mediaEntry(
  input: UnifiedInput,
  row: Row,
  network: Map<string, string>,
  queue: boolean,
) {
  const state = row.state;
  const channels = new Set<string>();
  const targets = new Map((row.targets ?? []).map((t) => [t.accountId, t]));
  const saved = new Map(
    (row.labels ?? []).map((d) => [d.id, d.label?.split(" · ").at(-1)]),
  );
  const destinations = (row.accounts ?? []).map((id, index) => {
    const target = targets.get(id);
    const platform = target?.instagramId
      ? "instagram"
      : network.get(id) || saved.get(id);
    const label =
      platform && Object.hasOwn(platforms, platform)
        ? platforms[platform]!
        : "Conta " + (index + 1);
    if (!label.startsWith("Conta ")) channels.add(label);
    if (!target) return label;
    const text = Object.hasOwn(targetStatus, target.status)
      ? targetStatus[target.status]!
      : "Verificar";
    return label + " (" + text.toLowerCase() + ")";
  });
  const failed = ["failed", "partial", "blocked", "expired"].includes(state);
  const review =
    !!row.automation &&
    ["unconfirmed", "blocked", "check_edit"].includes(
      row.instagram_status || "",
    );
  const attention =
    failed ||
    review ||
    [
      "draft",
      "client_review",
      "client_changes",
      "client_approved",
      "unknown",
      "review",
    ].includes(state);
  const automatic = queue
    ? row.mode === "automatic" && !attention
    : ["scheduled", "processing", "sending", "changing", "published"].includes(
        state,
      );
  const description = [
    queue
      ? row.mode === "automatic"
        ? "Pauta automática"
        : "Pauta supervisionada"
      : row.multi
        ? "Carrossel"
        : row.media_type === "video"
          ? "Vídeo"
          : "Imagem",
    destinations.join(", "),
    row.automation
      ? (automations[row.instagram_status || ""] || "Automação vinculada") +
        " · " +
        row.automation
      : "",
    queue && row.run_at
      ? "Criação prevista em " +
        row.run_at.toLocaleString("pt-BR", {
          timeZone: input.timezone,
          dateStyle: "short",
          timeStyle: "short",
        })
      : "",
    process.env.WORDPANE_LOCAL_SIMULATOR === "1" ? "Simulação" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const query = new URLSearchParams({
    section: "social",
    keyId: row.key_id,
    [queue ? "job" : "post"]: row.id,
  });
  return event(input, {
    id: (queue ? "job:" : "post:") + row.id,
    kind: queue ? "editorial" : "social",
    at: row.at,
    name:
      row.title?.trim() ||
      (queue ? "Pauta editorial" : "Publicação nas redes sociais"),
    description,
    href: "/marketing?" + query,
    status:
      (queue ? editorialStatus : socialStatus)[state] || "Verificar situação",
    channels: [...channels],
    channel: [...channels].join(", ") || "Redes sociais",
    owner: row.owner || undefined,
    customer: row.customer || undefined,
    automatic,
    attention,
    failed,
  });
}
async function marketing(input: UnifiedInput): Promise<UnifiedEntry[]> {
  const { org, viewer, start, end, team } = input,
    db = getSql(),
    sim = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const from = start.toISOString(),
    until = end.toISOString();
  // The Studio stores an intended date even on drafts. Only the publisher confirms scheduling.
  const [posts, jobs] = await Promise.all([
    db<Row[]>`with dated as (
 select p.*,case when pg_input_is_valid(p.document->>'schedule','timestamptz')
   then (p.document->>'schedule')::timestamptz end as at
 from marketing_social_post p where p.organization_id=${org} and p.simulation=${sim}
 and (${team} or p.owner_id=${viewer.userId}) and p.state not in ('cancelled','canceled'))
 select p.id,p.key_id,p.at,p.state,left(coalesce(nullif(p.document->>'title',''),p.document->>'caption'),110) title,
 p.document->>'type' media_type,p.document->'extras'->0 is not null multi,p.document->'accounts' accounts,
 p.targets,p.client_destinations labels,p.document#>>'{instagramAutomation,rule,name}' automation,p.instagram_status,
 u.name owner,c.name customer
 from dated p left join member m on m.organization_id=p.organization_id and m.user_id=p.owner_id
 left join "user" u on u.id=m.user_id left join contact c on c.organization_id=p.organization_id and c.id=p.client_contact_id
 where p.at>=${from}::timestamptz and p.at<${until}::timestamptz`,
    db<
      Row[]
    >`select j.id,j.key_id,j.scheduled as at,j.status state,left(j.brief,110) title,j.mode,j.accounts,j.run_at,
 u.name owner,'[]'::jsonb targets,'[]'::jsonb labels
 from marketing_social_job j left join member m on m.organization_id=j.organization_id and m.user_id=j.owner_id
 left join "user" u on u.id=m.user_id
 where j.organization_id=${org} and j.simulation=${sim} and (${team} or j.owner_id=${viewer.userId})
 and j.scheduled>=${from}::timestamptz and j.scheduled<${until}::timestamptz
 and j.status in ('waiting','working','review','blocked','expired')
 and not exists(select 1 from marketing_social_post p where p.organization_id=j.organization_id and p.simulation=j.simulation and p.id=j.post_id)`,
  ]);
  if (!posts.length && !jobs.length) return [];
  const network = new Map<string, string>();
  if (sim) {
    const { localAccounts } = await import("@/server/marketing/social-publish");
    for (const a of localAccounts) network.set(a.id, a.platform);
  } else {
    const accounts = await db<{ id: string; platform: string }[]>`
     select account_id id,platform from zernio_inbox_account where organization_id=${org}
     union all select account_ref,'instagram' from instagram_credentials where organization_id=${org} and source='zernio'
     union all select account_ref,'facebook' from messenger_credentials where organization_id=${org} and source='zernio'`;
    for (const a of accounts) network.set(a.id, a.platform);
  }
  return [
    ...posts.map((p) => mediaEntry(input, p, network, false)),
    ...jobs.map((j) => mediaEntry(input, j, network, true)),
  ];
}
async function management(input: UnifiedInput): Promise<UnifiedEntry[]> {
  const { org, team, memberId, start, end } = input,
    db = getSql();
  const rows = await db<
    {
      manager: string;
      next_run: Date;
      owner: string;
      agent: string;
      pending: number;
    }[]
  >`
 select p.manager,p.next_run,u.name owner,p.settings->>'agent' agent,
 (select count(*)::int from management_item i where i.organization_id=p.organization_id and i.manager=p.manager and i.status='open') pending
 from management_policy p join management_space s using(organization_id)
 join member m on m.organization_id=p.organization_id and m.id=p.member_id and m.role='owner' and not m.team_invitation_pending
 join "user" u on u.id=m.user_id
 where p.organization_id=${org} and not s.paused and p.settings->>'enabled'='true'
 and (${team} or p.member_id=${memberId})
 and p.next_run>=${start.toISOString()}::timestamptz and p.next_run<${end.toISOString()}::timestamptz`;
  const teamConfig = rows.some((p) => p.agent)
    ? await (await import("@/server/ai/team-store")).published(org)
    : null;
  return rows.map((p) => {
    const a = teamConfig?.config.agents.find(
      (a) => a.id === p.agent && a.enabled,
    );
    const label = Object.hasOwn(managers, p.manager)
      ? managers[p.manager]!
      : "Gestão autônoma";
    return event(input, {
      id: "management:" + p.manager,
      kind: "management",
      at: p.next_run,
      name: "Análise · " + label,
      description: p.pending
        ? "Próxima análise · " + p.pending + " pendência(s) em aberto"
        : "Próxima análise programada",
      status: "Programada",
      href: "/agent/gestao",
      owner: p.owner,
      agent: a?.name || label,
      avatar: a?.policy?.hidePortrait ? undefined : a?.policy?.photo,
      automatic: true,
    });
  });
}
export async function socialEvents(
  input: UnifiedInput,
): Promise<UnifiedEntry[]> {
  const { viewer, org, modules } = input;
  if (viewer.organizationId !== org || viewer.role !== "owner") return [];
  const [posts, managers] = await Promise.all([
    modules.has("marketing") && canUseModule(viewer, "marketing", true)
      ? marketing(input)
      : [],
    canUseModule(viewer, "agent", true) ? management(input) : [],
  ]);
  return [...posts, ...managers];
}
