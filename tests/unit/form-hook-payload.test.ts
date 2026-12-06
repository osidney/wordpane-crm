import { describe, expect, it } from "vitest";
import { readSubmission } from "@/server/forms/payload";
const post=(data:unknown)=>new Request("https://crm.example.com",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)});
describe("webhook de oportunidades",()=>{
  it("aceita JSON de outro sistema com caminhos aninhados",async()=>{
    const input=await readSubmission(post({person:{display:"Ana",mail:"ANA@example.com"},details:{offer:"Site"}}),
      {name:"person.display",email:"person.mail",service:"details.offer"});
    expect(input).toMatchObject({name:"Ana",email:"ana@example.com",service:"Site"});
  });
  it("resolve os campos detalhados de formulário também pelo título",async()=>{
    const input=await readSubmission(post({fields:{field_abc:{title:"Nome",value:"Ana"},field_xyz:{title:"Telefone",value:"11 99999-9999"}}}),{});
    expect(input).toMatchObject({name:"Ana",phone:"11999999999"});
  });
  it("rejeita dados sem contato",async()=>{
    await expect(readSubmission(post({nome:"Ana"}),{})).rejects.toMatchObject({status:422});
  });
});

describe("mapeamento da ficha de contatos", () => {
  it("sugere os campos do cadastro e cria os extras a partir do exemplo", async () => {
    const { suggestFormMapping, formMappingSchema } = await import("@/lib/form-mapping");
    const payload = {
      cliente: { nome: "Ana", email: "ANA@example.com", site: "example.com" },
      fields: { field_123: { title: "Prazo desejado", value: "30 dias" } },
      servicos_extras: ["Hospedagem", "Suporte"],
      empresa_ativa: false,
      meta: { ip: "198.51.100.1" },
      api_token: "não importar",
    };
    const mapping = formMappingSchema.parse(suggestFormMapping(payload, {}));
    const submission = await readSubmission(post(payload), mapping);
    expect(submission.profile).toMatchObject({ email: "ana@example.com", website: "https://example.com/" });
    expect(submission.extras).toEqual({
      "Prazo desejado": "30 dias",
      "Servicos extras": "Hospedagem, Suporte",
      "Empresa ativa": "Não",
    });
  });

  it("preserva campos escolhidos e recusa nomes reservados ou repetidos", async () => {
    const { suggestFormMapping, formMappingSchema } = await import("@/lib/form-mapping");
    expect(suggestFormMapping({ email: "novo@example.com" }, { email: "anterior" }).email).toBe("anterior");
    expect(formMappingSchema.safeParse({ custom: [{ label: "E-mail", path: "abc" }] }).success).toBe(false);
    expect(formMappingSchema.safeParse({ custom: [{ label: "Prazo", path: "a" }, { label: "Prazó", path: "b" }] }).success).toBe(false);
  });

  it("importa múltiplas opções de um formulário comum e ignora campos vazios", async () => {
    const body = new URLSearchParams([["nome", "Ana"], ["email", "ana@example.com"], ["servicos", "Site"], ["servicos", "CRM"]]);
    const req = new Request("https://crm.example.com", { method: "POST", body });
    const output = await readSubmission(req, { custom: [
      { label: "Opções escolhidas", path: "servicos" }, { label: "Prazo", path: "prazo" },
    ] });
    expect(output.extras).toEqual({ "Opções escolhidas": "Site, CRM" });
  });
});
