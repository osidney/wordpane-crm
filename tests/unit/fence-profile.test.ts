import {describe,expect,it} from "vitest";
import {emptyContactProfile} from "@/lib/contact-profile";
import {fillPortalProfile,portalProfile} from "@/lib/fence-profile";

describe("Complemento de cadastros da Área de clientes",()=>{
  const remote = {company:"Agência", company_number:"11.222.333/0001-81",email:"cliente@example.test", billing_email:"financeiro@example.test",
    address_1:"Rua Alfa",address_2:"Sala 3",address_number:"120",postcode:"90000-000",district:"Centro",city:"Porto Alegre",state:"RS",country:"BR",
    company_website:"agencia.example", custom_3:"https://instagram.com/agencia",facebook:"https://facebook.com.evil.example/agencia",api_token:"test-only"};
  it("mapeia documento configurado, endereço e links válidos sem importar campos livres",()=>{
    const profile=portalProfile(remote,"company_number");
    expect(profile).toMatchObject({kind:"company",cpfCnpj:"11222333000181",website:"https://agencia.example/",address:"Rua Alfa",addressNumber:"120",complement:"Sala 3",province:"Centro",email:remote.email});
    expect(profile.socials).toEqual({instagram:"https://instagram.com/agencia"});
    expect(JSON.stringify(profile)).not.toContain("test-only");
    expect(portalProfile({...remote,city:"X".repeat(200),email:"invalido", custom_1:"123.456.789-01"},"custom_1")).toMatchObject({city:"",email:remote.billing_email,cpfCnpj:"12345678901",kind:"person"});
  });
  it("preserva os valores existentes e pode repetir sem duplicar dados",()=>{
    const before={...emptyContactProfile(),address:"Endereço do CRM",socials:{instagram:"https://instagram.com/equipe"}};
    const candidate=portalProfile(remote,"company_number");
    const first=fillPortalProfile(before,candidate);
    expect(first.count).toBeGreaterThan(4);
    expect(first.profile.address).toBe(before.address);
    expect(first.profile.socials).toEqual(before.socials);
    expect(fillPortalProfile(first.profile,candidate)).toEqual({...first,count:0});
  });
  it("impede misturar clientes com documentos diferentes",()=>{
    const local={...emptyContactProfile(),kind:"company" as const,cpfCnpj:"99888777000166"};
    expect(fillPortalProfile(local,portalProfile(remote,"company_number"))).toEqual({profile:local,count:0,conflict:true});
  });
});
