import { createDecipheriv, hkdfSync, createHmac } from "node:crypto";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { configureUaz, suspendManaged, uazEnabled } from "@/server/uazapi/settings";
import { UazapiError } from "@/server/uazapi/client";

const common = { connectionId: z.string().uuid(), issued: z.number().int().positive() };
const command = z.discriminatedUnion("action", [
  z.object({ ...common, action: z.literal("suspend") }),
  z.object({ ...common, action: z.literal("sync"), baseUrl: z.string().max(512),
    instanceId: z.string().min(1).max(256), token: z.string().min(8).max(512) }),
]);

export async function POST(req: Request) {
  if (!uazEnabled()) return new Response(null, {status:404});
  const secret = Buffer.from(getEnv().ENCRYPTION_KEY,"base64");
  if (secret.length !== 32 || !secret.some(Boolean)) return new Response(null,{status:403});
  const key = (purpose:string) => Buffer.from(hkdfSync("sha256",secret,"wordpane/whatsapp/v1",purpose,32));
  let data: z.infer<typeof command>;
  let body: string;
  try {
    const length = Number(req.headers.get("content-length"));
    if (!length || length > 8192) throw Error();
    body = await req.text();
    const bytes = Buffer.from(body,"base64url");
    const dec = createDecipheriv("aes-256-gcm",key("request"),bytes.subarray(0,12));
    dec.setAuthTag(bytes.subarray(12,28));
    data = command.parse(JSON.parse(Buffer.concat([dec.update(bytes.subarray(28)),dec.final()]).toString()));
    if (Math.abs(Date.now()-data.issued)>90000) throw Error();
  } catch { return new Response(null,{status:403}); }
  const reply = (status:string) => Response.json({status,proof:createHmac("sha256",key("response"))
    .update(body+"."+status).digest("base64url")},{headers:{"Cache-Control":"no-store"}});
  try {
    const orgs = await getDb().select({id:schema.organization.id}).from(schema.organization).limit(2);
    const org = orgs[0]?.id;
    if (!org || orgs.length !== 1) return reply("setup");
    if (data.action === "suspend") {
      await suspendManaged(org,data.connectionId,data.issued);
      return reply("suspended");
    }
    const result = await configureUaz(org,data.baseUrl,data.token,undefined,undefined,data);
    return reply(result.connected ? "connected" : "disconnected");
  } catch (e) {
    if (e instanceof UazapiError && e.status===409) return reply(e.message.includes("Meta") ? "meta" : "conflict");
    return reply("error");
  }
}
