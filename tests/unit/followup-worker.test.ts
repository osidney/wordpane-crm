import { afterEach, describe, expect, it, vi } from "vitest";

const mocks=vi.hoisted(()=>({
  sql:vi.fn(),chat:vi.fn(),send:vi.fn(),tx:vi.fn(),
}));
vi.mock("@/lib/db",async original=>({...await original<typeof import("@/lib/db")>(),getSql:()=>mocks.sql}));
vi.mock("@/lib/ai",()=>({chatJson:mocks.chat}));
vi.mock("@/server/inbox/send",()=>({sendText:mocks.send,SendError:class extends Error{}}));
vi.mock("@/server/agenda/settings",()=>({getSettings:async()=>({
  timezone:"America/Sao_Paulo",weeklyHours:{mon:[{start:"09:00",end:"18:00"}]},
})}));

import { processFollowups } from "@/server/followup/service";

afterEach(()=>{
  vi.resetAllMocks();
  vi.useRealTimers();
});

function setup(replyDuringDraft=false, message?:string, paused=false) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T13:00:00Z"));
  const run={id:"run",organization_id:"org",conversation_id:"chat",owner_id:"member",
    title:"Acompanhar proposta",step:0,steps:[message ? {mode:"message",hours:24,message} : {mode:"automatic",hours:24}],
    state:"processing",version:"2026-12-07 13:00:00+00",due_at:"2026-12-07T13:00:00Z"};
  const live={moduleAvailable:true,anchor:"original",direction:"out",consent:true,ai_enabled:true,enabled:true};
  const draft="Olá! Posso esclarecer algum ponto da proposta?";
  let claimed=false;
  let replied=false;
  mocks.sql.mockImplementation((strings:TemplateStringsArray|string[])=>{
    const query=strings.join("?");
    if(query.includes("from autonomy_control"))return [{stopped:paused}];
    if (query.includes("set state='processing'")) {
      if (claimed) return [];
      claimed=true;
      return [run];
    }
    if (query.includes("select user_id,role") || query.includes("select role from member"))
      return [{user_id:"owner",role:"owner"}];
    if (query.includes("select c.id,c.channel")) return [{...live,inboundChanged:replied}];
    if (query.includes("select anchor_id")) return [{anchor_id:"original"}];
    if (query.includes("select direction,left")) return [{direction:"out",text:"Segue a proposta."}];
    if (query.includes("set state='sending',claimed_at=clock_timestamp(),draft"))
      return [{...run,state:"sending",version:"2026-12-07 13:00:01+00"}];
    if (query.includes("returning id")) return [{id:"run"}];
    return [];
  });
  const sql=mocks.sql as typeof mocks.sql & {begin:(fn:(tx:typeof mocks.tx)=>unknown)=>unknown};
  sql.begin=fn=>fn(mocks.tx);
  mocks.tx.mockReturnValue([{id:"run"}]);
  mocks.chat.mockImplementation(async()=>{
    replied=replyDuringDraft;
    return {ok:true,data:{draft}};
  });
  mocks.send.mockImplementation(async (input:{beforeSend:()=>Promise<void>})=>{
    await input.beforeSend();
    return {messageId:"mock-sent"};
  });
  return draft;
}

describe("Worker de Follow-up",()=>{
  it("interrompe antes de gerar e enviar durante a pausa central",async()=>{
    setup(false,undefined,true);
    await processFollowups();
    expect(mocks.chat).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.sql.mock.calls.some(c=>c.includes("Automação pausada na Central de autonomia. Revise o retorno."))).toBe(true);
  });
  it("uses the generated draft and records a confirmed send",async()=>{
    const draft=setup();
    await processFollowups();
    expect(mocks.chat).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.send.mock.calls[0]?.[0]).toMatchObject({text:draft,aiGenerated:true});
    expect(mocks.tx.mock.calls.some(call=>call.includes("sent") && call.includes("mock-sent"))).toBe(true);
  });
  it("sends the configured text under the automated rules without invoking the model",async()=>{
    const message="Olá! Posso ajudar com sua proposta?";
    setup(false,message);
    await processFollowups();
    expect(mocks.chat).not.toHaveBeenCalled();
    expect(mocks.send).toHaveBeenCalledOnce();
    expect(mocks.send.mock.calls[0]?.[0]).toMatchObject({text:message,aiGenerated:false,automated:true});
  });
  it("não repete o envio ao consultar novamente uma execução já reservada",async()=>{
    setup(false,"Retorno de teste");
    await processFollowups();
    await processFollowups();
    expect(mocks.send).toHaveBeenCalledOnce();
  });
  it("stops if a customer reply arrives while the model prepares a follow-up",async()=>{
    setup(true);
    await processFollowups();
    expect(mocks.chat).toHaveBeenCalledOnce();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.sql.mock.calls.some(call=>call.includes("stopped") && call.includes("O cliente voltou a conversar."))).toBe(true);
  });
});
