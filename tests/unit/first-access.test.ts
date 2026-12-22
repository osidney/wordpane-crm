import {describe,expect,it} from "vitest";
import {advance,journeyFor,type Progress} from "@/server/onboarding/first-access";
import {presets} from "@/lib/auth/crm-access";
import {availableTopics} from "@/lib/crm-help";
import {MENU_HREFS} from "@/lib/nav";

const modules={finance:true,proposals:true,tasks:true,agenda:true};
const owner={role:"owner",organizationId:"org",userId:"u"};
const admin=journeyFor(owner,modules);
const initial:Progress={status:"new",completed:[],last_step:null};
const member=(role:string)=>({...owner,role:"member",access:{memberId:"m",policy:presets[role]!,confidential:false}});
describe("Primeiros passos",()=>{
  it.each([["Atendimento","Atendente"],["Comercial","Vendedor"],["Gestor","Gestor"],["Financeiro","Financeiro"]])("configura o perfil %s", (preset,profile)=>{
    const plan=journeyFor(member(preset),modules);
    expect(plan.profile).toBe(profile);
    expect(plan.steps.some(step=>step.href.startsWith("/settings"))).toBe(false);
    const supported=availableTopics(MENU_HREFS.map(href=>({href}))).map(t=>t.href);
    for(const step of plan.steps) expect(supported).toContain(step.href);
  });
  it("evita módulos desativados e respeita as permissões alteradas",()=>{
    const limited=journeyFor(member("Atendimento"),{...modules,tasks:false,agenda:false});
    expect(limited.steps.map(x=>x.key)).toEqual(["inbox","contacts","today"]);
    const next=advance(limited,{...initial,completed:["company","pipeline","contacts"]},"open",undefined,[]);
    expect(next.completed).toEqual(["contacts"]);
  });
  it("não confunde um tour com a configuração real",()=>{
    const result=advance(admin,initial,"finish","/settings/company",["channel"]);
    expect(result.completed).toEqual(["channel"]);
    expect(result.last_step).toBe("company");
    expect(advance(admin,result,"restart",undefined,["team"]).completed).toEqual(["team"]);
  });
  it("permite continuar depois, dispensar, retomar e trabalhar sozinho",()=>{
    let state=advance(admin,initial,"launch","/inbox",["channel","company"]);
    for(const action of ["later","dismiss","open"] as const){
      state=advance(admin,state,action,undefined,[]);
      expect(state.last_step).toBe("inbox");
    }
    state=advance(admin,state,"finish","/inbox",[]);
    state=advance(admin,state,"finish","/pipeline",[]);
    expect(state.status).toBe("started");
    expect(advance(admin,state,"solo","/settings/team",[]).status).toBe("completed");
  });
});
