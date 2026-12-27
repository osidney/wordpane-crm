import { expect,it,vi } from "vitest";
import { randomUUID } from "node:crypto";
import { openEnvelope,seal } from "@/server/platform-envelope";
const secret="unit-test".repeat(6);
const sql=vi.hoisted(()=>vi.fn());
const reset=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/env",()=>({getEnv:()=>({BETTER_AUTH_SECRET:"unit-test".repeat(6)})}));
vi.mock("@/lib/db",()=>({getSql:()=>sql}));
vi.mock("@/lib/auth",()=>({getAuth:()=>({api:{requestPasswordReset:reset}})}));
const mail=vi.hoisted(()=>vi.fn(async()=>true));
vi.mock("@/server/mail/smtp",()=>({smtpEnabled:mail}));
import { POST } from "@/app/api/platform/access/route";
import { invitationDelivery } from "@/server/mail/team-links";

const command={nonce:randomUUID(),issued:Date.now(),action:"status",origin:"https://area.example",subject:null};
const request=(body:string)=>POST(new Request("https://example.test/api/platform/access",{method:"POST",body,headers:{"content-length":String(body.length)}}));
it("nega outro segredo, comando vencido e tentativa de acesso administrativo via painel",async()=>{
  for(const payload of [seal(secret+"x","request",command),seal(secret,"request",{...command,issued:Date.now()-90000})]){
    expect((await request(payload)).status).toBe(403);
  }
  const denied=await request(seal(secret,"request",{...command,action:"enter"}));
  expect(openEnvelope(secret,"reply:"+command.nonce,await denied.text())).toEqual({status:"denied"});
  expect(sql).not.toHaveBeenCalled();
});
it("envia somente ao proprietário e recusa a repetição de comandos",async()=>{
  const owner={id:"one",name:"A",email:"owner@example.test"};
  sql.mockResolvedValueOnce([{id:"org"}]).mockResolvedValueOnce([owner]).mockResolvedValueOnce([]).mockResolvedValueOnce([{id:"used"}]);
  reset.mockImplementationOnce(async()=>{const delivery=invitationDelivery.getStore()!;expect(delivery.recovery).toBe(true);delivery.delivered=true;});
  const body=seal(secret,"request",{...command,action:"reset",email:"ignored@example.test"});
  const submit=async()=>openEnvelope(secret,"reply:"+command.nonce,await (await request(body)).text());
  expect(await submit()).toEqual({status:"sent"});
  expect(reset).toHaveBeenCalledWith({body:{email:owner.email}});
  sql.mockResolvedValueOnce([{id:"org"}]).mockResolvedValueOnce([owner]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  expect(await submit()).toEqual({status:"denied"});
  expect(reset).toHaveBeenCalledTimes(1);
});
it("só oferece acesso automático ao titular correspondente sem vínculo prévio",async()=>{
  const subject="1".repeat(64);
  for(const [account,existing,automatic,expected] of [
    ["owner@example.test",null,true,true],["other@example.test",null,true,false],
    ["owner@example.test","org",true,false],["owner@example.test",null,false,false]
  ]){
    sql.mockResolvedValueOnce([{id:"org"}]).mockResolvedValueOnce([{id:"one",email:"owner@example.test",existing}]);
    const body=seal(secret,"request",{...command,subject,account,automatic});
    expect(openEnvelope(secret,"reply:"+command.nonce,await (await request(body)).text())).toMatchObject({automatic:expected,linked:false});
  }
});

it("só permite entrega pelo painel para administrador sem SMTP no CRM e com pedido explícito",async()=>{
  for(const [subject,relay,allowed] of [[null,false,false],["a".repeat(64),true,false],[null,true,true]] as const){
    const nonce=randomUUID();
    const owner={id:"u",name:"Ana",email:"ana@example.test"};
    sql.mockResolvedValueOnce([{id:"org"}]).mockResolvedValueOnce([owner]).mockResolvedValueOnce([]).mockResolvedValueOnce([{}]);
    mail.mockResolvedValueOnce(false);
    if(allowed)reset.mockImplementationOnce(async()=>{
      const delivery=invitationDelivery.getStore()!;
      expect(delivery.platformRelay?.email).toBe(owner.email);
      delivery.platformRelay!.token="demo-token";
    });
    const body=seal(secret,"request",{...command,nonce,subject,action:"reset",relay,account:"other@example.test"});
    const response=await (await request(body)).text();
    expect(response).not.toContain("demo-token");
    expect(openEnvelope(secret,"reply:"+nonce,response)).toEqual(allowed?
      {status:"relay",token:"demo-token",recipient:owner.email}:{status:"mail"});
  }
});
