import { validatePostAutomation, bindPostAutomation } from "./post-automation";
import { getSql } from "@/lib/db";
import { savedToken } from "@/server/zernio/saved-keys";
import { canPublishSocial } from "./social-permissions";
import {
  buildPost,
  changePost,
  destinations,
  postStatus,
  recoverPost,
  SocialFailure,
  PostRefused,
  type Destination,
  type Publication,
  type SocialTarget,
} from "./social-api";

export const localAccounts: Destination[] = [
  { id: "local-insta", platform: "instagram", name: "@exemplo" },
  { id: "local-linkedin", platform: "linkedin", name: "Empresa Exemplo" },
  { id: "local-fb", platform: "facebook", name: "Página Exemplo" },
  { id: "local-youtube", platform: "youtube", name: "Canal Exemplo" },
  { id: "local-pinterest", platform: "pinterest", name: "Pins Exemplo" },
  { id: "local-google", platform: "googlebusiness", name: "Loja Exemplo" },
];
const simulate = (p: Publication | null) => {
  const state = !p ? "cancelled" : p.schedule ? "scheduled" : "published";
  return {
    state,
    remote: null,
    targets:
      p?.accounts.map((accountId) => ({ accountId, status: state })) ?? [],
  };
};

export async function publishDraft(
  org: string,
  key: string,
  id: string,
  userId: string,
  expected: Publication,
) {
  const sql = getSql();
  const demo = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const token = demo
    ? key === "local"
      ? "local"
      : null
    : await savedToken(org, key);
  if (!token || !(await canPublishSocial(org)))
    throw new SocialFailure("Envio externo indisponível.");
  const accounts = demo ? localAccounts : await destinations(token);
  const payload = buildPost(expected, accounts);
  await validatePostAutomation(org, expected, accounts, true);
  // A versão vista pelo operador e o estado precisam continuar válidos no instante da reserva.
  const claim =
    await sql`update marketing_social_post set state='sending',reviewed_at=now(),owner_id=${userId}
    where organization_id=${org} and simulation=${demo} and key_id=${key} and id=${id}
    and state in ('draft','client_approved') and document=${JSON.stringify(expected)}::text::jsonb returning id`;
  if (!claim.length)
    throw new SocialFailure(
      "Esta publicação foi alterada ou já foi processada. Atualize a biblioteca.",
    );
  const result = demo
    ? simulate(expected)
    : await postStatus(token, id, payload, true).catch((e: unknown) => ({
        state: e instanceof PostRefused ? "failed" : "unknown",
        remote: null,
        targets: [],
        reason: e instanceof PostRefused ? e.message : undefined,
      }));
  await sql`update marketing_social_post set state=${result.state},provider_id=${result.remote},targets=${JSON.stringify(result.targets)}::text::jsonb
    where organization_id=${org} and simulation=${demo} and key_id=${key} and id=${id} and state='sending'`;
  if (expected.instagramAutomation)
    await bindPostAutomation(org, id).catch(() =>
      console.warn("[social] Vínculo de automação pendente."),
    );
  return {
    ...result,
    reason:
      "reason" in result && typeof result.reason === "string"
        ? result.reason
        : undefined,
  };
}

export async function managePost(
  org: string,
  key: string,
  id: string,
  token: string,
  action: "refresh" | "cancel" | "update",
  accounts: Destination[],
  post?: Publication,
) {
  const sql = getSql();
  const demo = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const [old] = await sql<
    {
      state: string;
      provider_id: string | null;
      document: Publication;
      client_contact_id: string | null;
      targets: SocialTarget[];
    }[]
  >`select state,provider_id,document,client_contact_id,targets from marketing_social_post
    where organization_id=${org} and simulation=${demo} and key_id=${key} and id=${id}`;
  if (!old) throw new SocialFailure("Publicação indisponível.");
  if (action === "refresh") {
    if (
      demo ||
      ![
        "scheduled",
        "unknown",
        "processing",
        "failed",
        "partial",
        "sending",
        "published",
      ].includes(old.state)
    )
      throw new SocialFailure("Atualização indisponível.");
    const result = old.provider_id
      ? await postStatus(token, old.provider_id)
      : await recoverPost(token, id);
    await sql`update marketing_social_post set state=${result.state},provider_id=${result.remote},targets=${JSON.stringify(result.targets)}::text::jsonb
      where organization_id=${org} and simulation=${demo} and key_id=${key} and id=${id} and state=${old.state} and document=${JSON.stringify(old.document)}::text::jsonb`;
    if (old.document.instagramAutomation)
      await bindPostAutomation(org, id).catch(() =>
        console.warn("[social] Vínculo de automação pendente."),
      );
    return result;
  }
  if (
    old.state !== "scheduled" ||
    !old.document.schedule ||
    (!demo && !old.provider_id) ||
    !(await canPublishSocial(org))
  )
    throw new SocialFailure("Agendamento indisponível para alteração.");
  if (action === "update" && (!post?.schedule || old.client_contact_id))
    throw new SocialFailure(
      "Informe um novo horário. Publicações aprovadas pelo cliente só podem ser canceladas.",
    );
  if (!demo && old.provider_id) {
    const current = await postStatus(token, old.provider_id);
    if (
      current.state !== "scheduled" ||
      current.targets.some((t) => t.status === "published")
    )
      throw new SocialFailure("Atualize a publicação antes de prosseguir.");
  }
  const youtube = old.document.accounts.some(
    (id) =>
      accounts.find((a) => a.id === id)?.platform === "youtube" ||
      !accounts.some((a) => a.id === id),
  );
  const minutes = youtube ? 16 : 1;
  if (Date.parse(old.document.schedule) < Date.now() + minutes * 60000)
    throw new SocialFailure(
      "Prazo mínimo para alterações: " +
        minutes +
        " min. Confira diretamente na plataforma.",
    );
  const edit = action === "update" && post ? post : null;
  const body = edit ? buildPost(edit, accounts) : null;
  if (edit) await validatePostAutomation(org, edit, accounts, true);
  const claim =
    await sql`update marketing_social_post set state='changing' where organization_id=${org} and simulation=${demo} and key_id=${key} and id=${id} and state='scheduled' and document=${JSON.stringify(old.document)}::text::jsonb returning id`;
  if (!claim.length)
    throw new SocialFailure("Agendamento alterado. Atualize a biblioteca.");
  const result = demo
    ? simulate(edit)
    : await changePost(token, old.provider_id!, body, true).catch(
        (e: unknown) => ({
          state: e instanceof PostRefused ? "scheduled" : "unknown",
          targets: old.targets,
          reason: e instanceof PostRefused ? e.message : undefined,
        }),
      );
  const document = edit && !("reason" in result) ? edit : old.document;
  const targets =
    result.state === "cancelled"
      ? old.document.accounts.map((accountId) => ({
          accountId,
          status: "cancelled",
        }))
      : result.targets;
  const uncertain =
    result.state === "unknown" && old.document.instagramAutomation;
  const check = uncertain ? sql`instagram_status='check_edit',` : sql``;
  await sql`update marketing_social_post set ${check}state=${result.state},document=${JSON.stringify(document)}::text::jsonb,targets=${JSON.stringify(targets)}::text::jsonb
    where organization_id=${org} and simulation=${demo} and key_id=${key} and id=${id} and state='changing'`;
  if (document.instagramAutomation && result.state === "published")
    await bindPostAutomation(org, id).catch(() =>
      console.warn("[social] Vínculo de automação pendente."),
    );
  if ("reason" in result && result.reason)
    throw new SocialFailure(result.reason);
  return result;
}
