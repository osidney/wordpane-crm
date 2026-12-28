import { randomUUID } from "node:crypto";
import { describe, it, beforeAll, afterAll, expect, vi } from "vitest";
import { getSql } from "@/lib/db";
import { proposalInput } from "@/lib/proposals";
import {
  acceptProposal, getPublicDocument, listProposals, proposalDeals, proposalDetail, publishProposal, saveProposal,
} from "@/server/proposals/service";
import { advanceAcceptedProposal } from "@/server/funnels/accepted-proposal";
import { target } from "@/server/asaas/charges";

const phone = "5551999999999";
vi.mock("@/server/contact-profile", () => ({
  readContactProfile: async () => ({ contact: { name: "Contato de teste", phone }, profile: { cpfCnpj: "12345678909" } }),
}));

const org = randomUUID(), user = randomUUID(), contact = randomUUID(), recipient = randomUUID();
const site = randomUUID(), ads = randomUUID(), open = randomUUID(), approved = randomUUID();
const draft = proposalInput.parse({
  contactId: contact, title: "Projeto", billingType: "PIX", validUntil: "2099-05-01", dueDate: "2099-05-02",
  visibleFields: [], items: [{ name: "Serviço", unitCents: 120000, quantity: 1 }],
});

it("valida o identificador da negociação sem exigir funil para clientes avulsos", () => {
  expect(draft.leadId).toBeUndefined();
  expect(proposalInput.safeParse({...draft,leadId:" "}).success).toBe(false);
  expect(proposalInput.parse({...draft,leadId:"  comercial "}).leadId).toEqual("comercial");
});

const url = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
describe.runIf(process.env.PROPOSAL_DEALS_TEST === "1" && url.hostname === "127.0.0.1" &&
  /^\/qa_proposals_[a-z0-9_]+$/.test(url.pathname))("Propostas por negociação no PostgreSQL isolado", () => {
  beforeAll(async () => {
    vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
    vi.stubEnv("BETTER_AUTH_SECRET", "fixture-not-an-auth-secret");
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "proposal-fixture");
    const pg = getSql();
    await pg`insert into organization(id,name,slug) values(${org},'QA Propostas',${org})`;
    await pg`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.invalid"})`;
    await pg`insert into member(id,user_id,organization_id,role) values(${randomUUID()},${user},${org},'owner')`;
    await pg`insert into settings_module(organization_id,module) values(${org},'proposals')`;
    await pg`insert into pipeline_stage(id,organization_id,name,position,kind)
      values(${open},${org},'Novo',1,'open'),(${approved},${org},'Contrato',2,'open')`;
    await pg`update sales_funnel set ai_mode='automatic',ai_accepted_stage=${approved}
      where organization_id=${org} and id='principal'`;
    await pg`insert into contact(id,organization_id,wa_identity,name,phone)
      values(${contact},${org},${contact},'Cliente',${phone}),(${recipient},${org},${recipient},'WhatsApp',${phone})`;
    await pg`insert into conversation(id,organization_id,contact_id) values(${recipient},${org},${recipient})`;
    await pg`insert into lead(id,organization_id,contact_id,stage_id,is_primary,deal_title,deal_cycle)
      values(${site},${org},${contact},${open},true,'Site','once'),
            (${ads},${org},${contact},${open},false,'Tráfego pago','monthly')`;
  });
  afterAll(async () => {
    const pg = getSql();
    await pg`delete from crm_proposal where organization_id=${org}`;
    await pg`delete from organization where id=${org}`;
    await pg`delete from "user" where id=${user}`;
    await pg.end();
    vi.unstubAllEnvs();
  });
  it("bloqueia escolha ambígua, vínculo alheio e contato incompatível", async () => {
    expect(await proposalDeals(org,contact)).toMatchObject([{id:site}, {id:ads,cycle:"monthly"}]);
    expect(await proposalDeals(randomUUID(),contact)).toEqual([]);
    await expect(saveProposal(org,user,draft)).rejects.toThrow("várias negociações");
    await expect(saveProposal(org,user,{...draft,leadId:randomUUID()})).rejects.toThrow("não está disponível");
    await expect(saveProposal(org,user,{...draft,contactId:recipient,leadId:ads})).rejects.toThrow("não está disponível");
  });
  it("reassocia apenas o rascunho e mantém o vínculo em edição sem leadId", async () => {
    const saved = await saveProposal(org,user,{...draft,leadId:ads});
    const id = saved.proposal.id;
    await saveProposal(org,user,{...draft,leadId:site},id);
    await saveProposal(org,user,{...draft,title:"Site atualizado"},id);
    expect((await proposalDetail(org,id,true)).proposal).toMatchObject({leadId:site,dealTitle:"Site"});
    expect((await proposalDetail(org,id)).proposal).not.toHaveProperty("leadId");
    expect(await listProposals(org,contact,undefined,{leadId:site,showDeals:true})).toMatchObject([{id,leadId:site}]);
  });
  it("preserva o cliente e a negociação ao enviar a outro cadastro de WhatsApp e avançar após o aceite", async () => {
    const { proposal: { id } } = await saveProposal(org,user,{...draft,leadId:ads});
    const destination = {contactId:contact,recipientId:recipient,environment:"sandbox" as const,phone};
    await expect(publishProposal(org,id,{...destination,leadId:site})).rejects.toThrow("negociação da proposta mudou");
    const { url: address } = await publishProposal(org,id,{...destination,leadId:ads});
    const token = new URL(address).pathname.slice(3);
    expect(await getPublicDocument(token)).not.toHaveProperty("leadId");
    await acceptProposal(token);
    await expect(saveProposal(org,user,{...draft,leadId:site},id)).rejects.toThrow("rascunhos");
    await advanceAcceptedProposal(org,id);
    await advanceAcceptedProposal(org,id);
    const pg = getSql();
    expect(await pg`select id,stage_id from lead where organization_id=${org} order by is_primary desc`)
      .toMatchObject([{id:site,stage_id:open},{id:ads,stage_id:approved}]);
    expect(await target(org,ads,id)).toMatchObject({contactId:recipient,conversationId:recipient});
    expect(await target(org,site,id)).toBeNull();
  });
});
