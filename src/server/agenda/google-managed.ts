import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

export const managedClient = "wordpane-managed";
const brokerPath = "/api/google/wordpane";
export const tenantCallback = "/api/settings/google/connect";
const scope = "https://www.googleapis.com/auth/calendar.events";
const origin = () => new URL(getEnv().APP_BASE_URL).origin;
const hostsBroker = () => Boolean(process.env.WORDPANE_GOOGLE_CLIENT_ID && process.env.WORDPANE_GOOGLE_CLIENT_SECRET);
const remote = () => process.env.WORDPANE_GOOGLE_BROKER_ORIGIN;
export function managedAvailable() {
  return hostsBroker() || Boolean(remote()?.startsWith("https://") && process.env.WORDPANE_GOOGLE_INSTALLATION_KEY);
}

// Each installation has its own key and a fixed, operator-registered return origin.
export function authorizedInstallation(site: string, key: string) {
  if (!hostsBroker() || !key || new URL(site).origin !== site || !site.startsWith("https://")) return false;
  const registry = JSON.parse(process.env.WORDPANE_GOOGLE_INSTALLATIONS || "{}");
  const expected = Object.hasOwn(registry, site) && registry[site];
  const digest = (s:string) => createHash("sha256").update(s).digest();
  return typeof expected === "string" && expected.length >= 32 && timingSafeEqual(digest(expected), digest(key));
}

export const operation = z.discriminatedUnion("action", [
  z.object({action:z.literal("start"), state:z.string().regex(/^[0-9a-f]{64}$/), challenge:z.string().regex(/^[\w-]{43}$/)}),
  z.object({action:z.literal("exchange"), code:z.string().min(1).max(4096), verifier:z.string().min(43).max(128)}),
  z.object({action:z.literal("refresh"), ticket:z.string().min(1).max(16384)}),
]);
type Operation = z.infer<typeof operation>;
function seal(data:object) {
  return Buffer.from(JSON.stringify(encryptSecret(JSON.stringify(data)))).toString("base64url");
}
function unseal(ticket:string) {
  return JSON.parse(decryptSecret(JSON.parse(Buffer.from(ticket,"base64url").toString())));
}
export function returnToInstallation(state:string) {
  const data = unseal(state);
  if (data.kind !== "callback" || !(data.expires > Date.now())) throw Error("Autorização expirada.");
  return {url:new URL(tenantCallback, data.site), state:String(data.state)};
}
export async function serveOperation(site:string, op:Operation, signal?: AbortSignal):Promise<Response> {
  if (!hostsBroker()) return Response.json({error:"Configuração pendente."},{status:503});
  const clientId = process.env.WORDPANE_GOOGLE_CLIENT_ID!;
  const callback = origin() + brokerPath;
  if (op.action === "start") {
    const state = seal({kind:"callback",site,state:op.state,expires:Date.now()+600000});
    const query = new URLSearchParams({client_id:clientId,redirect_uri:callback,state,scope,response_type:"code",
      access_type:"offline",prompt:"select_account consent",code_challenge:op.challenge,code_challenge_method:"S256"});
    return Response.json({url:"https://accounts.google.com/o/oauth2/v2/auth?"+query});
  }
  const params = new URLSearchParams({client_id:clientId,client_secret:process.env.WORDPANE_GOOGLE_CLIENT_SECRET!});
  if (op.action === "exchange") {
    params.set("grant_type","authorization_code");
    params.set("code",op.code);
    params.set("code_verifier",op.verifier);
    params.set("redirect_uri",callback);
  } else {
    const data = unseal(op.ticket);
    if (data.kind !== "refresh" || data.site !== site) return Response.json({error:"Conexão inválida."},{status:403});
    params.set("grant_type","refresh_token");
    params.set("refresh_token",data.token);
  }
  const res = await fetch(getEnv().GOOGLE_OAUTH_BASE_URL+"/token",{method:"POST",body:params,signal:signal ?? AbortSignal.timeout(15000),cache:"no-store"});
  if (!res.ok) return Response.json({error:"O Google recusou a autorização."},{status:res.status});
  const data = await res.json();
  if (op.action === "exchange" && data.refresh_token)
    return Response.json({refresh_token:seal({kind:"refresh",site,token:data.refresh_token})});
  if (op.action === "refresh" && data.access_token)
    return Response.json({access_token:data.access_token,expires_in:data.expires_in});
  return Response.json({error:"Autorização incompleta."},{status:422});
}
export async function managedRequest(op:Operation, signal?: AbortSignal) {
  if (hostsBroker()) return serveOperation(origin(),op,signal);
  if (!managedAvailable()) throw Error("Conexão WordPane indisponível.");
  return fetch(new URL(brokerPath,remote()),{method:"POST",redirect:"error",cache:"no-store",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+process.env.WORDPANE_GOOGLE_INSTALLATION_KEY},
    body:JSON.stringify({site:origin(),operation:op}),signal:signal ?? AbortSignal.timeout(20000)});
}
