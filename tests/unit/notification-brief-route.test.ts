import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {POST} from "@/app/api/pipeline/action-reminders/summary/route";

const f=vi.hoisted(()=>({model:vi.fn(),origin:vi.fn(),allowed:vi.fn(),budget:vi.fn()}));
vi.mock("@/lib/auth/session",()=>({requireSession:async()=>({userId:"user",organizationId:"org"})}));
vi.mock("@/server/access/authorize",()=>({authorizeCrmRequest:async()=>undefined}));
vi.mock("@/lib/ai",()=>({chatJson:f.model}));
vi.mock("@/lib/auth/crm-access",()=>({canUseModule:f.allowed}));
vi.mock("@/server/oauth/puerta",()=>({mismoOrigen:f.origin}));
vi.mock("@/lib/rate-limit",()=>({checkRateLimit:f.budget}));

const counts={atendimentos:3,foraDoPrazo:2,alertas:0,mencoes:0,retornos:2,outros:4};
const submit=(payload:unknown=counts)=>POST(new Request("http://localhost/api/pipeline/action-reminders/summary",{
  method:"POST",body:JSON.stringify(payload),headers:{"content-type":"application/json"},
}));

beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubEnv("CRM_STRICT_BROWSER_AUTH","false");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR","0");
  f.origin.mockReturnValue(true);
  f.allowed.mockReturnValue(true);
  f.budget.mockReturnValue({allowed:true});
});
afterEach(()=>vi.unstubAllEnvs());

it("envia apenas contagens com o provedor da organização",async()=>{
  f.model.mockResolvedValue({ok:true,data:{summary:"Atenda a fila por ordem de espera."}});
  const result=await submit();
  expect((await result.json()).ai).toBe(true);
  expect(result.headers.get("cache-control")).toContain("no-store");
  expect(f.model).toHaveBeenCalledWith(expect.anything(),
    [expect.anything(),{role:"user",content:JSON.stringify(counts)}],
    expect.objectContaining({organizationId:"org",usageContext:{kind:"intelligence_query"}}));
});
it("sem provedor, permissão, cota ou no simulador usa orientação local",async()=>{
  f.allowed.mockReturnValueOnce(false);
  f.budget.mockReturnValueOnce({allowed:false});
  expect((await (await submit()).json()).ai).toBe(false);
  expect((await (await submit()).json()).ai).toBe(false);
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR","1");
  expect((await (await submit()).json()).ai).toBe(false);
  expect(f.model).not.toHaveBeenCalled();
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR","0");
  f.model.mockRejectedValueOnce(new Error("erro reservado"));
  const fallback=await (await submit()).json();
  expect(fallback.ai).toBe(false);
  expect(fallback.summary).not.toContain("reservado");
});
it("bloqueia outra origem, parâmetros livres e contagens inconsistentes",async()=>{
  f.origin.mockReturnValueOnce(false);
  expect((await submit()).status).toBe(403);
  expect((await submit({...counts,nome:"teste"})).status).toBe(422);
  expect((await submit({...counts,foraDoPrazo:9})).status).toBe(422);
  expect(f.model).not.toHaveBeenCalled();
});
