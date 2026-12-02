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
