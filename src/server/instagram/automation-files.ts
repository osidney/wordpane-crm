import { and, eq, sql } from "drizzle-orm";
import { getSql, getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import {
  instagramButtonsSchema,
  type InstagramButtons,
} from "@/lib/instagram-automations";
import { readMediaFile } from "@/server/whatsapp/media";
import { byteRange } from "@/server/marketing/social-creative-assets";

type Source = { organizationId: string; automationId: string; eventId: string };
async function issue(
  input: Source,
  kind: "link" | "provider" | "download",
  assetId: string | null,
  destination: string | null,
) {
  const url = new URL("/api/instagram/delivery", getEnv().APP_BASE_URL);
  if (url.protocol !== "https:" && process.env.WORDPANE_LOCAL_SIMULATOR !== "1")
    throw Error("O CRM precisa de HTTPS para entregar arquivos.");
  const { organizationId: org, automationId, eventId } = input;
  const [row] =
    await getSql()`insert into instagram_delivery(organization_id,automation_id,event_id,kind,asset_id,destination,expires_at)
 select a.organization_id,a.id,e.id,${kind},${assetId},${destination},now()+make_interval(hours=>${kind === "provider" ? 1 : kind === "download" ? 168 : 720})
 from instagram_automation a join instagram_automation_event e on e.organization_id=a.organization_id and e.connection_key=a.connection_key
 where a.organization_id=${org} and a.id=${automationId} and a.active_since is not null and e.id=${eventId} and (e.automation_id=a.id or e.automation_id is null)
 returning id`;
  if (!row) throw Error("Automação indisponível.");
  url.searchParams.set("id", row.id);
  return url.href;
}
export async function trackInstagramButtons(
  input: Source & { buttons: InstagramButtons },
): Promise<InstagramButtons> {
  const buttons = instagramButtonsSchema.parse(input.buttons);
  return Promise.all(
    buttons.map(async (button) =>
      button.type === "url"
        ? { ...button, url: await issue(input, "link", null, button.url) }
        : button,
    ),
  );
}

export async function sendInstagramFile(
  input: Source & { conversationId: string; fileId: string; asLink?: boolean },
) {
  const { organizationId: org, conversationId, fileId } = input;
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw Error("Simulador sem envios reais.");
  const m = schema.mediaAsset;
  const [asset] = await getDb()
    .select()
    .from(m)
    .where(
      and(
        eq(m.organizationId, org),
        eq(m.id, fileId),
        eq(m.fetchStatus, "available"),
        sql`${m.payload}->>'source'='instagram-library'`,
      ),
    );
  if (!asset) throw Error("Arquivo indisponível.");
  const [recipient] =
    await getSql()`select 1 from conversation c join contact p on p.id=c.contact_id and p.organization_id=c.organization_id
 join instagram_automation_event e on e.id=${input.eventId} and e.organization_id=c.organization_id
 where c.organization_id=${org} and c.id=${conversationId} and c.channel='instagram' and not c.is_test
 and p.wa_identity='ig:'||case when e.kind='comment' then e.direct_recipient_id else e.person_id end`;
  if (!recipient) throw Error("Destinatário indisponível.");
  const link =
    input.asLink ||
    (asset.kind === "document" && asset.mimeType !== "application/pdf");
  const url = await issue(input, link ? "download" : "provider", fileId, null);
  const { sendText, sendInstagramAsset } = await import("@/server/inbox/send");
  if (link)
    await sendText({
      organizationId: org,
      conversationId,
      text:
        "Baixar arquivo (válido por 7 dias) · " + asset.fileName + "\n" + url,
      automated: true,
    });
  else await sendInstagramAsset(org, conversationId, asset, url);
}

export async function deliveryResponse(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  const missing = () =>
    new Response("Link indisponível ou expirado.", { status: 404 });
  if (!id || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))
    return missing();
  const db = getSql();
  const [row] =
    await db`select d.organization_id,d.kind,d.asset_id,d.destination,m.file_name,m.mime_type from instagram_delivery d
 left join media_asset m on m.id=d.asset_id and m.organization_id=d.organization_id and m.payload->>'source'='instagram-library'
 where d.id=${id} and d.expires_at>now()`;
  if (!row) return missing();
  const headers = new Headers({
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-robots-tag": "noindex, nofollow",
    "content-security-policy": "default-src 'none'; sandbox",
  });
  async function count() {
    if (
      request.method === "GET" &&
      row!.kind !== "provider" &&
      !/bot|facebookexternalhit|preview|spider|crawler/i.test(
        request.headers.get("user-agent") ?? "",
      )
    )
      await db`update instagram_delivery set first_access=now() where id=${id} and organization_id=${row!.organization_id} and first_access is null`;
  }
  if (row.kind === "link") {
    if (
      !instagramButtonsSchema.safeParse([
        { type: "url", url: row.destination, label: "Abrir" },
      ]).success
    )
      return missing();
    headers.set("location", new URL(row.destination).href);
    await count();
    return new Response(null, { status: 302, headers });
  }
  if (!row.mime_type) return missing();
  const bytes = await readMediaFile(row.organization_id, row.asset_id).catch(
    () => null,
  );
  if (!bytes) return missing();
  const range = request.headers.get("range");
  const part = range ? byteRange(range, bytes.length) : null;
  if (range && !part)
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": "bytes */" + bytes.length },
    });
  headers.set("accept-ranges", "bytes");
  headers.set("content-type", row.mime_type);
  headers.set(
    "content-disposition",
    (row.kind === "download" ? "attachment" : "inline") +
      "; filename*=UTF-8''" +
      encodeURIComponent(row.file_name).replaceAll("'", "%27"),
  );
  if (part)
    headers.set(
      "content-range",
      `bytes ${part.start}-${part.end}/${bytes.length}`,
    );
  const data = part ? bytes.subarray(part.start, part.end + 1) : bytes;
  headers.set("content-length", String(data.length));
  await count();
  return new Response(request.method === "HEAD" ? null : new Uint8Array(data), {
    status: part ? 206 : 200,
    headers,
  });
}
