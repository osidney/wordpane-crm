import { beforeEach, expect, it, vi } from "vitest";
import { emailHistory, listEmailThreads, replyToEmail } from "@/server/zernio/mail";
import { zernioFetch } from "@/server/zernio";
vi.mock("@/server/zernio", () => ({ zernioFetch: vi.fn() }));
const account = {accountId:"box",name:"@equipe@example.test",platform:"imap",connectedAt:new Date("2026-01-10T08:00:00Z")};
const thread = {id:"ref/123",accountId:"box",participants:[{email:"equipe@example.test"},{email:"cliente@example.test",name:"Ana"}],subject:"Orçamento",latestMessageReceivedAt:"2026-01-10T08:00:00Z"};
const incoming = {id:"INBOX:9",threadId:thread.id,accountId:"box",date:"2026-01-10T08:00:00Z",folders:["INBOX"],from:{email:"cliente@example.test"},clean:{text:"Bom dia"}};
const outgoing = {...incoming,id:"Sent:20",folders:["Sent"],date:"2026-01-10T09:00:00Z",from:{email:"equipe@example.test"},to:[{email:"cliente@example.test"}],clean:{text:"Olá, Ana"}};
const history = {data:{...thread,messages:[outgoing,incoming]}};
const mock=vi.mocked(zernioFetch);
beforeEach(()=>mock.mockReset());
it("lista apenas a entrada desde a conexão, inclusive no limite e nas páginas seguintes", async () => {
  const previous = "2026-01-10T07:59:59Z";
  mock.mockResolvedValueOnce({data:[thread, {...thread,id:"antigo",latestMessageReceivedAt:previous,latestMessageSentAt:outgoing.date},
    {...thread,id:"sem-entrada",latestMessageReceivedAt:null}],pagination:{nextCursor:"more-inbox"}});
  const page = await listEmailThreads(account,"token");
  expect(page.items.map(t => t.id)).toEqual([thread.id]);
  mock.mockResolvedValueOnce({data:[]});
  await listEmailThreads(account,"token",page.next!);
  for(const [url] of mock.mock.calls) {
    const query = new URL(url,"https://example.test").searchParams;
    expect(query.get("folder")).toBe("inbox");
    expect(query.get("after")).toBe(account.connectedAt.toISOString());
  }
  expect(mock.mock.calls[1]?.[0]).toContain("cursor=more-inbox");
});
it("exibe os dois lados do tópico e responde ao ID da mensagem da caixa autorizada", async()=>{
  mock.mockResolvedValue(history);
  expect((await emailHistory(account,thread.id,"token")).items.map(m=>[m.text,m.outgoing])).toEqual([["Bom dia",false],["Olá, Ana",true]]);
  await replyToEmail(account,thread.id,"token","Respondido","key",incoming.id);
  expect(mock).toHaveBeenLastCalledWith("/email/messages/INBOX%3A9/reply",expect.objectContaining({method:"POST",body:{accountId:"box",mode:"reply",text:"Respondido"},headers:{"Idempotency-Key":"key"}}));
  await expect(replyToEmail(account,thread.id,"token","Teste","key","foreign")).rejects.toMatchObject({status:404});
});
it("oculta o histórico anterior, inclusive na validação da resposta",async()=>{
  const old={...incoming,id:"antigo",date:"2026-01-09T08:00:00Z"};
  mock.mockResolvedValue({data:{...thread,messages:[old,outgoing,incoming]}});
  expect((await emailHistory(account,thread.id,"token")).items.map(m=>m.id)).toEqual([incoming.id,outgoing.id]);
  await expect(replyToEmail(account,thread.id,"token","Teste","key",old.id)).rejects.toMatchObject({status:404});
  mock.mockResolvedValue({data:{...thread,messages:[old,outgoing]}});
  expect((await emailHistory(account,thread.id,"token")).items).toEqual([]);
});
