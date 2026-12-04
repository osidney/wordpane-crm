import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { readContactProfile } from "@/server/contact-profile";
import { completeLinkedProfile, linkedProfiles } from "@/server/clientfence/enrichment";
import { importPortal } from "@/server/clientfence/import";
import { saveProposal } from "@/server/proposals/service";
import { proposalInput } from "@/lib/proposals";

const remote = vi.hoisted(() => ({id:42,first_name:"Loja",email:"loja@example.test",phone:"51999999999",phone_cc:"55",status:"active",
  company_number:"11.222.333/0001-81",address_1:"Rua Alfa",city:"Porto Alegre",website:"loja.example",instagram:"https://instagram.com/loja"}));
vi.mock("@/server/clientfence/api",async original => ({
  ...await original<typeof import("@/server/clientfence/api")>(),
  call:vi.fn(async (_access:unknown,method:string,input:{id?:number})=>{
    if (method==="client/get" && input.id===42) return remote;
    if (method==="client/get_list") return {pages:1,list:[remote]};
    throw Error("Consulta inesperada");
  })
}));
const target=new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
describe.runIf(process.env.CRM_FENCE_PROFILE_TEST==="1" && ["localhost","127.0.0.1"].includes(target.hostname) && /^\/qa_fence_\w+$/.test(target.pathname))("Complemento integrado ao cadastro e proposta",()=>{
  const org=randomUUID(), user=randomUUID(), revision=randomUUID(), base="https://portal.example";
  beforeAll(async()=>{
    const sql=getSql();
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
    await sql`insert into "user"(id,name,email) values(${user},'QA',${user+"@example.test"})`;
    await sql`insert into clientfence_connection(organization_id,base_url,api_key,enabled,document_field,revision) values(${org},${base},${JSON.stringify(encryptSecret("simulado"))}::text::jsonb,true,'company_number',${revision})`;
    await sql`insert into meta_credentials(id,organization_id,waba_id,phone_number_id,token_cipher,token_iv,token_tag) values(${randomUUID()},${org},'teste','teste','teste','teste','teste')`;
  });
  afterAll(async()=>{await getSql()`delete from organization where id=${org}`; await getSql()`delete from "user" where id=${user}`;});
  it("importa, completa, repete e monta a proposta com a ficha criptografada",async()=>{
    const preview=await importPortal(org,"principal","active");
    const imported=await importPortal(org,"principal","active",{token:preview.token!,ids:[42]});
    expect(imported.created).toBe(1);
    const id=imported.bindings![0]!.id;
    expect((await linkedProfiles(org,"")).rows).toEqual([{id,clientId:42}]);
    const before=await readContactProfile(org,id);
    const first=await completeLinkedProfile(org,id,42,revision,true);
    expect(first.count).toBeGreaterThan(4);
    if (!("changes" in first)) throw Error("Alterações não retornadas ao formulário");
    expect(first.changes.previousRevision).toBe(before?.revision);
    const after=await readContactProfile(org,id);
    expect(after?.revision).toBe(first.changes.revision);
    expect(after?.profile).toMatchObject({cpfCnpj:"11222333000181",kind:"company",email:remote.email,city:remote.city,socials:{instagram:remote.instagram}});
    expect((await completeLinkedProfile(org,id,42,revision)).count).toBe(0);
    const [row]=await getSql()`select directory_profile::text payload from contact where id=${id}`;
    expect(row!.payload).not.toContain(remote.email);
    await expect(completeLinkedProfile(org,id,43,revision)).rejects.toMatchObject({status:409});
    await expect(completeLinkedProfile(org,id,42,randomUUID())).rejects.toMatchObject({status:409});
    const saved=await saveProposal(org,user,proposalInput.parse({
      title:"Projeto",contactId:id,billingType:"PIX",dueDate:"2027-12-31",validUntil:"2027-12-31",
      visibleFields:["email","cpfCnpj","website","address"],items:[{name:"Implantação",unitCents:10000,quantity:1}]}));
    expect(saved.proposal.customer).toMatchObject({cpfCnpj:"11222333000181",email:remote.email,website:"https://loja.example/"});
    expect(saved.proposal.customer.address).toContain("Rua Alfa");
  });
});
