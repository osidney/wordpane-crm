import { afterEach, describe, expect, it, vi } from "vitest";
import { matchCustomer } from "@/server/asaas/customer-match";

const access = {environment: "sandbox" as const, key: "test"};
const cpf = "12345678901";
const first = {id: "cus_a", cpfCnpj:"123.456.789-01", phone:"11999990000"};
const second = {id: "cus_b", cpfCnpj:cpf};
function pages(...results: unknown[]) {
  const mock = vi.fn(async () => Response.json(results.shift()));
  vi.stubGlobal("fetch", mock);
  return mock;
}
afterEach(() => vi.unstubAllGlobals());

describe("Vínculo do pagador no Asaas", () => {
  it("reaproveita um CPF exato e ignora cadastros removidos", async () => {
    pages({data:[first,{...second,deleted:true}]});
    expect(await matchCustomer(access,cpf,"key")).toBe("cus_a");
  });
  it("não duplica a mesma opção e aceita CNPJ formatado", async () => {
    const row = {id:"cus_c",cpfCnpj:"12.345.678/0001-99"};
    pages({data:[row,row]});
    expect(await matchCustomer(access,"12345678000199","key")).toBe("cus_c");
  });
  it("procura a referência da organização nas páginas seguintes", async () => {
    const fetch = pages({data:[first],hasMore:true},{data:[{...second,externalReference:"key"}]});
    expect(await matchCustomer(access,cpf,"key")).toBe("cus_b");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("pede escolha sem divulgar os dados completos nem emitir pagamento", async () => {
    const fetch = pages({data:[first,second]});
    const error = await matchCustomer(access,cpf,"key").catch(e=>e);
    expect(error).toMatchObject({lastFour:"8901",options:[{id:"cus_a"},{id:"cus_b"}]});
    expect(JSON.stringify(error)).not.toContain(first.phone);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("valida a escolha na nova consulta", async () => {
    pages({data:[first,second]}, {data:[first]}, {data:[]});
    expect(await matchCustomer(access,cpf,"key","cus_b")).toBe("cus_b");
    await expect(matchCustomer(access,cpf,"key","cus_b")).rejects.toThrow("mudou");
    await expect(matchCustomer(access,cpf,"key","cus_b")).rejects.toThrow("mudou");
  });
  it("bloqueia documento diferente e paginação incompleta", async () => {
    pages({data:[{...first,cpfCnpj:"00000000000"}]}, {data:[],hasMore:true});
    await expect(matchCustomer(access,cpf,"key")).rejects.toThrow("diverge");
    await expect(matchCustomer(access,cpf,"key")).rejects.toThrow("lista completa");
  });
});
