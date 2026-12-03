import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { authorizedInstallation, returnToInstallation, serveOperation } from "@/server/agenda/google-managed";
vi.mock("@/lib/env",()=>({getEnv:()=>({APP_BASE_URL:"https://central.test",GOOGLE_OAUTH_BASE_URL:"https://oauth.test",ENCRYPTION_KEY:Buffer.alloc(32,1).toString("base64")})}));
const site="https://cliente.test";
const key="k".repeat(32);
beforeEach(()=>{
  vi.stubEnv("WORDPANE_GOOGLE_CLIENT_ID","central-id");
  vi.stubEnv("WORDPANE_GOOGLE_CLIENT_SECRET","central-secret");
  vi.stubEnv("WORDPANE_GOOGLE_INSTALLATIONS",JSON.stringify({[site]:key}));
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.useRealTimers();});
it("vincula o retorno à instalação autorizada e expira o estado",async()=>{
  expect(authorizedInstallation(site,key)).toBe(true);
  expect(authorizedInstallation("https://outro.test",key)).toBe(false);
  expect(authorizedInstallation(site,"incorreta")).toBe(false);
  const state="a".repeat(64);
  const start=await serveOperation(site,{action:"start",state,challenge:"x".repeat(43)});
  const params=new URL((await start.json()).url).searchParams;
  expect(params.get("redirect_uri")).toBe("https://central.test/api/google/wordpane");
  const ticket=params.get("state")!;
  expect(returnToInstallation(ticket).url.href).toBe(site+"/api/settings/google/connect");
  expect(returnToInstallation(ticket).state).toBe(state);
  vi.useFakeTimers();vi.setSystemTime(Date.now()+610000);
  expect(()=>returnToInstallation(ticket)).toThrow();
});
it("renova a autorização somente para a instalação que recebeu o vínculo",async()=>{
  const google=vi.fn().mockResolvedValueOnce(Response.json({refresh_token:"refresh-from-google"})).mockResolvedValueOnce(Response.json({access_token:"access",expires_in:3600}));
  vi.stubGlobal("fetch",google);
  const exchange=await serveOperation(site,{action:"exchange",code:"code",verifier:"v".repeat(48)});
  const ticket=(await exchange.json()).refresh_token;
  expect(ticket).not.toContain("refresh-from-google");
  expect((await serveOperation("https://outro.test",{action:"refresh",ticket})).status).toBe(403);
  expect(google).toHaveBeenCalledTimes(1);
  const result=await serveOperation(site,{action:"refresh",ticket});
  expect(await result.json()).toEqual({access_token:"access",expires_in:3600});
});
