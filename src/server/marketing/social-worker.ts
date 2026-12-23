import {reserveAutonomy,finishAutonomy} from "@/server/autonomy/gate";
import { bindPostAutomation } from "./post-automation";
import { getSql } from "@/lib/db";
import { socialRoles } from "@/lib/social-workflow";
import { savedToken } from "@/server/zernio/saved-keys";
import { generateSocialPost } from "./social-creative-ai";
import { localAccounts, publishDraft, managePost } from "./social-publish";
import { canPublishSocial } from "./social-permissions";
import { destinations, publication } from "./social-api";

export async function runSocialJobs() {
  const sql = getSql(),
    sim = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const [instance] =
    await sql`select organization_id from settings_module where module='marketing' limit 1`;
  if (!instance) return;
  const org = String(instance.organization_id);
  await sql`update marketing_social_job set status='review' where organization_id=${org} and simulation=${sim} and status='working' and claimed_at<now()-interval '15 min'`;
  const [job] =
    await sql`update marketing_social_job set status='working',claimed_at=now() where organization_id=${org} and id=(select id from marketing_social_job where organization_id=${org} and simulation=${sim} and status='waiting' and run_at<=now() order by scheduled limit 1 for update skip locked) returning *`;
  if (!job) return;
  let ticket:string|null=null;
  const permission = async(action:string)=>{
    const result=await reserveAutonomy({org,area:'marketing',action,agent:'editorial',channel:'social',reference:job!.id})
    ticket=result.ticket
    return result.allowed
  }
  async function finish(status: string) {
    await finishAutonomy(ticket,status==='sent'?'done':'review')
    await sql`update marketing_social_job set status=${status} where organization_id=${org} and id=${job!.id} and status='working'`;
  }
  const owner = async () =>
    !!(
      await sql`select 1 from member m join settings_module sm on sm.organization_id=m.organization_id and sm.module='marketing' where m.organization_id=${org} and m.user_id=${job.owner_id} and m.role='owner' and not m.team_invitation_pending`
    )[0];
  try {
    const date = new Date(job.scheduled),
      automatic = job.mode === "automatic";
    if (date.getTime() < Date.now() + 120000) return finish("expired");
    if (!(await owner()) || (automatic && !(await canPublishSocial(org))))
      return finish("blocked");
    if (!(await permission("generate"))) return finish("blocked");
    const token = sim ? null : await savedToken(org, job.key_id);
    const accounts = sim
      ? localAccounts
      : token
        ? await destinations(token)
        : [];
    const names = (job.accounts as string[]).map(
      (id) => accounts.find((a) => a.id === id)?.platform,
    );
    if (!names.length || names.some((n) => !n)) return finish("blocked");
    const brief = [
      job.brief,
      "Post para " + names.join(", ") + " em " + date.toISOString() + ".",
      ...socialRoles.slice(0, 4).map((x) => x[2]),
    ].join("\n");
    const generated = await generateSocialPost(
      org,
      job.key_id,
      brief,
      job.with_image,
    );
    const post = publication.parse({
      ...generated,
      type: "image",
      accounts: job.accounts,
      schedule: date.toISOString(),
    });
    if (!(await owner())) return finish("blocked");
    const [draft] =
      await sql`with active as (update marketing_social_job set post_id=gen_random_uuid() where organization_id=${org} and id=${job.id} and status='working' and post_id is null returning post_id)
 insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,document) select ${org},post_id,${sim},${job.owner_id},${job.key_id},${JSON.stringify(post)}::text::jsonb from active returning id`;
    if (!draft) return finish("review");
    await finishAutonomy(ticket,'done')
    ticket=null
    if (!automatic) return finish("draft");
    if (!(await permission("publish"))) return finish("draft")
    const result = await publishDraft(
      org,
      job.key_id,
      draft.id,
      job.owner_id,
      post,
    );
    await finish(
      ["scheduled", "published"].includes(result.state) ? "sent" : "review",
    );
  } catch {
    await finish("review");
  }
}
async function syncAutomations() {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  const sql = getSql();
  const rows =
    await sql`select organization_id,key_id,id,instagram_status,provider_id from marketing_social_post p
    where not simulation and document ? 'instagramAutomation' and coalesce(instagram_status,'') not in ('bound','check_edit')
    and (state in ('published','partial','processing','scheduled','unknown') or (state='sending' and reviewed_at<now()-interval '2 minutes') or (state='failed' and provider_id is not null))
    and (document->>'schedule' is null or (document->>'schedule')::timestamptz<=now())
    and coalesce((document->>'schedule')::timestamptz,reviewed_at)>now()-interval '7 days'
    and (instagram_checked_at is null or instagram_checked_at<now()-interval '5 minutes' or instagram_status='replay')
    and exists(select 1 from settings_module m where m.organization_id=p.organization_id and module='marketing')
    order by instagram_checked_at asc nulls first limit 5`;
  for (const row of rows) {
    const org = row.organization_id;
    await sql`update marketing_social_post set instagram_checked_at=now() where organization_id=${org} and id=${row.id}`;
    if (["replay", "blocked"].includes(row.instagram_status))
      await bindPostAutomation(org, row.id);
    else {
      const token = await savedToken(org, row.key_id);
      if (token)
        await managePost(org, row.key_id, row.id, token, "refresh", []).catch(
          () => null,
        );
    }
  }
}
async function syncSocial() {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  const sql = getSql();
  const [instance] =
    await sql`select organization_id from settings_module where module='marketing' limit 1`;
  if (!instance) return;
  const org = String(instance.organization_id);
  const posts =
    await sql`select key_id,id from marketing_social_post where organization_id=${org} and not simulation and (not (document ? 'instagramAutomation') or instagram_status in ('bound','check_edit')) and provider_id is not null and state in ('scheduled','publishing','processing','pending','queued','unknown') and (document->>'schedule' is null or (document->>'schedule')::timestamptz<=now()) order by random() limit 5`;
  for (const p of posts) {
    const token = await savedToken(org, p.key_id);
    if (token)
      await managePost(org, p.key_id, p.id, token, "refresh", []).catch(
        () => null,
      );
  }
}
export function startSocialWorker() {
  const state = globalThis as typeof globalThis & {
    socialTimer?: ReturnType<typeof setInterval>;
  };
  if (state.socialTimer) return;
  let active = false,
    tick = 0;
  state.socialTimer = setInterval(async () => {
    if (active) return;
    active = true;
    try {
      await runSocialJobs();
      await syncAutomations();
      if (++tick % 10 === 0) await syncSocial();
    } catch {
      console.warn("[social] Não foi possível verificar a fila.");
    } finally {
      active = false;
    }
  }, 30000);
  state.socialTimer.unref();
}
