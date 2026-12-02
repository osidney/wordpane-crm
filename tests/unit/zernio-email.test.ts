import { beforeEach, expect, it, vi } from "vitest";
import { emailHistory, listEmailThreads, replyToEmail } from "@/server/zernio/mail";
import { zernioFetch } from "@/server/zernio";
vi.mock("@/server/zernio", () => ({ zernioFetch: vi.fn() }));
const account = {accountId:"box",name:"@equipe@example.test",platform:"imap"};
const thread = {id:"ref/123",accountId:"box",participants:[{email:"equipe@example.test"},{email:"cliente@example.test",name:"Ana"}],subject:"Orçamento"};
const incoming = {id:"INBOX:9",threadId:thread.id,accountId:"box",date:"2026-01-10T08:00:00Z",folders:["INBOX"],from:{email:"cliente@example.test"},clean:{text:"Bom dia"}};
const outgoing = {...incoming,id:"Sent:20",folders:["Sent"],date:"2026-01-10T09:00:00Z",from:{email:"equipe@example.test"},to:[{email:"cliente@example.test"}],clean:{text:"Olá, Ana"}};
const history = {data:{...thread,messages:[outgoing,incoming]}};
const mock=vi.mocked(zernioFetch);
beforeEach(()=>mock.mockReset());
it("combina recebidos e enviados pelo ID do tópico e mantém a paginação de cada pasta",async()=>{
  mock.mockResolvedValueOnce({data:[thread],pagination:{nextCursor:"more-inbox"}})
    .mockResolvedValueOnce({data:[thread,{...thread,id:"sent-only"}]});
  const page=await listEmailThreads(account,"token");
  expect(page.items.map(t=>t.name)).toEqual(["Ana","Ana"]);
  mock.mockResolvedValueOnce({data:[]});
  await listEmailThreads(account,"token",page.next!);
  expect(mock.mock.calls.at(-1)?.[0]).toContain("cursor=more-inbox");
  expect(mock).toHaveBeenCalledTimes(3);
});
it("exibe os dois lados do tópico e responde ao ID da mensagem da caixa autorizada", async()=>{
  mock.mockResolvedValue(history);
  expect((await emailHistory(account,thread.id,"token")).items.map(m=>[m.text,m.outgoing])).toEqual([["Bom dia",false],["Olá, Ana",true]]);
  await replyToEmail(account,thread.id,"token","Respondido","key",incoming.id);
  expect(mock).toHaveBeenLastCalledWith("/email/messages/INBOX%3A9/reply",expect.objectContaining({method:"POST",body:{accountId:"box",mode:"reply",text:"Respondido"},headers:{"Idempotency-Key":"key"}}));
  await expect(replyToEmail(account,thread.id,"token","Teste","key","foreign")).rejects.toMatchObject({status:404});
});
it("encaminha a continuação de um tópico somente enviado ao destinatário original",async()=>{
  mock.mockResolvedValue({data:{...thread,messages:[outgoing]}});
  await replyToEmail(account,thread.id,"token","Continuação","key",outgoing.id);
  expect(mock).toHaveBeenLastCalledWith("/email/messages/Sent%3A20/reply",expect.objectContaining({body:{accountId:"box",mode:"reply",text:"Continuação",to:[{email:"cliente@example.test"}]}}));
});
