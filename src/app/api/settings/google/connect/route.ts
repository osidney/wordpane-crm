import { managedAvailable, managedClient, managedRequest } from "@/server/agenda/google-managed";
import { randomBytes,createHash } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { agendaEnabled } from "@/server/agenda/flag";
import { GOOGLE_SCOPE,googleConnector } from "@/server/agenda/connectors/google";
import { saveGoogleCredentials } from "@/server/agenda/connectors/google-credentials";
import { upsertSettings } from "@/server/agenda/settings";
import { sameOriginWrite } from "@/server/zernio/inbox-extra";

const path="/api/settings/google/connect", name="wordpane_meet_oauth";
const fields=z.union([z.object({managed:z.literal(true)}),z.object({clientId:z.string().trim().min(1).max(250),clientSecret:z.string().trim().min(1).max(250),calendarId:z.string().trim().max(300).optional()})]);
function callback(){return new URL(path,getEnv().APP_BASE_URL).href;}
export const POST=withAuth(async(session,req:Request)=>{
  if(!agendaEnabled()||!canConfigure(session.role)||!sameOriginWrite(req)) return apiError(403,"access","Acesso restrito à administração.");
  const body=await parseBody(req,fields);if(!body.ok)return body.response;
  const managed="managed" in body.data;
  if(managed && !managedAvailable()) return apiError(503,"setup","A conexão WordPane aguarda a configuração do aplicativo Google.");
  const state=randomBytes(32).toString("hex"),verifier=randomBytes(48).toString("base64url");
  const flow={...body.data,org:session.organizationId,user:session.userId,state,verifier,expires:Date.now()+600000};
  const value=Buffer.from(JSON.stringify(encryptSecret(JSON.stringify(flow)))).toString("base64url");
  (await cookies()).set(name,value,{path,httpOnly:true,sameSite:"lax",secure:callback().startsWith("https:"),maxAge:600});
  if ("managed" in body.data) {
    try {
      const result=await managedRequest({action:"start",state,challenge:createHash("sha256").update(verifier).digest("base64url")});
      if(result.ok) return Response.json({url:(await result.json()).url});
    } catch {}
    return apiError(503,"setup","Não foi possível iniciar a conexão WordPane.");
  }
  const params=new URLSearchParams({client_id:body.data.clientId,redirect_uri:callback(),response_type:"code",access_type:"offline",prompt:"consent",scope:GOOGLE_SCOPE,state,
    code_challenge_method:"S256",code_challenge:createHash("sha256").update(verifier).digest("base64url")});
  return Response.json({url:"https://accounts.google.com/o/oauth2/v2/auth?"+params});
});
export const GET=withAuth(async(session,req:Request)=>{
  if(!agendaEnabled()||!canConfigure(session.role)) return apiError(403,"access","Acesso restrito à administração.");
  const jar=await cookies(),value=jar.get(name)?.value;
  const done=(ok:boolean)=>Response.redirect(new URL("/settings/calendar?google="+(ok?"conectado":"falha"),getEnv().APP_BASE_URL),303);
  if(!value)return done(false);
  jar.set(name,"",{path,maxAge:0});
  try {
    const flow=JSON.parse(decryptSecret(JSON.parse(Buffer.from(value,"base64url").toString())));
    const params=new URL(req.url).searchParams,code=params.get("code");
    if(!code||flow.org!==session.organizationId||flow.user!==session.userId||flow.expires<Date.now()||params.get("state")!==flow.state)return done(false);
    const res=flow.managed ? await managedRequest({action:"exchange",code,verifier:flow.verifier}) : await fetch(getEnv().GOOGLE_OAUTH_BASE_URL+"/token",{method:"POST",body:new URLSearchParams({client_id:flow.clientId,client_secret:flow.clientSecret,code,
      redirect_uri:callback(),code_verifier:flow.verifier,grant_type:"authorization_code"}),signal:AbortSignal.timeout(15000)});
    if(!res.ok)return done(false);
    const {refresh_token}=await res.json(); if(typeof refresh_token!=="string"||!refresh_token)return done(false);
    const creds={clientId:flow.managed?managedClient:flow.clientId,clientSecret:flow.managed?managedClient:flow.clientSecret,refreshToken:refresh_token,calendarId:flow.calendarId||"primary",status:"connected" as const};
    if(!(await googleConnector.testConnection(creds)).ok)return done(false);
    await saveGoogleCredentials({...creds,organizationId:session.organizationId});
    await upsertSettings(session.organizationId,{connector:"google"});
    return done(true);
  } catch {return done(false);}
});
