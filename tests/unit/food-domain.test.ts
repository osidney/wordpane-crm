import { beforeEach,describe,it,expect,vi } from "vitest";
import { foodDomain } from "@/server/food/domain";

const mock=vi.hoisted(()=>({query:vi.fn(),resolve:vi.fn()}));
vi.mock("@/lib/db",()=>({getSql:()=>mock.query}));
vi.mock("@/lib/env",()=>({getEnv:()=>({APP_BASE_URL:"https://crm.example.org"})}));
vi.mock("node:dns/promises",()=>({Resolver:class {resolveTxt=mock.resolve;}}));

describe("Domínio verificado do cardápio",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mock.query.mockResolvedValue([{id:"a",slug:"forno"},{id:"b",slug:"centro"}]);
  });
  it("reserva o login para o host da aplicação e não consulta host inválido",async()=>{
    for(const name of ["CRM.example.org:443",null,"127.0.0.1","x.test/path","localhost","bad.example.org@x.test"]){
      expect(await foodDomain(name)).toBeNull();
    }
    expect(mock.query).not.toHaveBeenCalled();
    expect(mock.resolve).not.toHaveBeenCalled();
  });
  it("confere os fragmentos do TXT com a loja publicada",async()=>{
    mock.resolve.mockResolvedValue([["wordpane=","b"]]);
    expect(await foodDomain("MENU.example.org:443")).toBe("centro");
    expect(mock.resolve).toHaveBeenCalledWith("_wordpane-cardapio.menu.example.org");
  });
  it("não direciona quando o domínio não está mapeado, o TXT diverge ou há mais de uma resposta válida",async()=>{
    mock.query.mockResolvedValueOnce([]);
    expect(await foodDomain("novo.example.org")).toBeNull();
    expect(mock.resolve).not.toHaveBeenCalled();
    for(const entries of [[["wordpane=c"]],[["wordpane=a"],["wordpane=b"]],[]]){
      mock.resolve.mockResolvedValueOnce(entries);
      expect(await foodDomain("menu.example.org")).toBeNull();
    }
    mock.resolve.mockRejectedValueOnce(new Error("timeout"));
    expect(await foodDomain("menu.example.org")).toBeNull();
  });
});
