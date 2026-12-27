import { createHash, randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { openEnvelope, seal } from "@/server/platform-envelope";
import { consultSupport, supportWrite } from "@/server/platform-support";
import { hasPermission, presets } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { POST } from "@/app/api/platform/support/route";

const sql = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ BETTER_AUTH_SECRET: "support-test".repeat(4) }) }));
const secret = "support-test".repeat(4);
const origin = "https://cliente.wordpanecrm.com.br";
const activation = { id:randomUUID(), grant:randomUUID(), nonce:randomUUID(), issued:Date.now(), origin };
const owner = {org:"org",owner:"user",member:"op",email:"owner@example.test"};
const session: SessionContext = { organizationId:"org", userId:"user", role:"owner" };
const row = {
  id:"op", name:"Equipe", installation_id:activation.id, origin, grant_id:activation.grant, owner_id:"user",
  owner_fingerprint:createHash("sha256").update(JSON.stringify(["org","user","op",owner.email])).digest("hex"),
};
const summary = {action:"summary"} as const;
const activate = (fields:object, key=secret) => {
  const body=seal(key,"support:activate:v1",{...activation,...fields});
  return POST(new Request("https://crm.test/api/platform/support",{
    method:"POST",headers:{"content-length":String(body.length)},body,
  }));
};
beforeEach(() => {
  sql.mockReset();
  vi.stubEnv("WORDPANE_SUPPORT_PLATFORM_ORIGIN",origin);
});

it("recusa origem alheia, credencial incorreta e solicitação vencida antes do banco",async ()=>{
  for(const origin of ["http://cliente.wordpanecrm.com.br","https://exemplo.test","https://cliente.wordpanecrm.com.br/conta"])
    expect((await activate({origin})).status).toBe(403);
  expect((await activate({},secret+"x")).status).toBe(403);
  expect((await activate({issued:Date.now()-120000})).status).toBe(403);
  expect(sql).not.toHaveBeenCalled();
});

it("exige proprietário único e confirmação nova da instalação",async ()=>{
  for(const owners of [[],[owner,owner]]){
    sql.mockResolvedValueOnce(owners);
    expect((await activate({})).status).toBe(403);
  }
  sql.mockResolvedValueOnce([owner]).mockResolvedValueOnce([{}]);
  const ok=await activate({});
  expect(openEnvelope(secret,"support:ready:v1:"+activation.nonce,await ok.text())).toEqual({ready:true,grant:activation.grant});
  sql.mockResolvedValueOnce([owner]).mockResolvedValueOnce([]);
  expect((await activate({})).status).toBe(403);
});

it("não libera automaticamente a fila para gestores ou usuários com acesso comum à Caixa de entrada",async ()=>{
  for (const role of ["member","admin"]) {
    expect(hasPermission({role},"platformSupport")).toBe(false);
    for (const policy of Object.values(presets)) {
      expect(hasPermission({role,access:{memberId:"op",confidential:false,policy}},"platformSupport")).toBe(false);
    }
    await expect(consultSupport(getSql(),secret,{...session,role},summary)).rejects.toMatchObject({status:403});
  }
  const readOnly:SessionContext = {...session,role:"member",access:{memberId:"op",confidential:false,
    policy:{scope:"mine",triage:false,actions:["platformSupport"],modules:{inbox:"read"}}}};
  await expect(consultSupport(getSql(),secret,readOnly,{action:"close",ticket:randomUUID(),clientId:randomUUID()})).rejects.toMatchObject({status:403});
  expect(sql).not.toHaveBeenCalled();
});

it("não consulta a plataforma sem vínculo ou com alteração do proprietário",async ()=>{
  const transport=vi.fn();
  sql.mockResolvedValueOnce([]).mockResolvedValueOnce([row]).mockResolvedValueOnce([{...owner,email:"outra@example.test"}]);
  for(let i=0;i<2;i++) await expect(consultSupport(getSql(),secret,session,summary,transport)).rejects.toMatchObject({status:403});
  expect(transport).not.toHaveBeenCalled();
});

it("liga a resposta à consulta e impede que o CRM anterior continue respondendo após a troca",async ()=>{
  const transport:typeof fetch=async (url,init)=>{
    expect(url).toBe(origin+"/api/internal/support");
    expect(init?.redirect).toBe("error");
    const {id,body}=JSON.parse(String(init?.body));
    expect(id).toBe(activation.id);
    const data=openEnvelope(secret,"support:query:v1",body) as {nonce:string};
    expect(data).toMatchObject({actor:{id:"op",name:"Equipe"},grant:activation.grant,command:summary});
    return Response.json({body:seal(secret,"support:result:v1:"+data.nonce,{active:true,open:5})});
  };
  sql.mockResolvedValueOnce([row]).mockResolvedValueOnce([owner]);
  expect(await consultSupport(getSql(),secret,session,summary,transport)).toEqual({active:true,open:5});
  sql.mockResolvedValueOnce([row]).mockResolvedValueOnce([owner]);
  await expect(consultSupport(getSql(),secret,session,summary,async ()=>new Response(null,{status:403}))).rejects.toMatchObject({status:403});
  sql.mockResolvedValueOnce([row]).mockResolvedValueOnce([owner]);
  await expect(consultSupport(getSql(),secret,session,summary,async ()=>Response.json({body:seal(secret,"support:result:v1:outro",{})}))).rejects.toThrow();
});

it("aceita somente respostas válidas e encerramento, sem destino ou operador definidos pelo navegador",()=>{
  const reply={action:"reply",message:"Bom dia",ticket:randomUUID(),clientId:randomUUID()};
  expect(supportWrite.parse(reply)).toEqual(reply);
  for(const fields of [{message:" "},{message:"a".repeat(6001)},{actor:"fake"},{id:randomUUID()},{action:"close"}]){
    expect(supportWrite.safeParse({...reply,...fields}).success).toBe(false);
  }
});
