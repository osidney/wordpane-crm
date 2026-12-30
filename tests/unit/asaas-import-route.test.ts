import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/asaas/assinaturas/importar/route";

const mocks = vi.hoisted(() => ({ session:vi.fn(), preview:vi.fn(), save:vi.fn() }));
vi.mock("@/lib/auth/session", () => ({requireSession:mocks.session}));
vi.mock("@/lib/env", () => ({getEnv:() => ({ APP_BASE_URL:"https://crm.example" })}));
vi.mock("@/server/asaas/discover-subscriptions", () => ({discoverSubscriptions:mocks.preview}));
vi.mock("@/server/asaas/import-subscriptions", async original => ({
  ...await original<typeof import("@/server/asaas/import-subscriptions")>(),
  importSubscriptions:mocks.save,
}));

const url = "https://crm.example/api/asaas/assinaturas/importar";
const session = {role:"owner",organizationId:"org",userId:"owner"};
const item = {
  id:"sub_12",customer:"cus_31",description:"Plano",value:49.90,
  cycle:"MONTHLY",status:"ACTIVE",nextDueDate:"2027-01-20",contactId:null,
};
const post = (items:unknown[], origin="https://crm.example") => POST(new Request(url,{
  method:"POST",headers:{origin,"Content-Type":"application/json"},
  body:JSON.stringify({environment:"sandbox",items}),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ASAAS","on");
  mocks.session.mockResolvedValue(session);
});
afterEach(() => { vi.unstubAllEnvs(); });

it("exige operação no Financeiro inclusive para a prévia", async () => {
  mocks.session.mockResolvedValue({...session,role:"agent",access:{memberId:"m",confidential:false,
    policy:{scope:"all",triage:true,modules:{finance:"read"},actions:[]}}});
  expect((await GET(new Request(url))).status).toBe(403);
  expect((await post([item])).status).toBe(403);
  expect(mocks.preview).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});
it("ignora tentativas de usar outra organização, combinar consultas ou gravar de outra origem", async () => {
  for (const q of ["?organizationId=outra","?invoiceNumber=ABC","?offset=-1","?search=a","?history=1&search=abc"])
    expect((await GET(new Request(url+q))).status).toBe(422);
  expect((await post([item],"https://outra.example")).status).toBe(403);
  expect(mocks.preview).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});
it("não aceita número como ID, campos extras, datas inválidas, lotes repetidos ou acima de 100", async () => {
  for (const list of [[],[{...item,id:"123"}],[{...item,nextDueDate:"2027-02-31"}],
    [{...item,notify:true}],[item,item],Array.from({length:101},(_,i)=>({...item,id:"sub_"+i}))])
    expect((await post(list)).status).toBe(422);
  expect(mocks.save).not.toHaveBeenCalled();
});
it("mantém o número da fatura e o escopo da sessão, sem cache", async () => {
  mocks.preview.mockResolvedValue({items:[]});
  const page=await GET(new Request(url+"?offset=100&invoiceNumber=0012345"));
  expect(page.status).toBe(200);
  expect(page.headers.get("cache-control")).toContain("no-store");
  expect(mocks.preview).toHaveBeenCalledWith(session,100,"0012345");
  mocks.save.mockResolvedValue({created:[item.id]});
  expect((await post([item])).status).toBe(200);
  expect(mocks.save).toHaveBeenCalledWith(session,{environment:"sandbox",items:[item]});
});
it("oculta o recurso se o conector estiver desabilitado",async () => {
  vi.stubEnv("ASAAS","off");
  expect((await GET(new Request(url))).status).toBe(404);
  expect((await post([item])).status).toBe(404);
});
