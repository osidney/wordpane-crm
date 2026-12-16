import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/agenda/chat/route";

const access = vi.hoisted(() => ({operate:true, readable:true}));
const lookup = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/lib/auth/session", () => ({requireSession: async () => ({organizationId:"org",userId:"user",role:"owner"})}));
vi.mock("@/server/agenda/flag", () => ({agendaEnabled: () => true}));
vi.mock("@/server/zernio/inbox-extra", () => ({sameOriginWrite: () => true}));
vi.mock("@/lib/auth/crm-access", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/auth/crm-access")>(),
  canUseModule: (_user:unknown, module:string) => module !== "inbox" || access.operate,
}));
vi.mock("@/server/access/scope", async importOriginal => ({
  ...await importOriginal<typeof import("@/server/access/scope")>(),
  canReadConversation: async () => access.readable,
}));
vi.mock("@/server/inbox/queries", () => ({getConversation:lookup}));

it.each([
  {action:"message",id:crypto.randomUUID(),date:"2030-01-02",time:"12:00",body:"Olá"},
  {action:"meet",startUtc:"2030-01-02T12:00:00.000Z",title:"Retorno"},
])("verifica permissões e escopo antes de agendar $action", async action => {
  const send = () => POST(new Request("http://localhost/api/agenda/chat",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({...action,target:{conversationId:"chat"}}),
  }));
  lookup.mockClear();
  access.operate=false;
  access.readable=true;
  expect((await send()).status).toBe(403);
  access.operate=true;
  access.readable=false;
  expect((await send()).status).toBe(404);
  expect(lookup).not.toHaveBeenCalled();
  access.readable=true;
  expect((await send()).status).toBe(404);
  expect(lookup).toHaveBeenCalledWith("org","chat");
});
