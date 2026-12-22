import { syncCommentPictures } from "./comment-pictures";
import { getSql } from "@/lib/db";
import { savedKeys } from "@/server/zernio/saved-keys";
import { networks } from "./community-api";
import { importInstagramHistory } from "./instagram-comment-history";
import { syncComments } from "./comment-sync";

// Keep external discovery separate from the publishing queue and from opening
// the inbox. An unavailable network must not prevent syncing another account.
export async function runCommentSync() {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  const sql = getSql();
  const tenants =
    await sql`select organization_id from settings_module where module='marketing'`;
  for (const { organization_id: org } of tenants) {
    const keys = await savedKeys(org);
    const visited = new Set<string>();
    for (const k of keys) {
      try {
        for (const n of await networks(k.token, "comments")) {
          if (visited.has(n.id)) continue;
          try {
            await importInstagramHistory(org, k.id, n);
            await syncComments(org, k.id, k.token, n);
            visited.add(n.id);
            if(n.platform==="instagram")await syncCommentPictures(org,k.id,n.id,k.token).catch(()=>console.warn("[social] Fotos de comentários indisponíveis."));
          } catch {
            console.warn(
              "[social] Sincronização de comentários incompleta para uma conta.",
            );
          }
        }
      } catch {
        console.warn(
          "[social] Descoberta de contas indisponível para a sincronização de comentários.",
        );
      }
    }
  }
}
export function startCommentSync() {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  const state = globalThis as typeof globalThis & {
    commentTimer?: ReturnType<typeof setTimeout>;
  };
  if (state.commentTimer) return;
  function schedule(ms: number) {
    state.commentTimer = setTimeout(async () => {
      try {
        await runCommentSync();
      } catch {
        console.warn("[social] Falha na verificação de comentários.");
      } finally {
        schedule(120000);
      }
    }, ms);
    state.commentTimer.unref();
  }
  schedule(12000);
}
