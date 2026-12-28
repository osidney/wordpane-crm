import {
  collectionLink,
  readProfile,
  saveProfile,
  submitProfile,
} from "@/server/asaas/profile";
import { POST as billingBot } from "@/app/api/bot/billing/route";
import { setApproval } from "@/server/asaas/charges";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { encryptSecret } from "@/lib/crypto";
import { eq } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { saveCredentials } from "@/server/whatsapp/credentials";
import { charges } from "@/server/asaas/schema";
import { createCharge, prepareTaskCharge, removeCharge, resumeCharge, view } from "@/server/asaas/charges";
import { saveConnection } from "@/server/asaas/access";
import { paymentSchema } from "@/server/asaas/client";
import { asaasWebhook } from "@/server/asaas/webhook";
import type { ChargeInput, Environment } from "@/server/asaas/types";

// Opt in with an isolated, migrated PostgreSQL database named qa_asaas_* on localhost.
// All provider connections (including the real WhatsApp code path) are intercepted.
const dbUrl = new URL(
  process.env.DATABASE_URL || "postgresql://localhost/unused"
);
const enabled =
  process.env.ASAAS_POSTGRES_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(dbUrl.hostname) &&
  /^\/qa_asaas_[a-z0-9_]+$/.test(dbUrl.pathname);
describe.runIf(enabled)("Asaas + PostgreSQL + transporte do WhatsApp", () => {
  const org = crypto.randomUUID(),
    leadId = crypto.randomUUID(),
    conversationId = crypto.randomUUID(),
    contactId = crypto.randomUUID();
  const hookToken = "asaas-test-webhook-authentication-only-42";
  const key = "test-asaas-api";
  type Payment = z.infer<typeof paymentSchema>;
  const remote = new Map<string, Payment>();
  const payers = new Map<string, { id: string; cpfCnpj: string }>();
  const sent: string[] = [];
  const menus: {
    number: string;
    type: string;
    text: string;
    choices: string[];
  }[] = [];
  const uazPaths: string[] = [];
  let failAfterPayment = false,
    failAfterSend = false;
  const input: ChargeInput = {
    action: "create",
    environment: "production",
    amountCents: 12345,
    description: "Suporte servidor",
    dueDate: "2099-12-30",
    billingType: "PIX",
    customerName: "Cliente de teste",
    cpfCnpj: "12345678909",
  };
  const setup = (environment: Environment) =>
    saveConnection(org, { environment, apiKey: key, webhookToken: hookToken });
  beforeAll(async () => {
    vi.stubEnv("ASAAS", "on");
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const u = new URL(url),
        path = u.pathname.replace(/^\/v3/, "");
      const body = init.body ? JSON.parse(String(init.body)) : {};
      if (u.hostname === "qa.uazapi.com") {
        uazPaths.push(u.pathname);
        expect(u.pathname).toBe("/send/menu");
        expect(init.method).toBe("POST");
        expect((init.headers as Record<string, string>).token).toBe(
          "uaz-fake-token"
        );
        menus.push(body);
        sent.push(body.text);
        if (failAfterSend) {
          failAfterSend = false;
          throw new Error(
            "Simulated timeout after accepting the interactive message"
          );
        }
        return Response.json({
          messageid: "qa_uaz_" + sent.length,
          status: "sent",
        });
      }
      if (u.pathname.endsWith("/messages") && !u.host.endsWith("asaas.com")) {
        expect((init.headers as Record<string, string>).Authorization).toBe(
          "Bearer mock-wa"
        );
        sent.push(body.text.body);
        if (failAfterSend) {
          failAfterSend = false;
          throw new Error("Simulated timeout");
        }
        return Response.json({ messages: [{ id: "wa_" + sent.length }] });
      }
      if (!["api.asaas.com", "api-sandbox.asaas.com"].includes(u.host))
        throw new Error("Unexpected fake transport URL");
      expect((init.headers as Record<string, string>).access_token).toBe(key);
      if (path === "/customers" && init.method === "POST") {
        expect(body.notificationDisabled).toBe(true);
        const c = { id: "cus_" + (payers.size + 1), cpfCnpj: body.cpfCnpj };
        payers.set(c.cpfCnpj, c);
        return Response.json(c);
      }
      if (path === "/customers")
        return Response.json({
          data: [...payers.values()].filter(
            (c) => c.cpfCnpj === u.searchParams.get("cpfCnpj")
          ),
        });
      if (path === "/payments" && init.method === "POST") {
        const id = "pay_" + (remote.size + 1);
        const p = {
          ...body,
          id,
          status: "PENDING",
          invoiceUrl: "https://www.asaas.com/i/" + id,
        };
        remote.set(id, p);
        if (failAfterPayment) {
          failAfterPayment = false;
          throw new Error("Simulated connection loss");
        }
        return Response.json(p);
      }
      if (path === "/payments")
        return Response.json({
          data: [...remote.values()].filter(
            (p) =>
              p.externalReference === u.searchParams.get("externalReference")
          ),
        });
      if (path.startsWith("/payments/") && init.method === "DELETE") {
        const p=remote.get(path.slice(10))!;
        expect(p.status).toBe("PENDING");
        p.deleted=true;
        return Response.json({id:p.id,deleted:true});
      }
      if (path.startsWith("/payments/"))
        return Response.json(remote.get(path.slice(10)));
      throw new Error("Unimplemented fake transport path");
    });
    const db = getDb();
    await db
      .insert(schema.organization)
      .values({ id: org, name: "Teste Asaas", slug: org });
    const stage = crypto.randomUUID();
    await db
      .insert(schema.pipelineStage)
      .values({ id: stage, organizationId: org, name: "Oferta", position: 0 });
    await db.insert(schema.contact).values({
      id: contactId,
      organizationId: org,
      name: input.customerName,
      phone: "5551999990000",
      waIdentity: "5551999990000",
    });
    await db
      .insert(schema.lead)
      .values({ id: leadId, organizationId: org, contactId, stageId: stage });
    await db.insert(schema.conversation).values({
      id: conversationId,
      organizationId: org,
      contactId,
      lastInboundAt: new Date(),
    });
    await saveCredentials({
      organizationId: org,
      wabaId: org,
      phoneNumberId: org,
      token: "mock-wa",
    });
    await setup("production");
  });
  afterAll(async () => {
    await getDb()
      .delete(schema.organization)
      .where(eq(schema.organization.id, org));
    await getSql().end();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("emite uma única vez, registra a mensagem da oferta, isola os ambientes e reconcilia falhas", async () => {
    const double = await Promise.allSettled([
      createCharge(org, leadId, input),
      createCharge(org, leadId, input),
    ]);
    expect(double.some((r) => r.status === "fulfilled")).toBe(true);
    let state = await createCharge(org, leadId, input);
    const c = state.charges[0]!;
    expect(c.delivery).toBe("sent");
    expect(state.lead.amountCents).toBe(12345);
    expect(state.lead.currency).toBe("BRL");
    expect(remote.size).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("https://www.asaas.com/i/pay_1");
    const [msg] = await getDb()
      .select()
      .from(schema.message)
      .where(eq(schema.message.conversationId, conversationId));
    expect(msg?.text).toBe(sent[0]);
    const event = {
      id: "evt_1",
      event: "PAYMENT_RECEIVED",
      payment: { id: "pay_1", externalReference: c.id },
    };
    const notify = (token: string) =>
      asaasWebhook(
        new Request("https://test.invalid/webhook", {
          method: "POST",
          headers: { "asaas-access-token": token },
          body: JSON.stringify(event),
        }),
        org,
        "production"
      );
    expect((await notify("invalid")).status).toBe(401);
    remote.get("pay_1")!.status = "RECEIVED";
    expect((await notify(hookToken)).status).toBe(200);
    event.event = "PAYMENT_CREATED";
    expect((await notify(hookToken)).status).toBe(200);
    expect((await view(org, leadId)).charges[0]?.paymentStatus).toBe(
      "RECEIVED"
    );
    const second = { ...input, description: "Outra oferta" };
    failAfterPayment = true;
    await expect(createCharge(org, leadId, second)).rejects.toThrow();
    expect(remote.size).toBe(2);
    expect(sent).toHaveLength(1);
    const pending = (await view(org, leadId)).charges.find(
      (p) => p.description === second.description
    )!;
    await setup("sandbox");
    await expect(resumeCharge(org, leadId, pending.id)).rejects.toThrow(
      /ambiente/
    );
    await createCharge(org, leadId, {
      ...input,
      environment: "sandbox",
      description: "Teste sandbox",
    });
    expect(sent).toHaveLength(1);
    await setup("production");
    await resumeCharge(org, leadId, pending.id);
    expect(remote.size).toBe(3);
    expect(sent).toHaveLength(2);
    failAfterSend = true;
    const third = { ...input, description: "Link com entrega incerta" };
    await expect(createCharge(org, leadId, third)).rejects.toThrow(/envio/);
    await expect(createCharge(org, leadId, third)).rejects.toThrow(
      /confirmado/
    );
    expect(remote.size).toBe(4);
    expect(sent).toHaveLength(3);
    state = await view(org, leadId);
    expect(
      state.charges.find((p) => p.description === third.description)?.delivery
    ).toBe("uncertain");
    const [stored] = await getDb()
      .select()
      .from(charges)
      .where(eq(charges.id, c.id));
    expect(stored?.payer).toBeNull();
    await expect(removeCharge(org,leadId,c.id,false)).rejects.toThrow(/aberto/);
    await expect(removeCharge(org,leadId,pending.id,true)).rejects.toThrow(/mudou/);
    const removed=await removeCharge(org,leadId,pending.id,false);
    expect(removed.charges.find(x=>x.id===pending.id)).toMatchObject({paymentStatus:"DELETED",invoiceUrl:null});
    await expect(resumeCharge(org,leadId,pending.id)).rejects.toThrow(/removida/);
    const draftId=crypto.randomUUID();
    await getDb().insert(charges).values({...stored!,id:draftId,fingerprint:draftId,providerId:null,createState:"draft",delivery:"pending",paymentStatus:null,invoiceUrl:null});
    expect((await removeCharge(org,leadId,draftId,true)).charges.some(x=>x.id===draftId)).toBe(false);
    expect(JSON.stringify(state)).not.toContain(input.cpfCnpj);
  }, 30000);
  it("primeiro envio via Uazapi abre apenas a conversa confirmada e entrega somente a fatura", async () => {
    const db = getDb(),
      id = crypto.randomUUID(),
      contact = crypto.randomUUID(),
      protectedId = crypto.randomUUID(),
      protectedLead = crypto.randomUUID();
    const [base] = await db
      .select()
      .from(schema.lead)
      .where(eq(schema.lead.id, leadId));
    await db.insert(schema.contact).values([
      {
        id: contact,
        organizationId: org,
        waIdentity: "5551999990001",
        phone: "5551999990001",
        name: "Cliente sem conversa",
      },
      {
        id: protectedId,
        organizationId: org,
        waIdentity: "5551999990002",
        phone: "5551999990002",
        name: "Laboratório",
      },
    ]);
    await db.insert(schema.lead).values([
      { id, organizationId: org, contactId: contact, stageId: base!.stageId },
      {
        id: protectedLead,
        organizationId: org,
        contactId: protectedId,
        stageId: base!.stageId,
      },
    ]);
    await db.insert(schema.conversation).values({
      id: crypto.randomUUID(),
      organizationId: org,
      contactId: protectedId,
      isTest: true,
    });
    const n = sent.length,
      count = remote.size;
    const data = { ...input, description: "Primeira mensagem" };
    expect((await view(org, id)).lead.channelState).toBe("needs_template");
    await expect(createCharge(org, id, data)).rejects.toThrow(/modelo/);
    await db
      .delete(schema.metaCredentials)
      .where(eq(schema.metaCredentials.organizationId, org));
    vi.stubEnv("UAZAPI_ENABLED", "true");
    const encrypted = encryptSecret("uaz-fake-token");
    await db.insert(schema.uazapiCredentials).values({
      organizationId: org,
      baseUrl: "https://qa.uazapi.com",
      instanceId: "qa",
      instanceName: "Teste",
      connected: false,
      tokenCipher: encrypted.cipher,
      tokenIv: encrypted.iv,
      tokenTag: encrypted.tag,
    });
    expect((await view(org, id)).lead.channelState).toBe("needs_connection");
    await expect(createCharge(org, id, data)).rejects.toThrow();
    expect(remote.size).toBe(count);
    await db
      .update(schema.uazapiCredentials)
      .set({ connected: true })
      .where(eq(schema.uazapiCredentials.organizationId, org));
    await expect(createCharge(org, protectedLead, data)).rejects.toThrow(
      /contato/
    );
    const preview = await view(org, id);
    expect(preview.lead.channelState).toBe("uazapi");
    expect(preview.lead.conversationId).toBeNull();
    expect(sent.length).toBe(n);
    const result = await createCharge(org, id, data);
    expect(result.charges[0]?.delivery).toBe("sent");
    expect(result.lead.conversationId).toBeTruthy();
    const charge = result.charges[0]!;
    expect(menus).toEqual([
      {
        number: "5551999990001",
        type: "button",
        text: "Cobrança: Primeira mensagem\nValor: R$\u00a0123,45\nPagamento: Pix\nVencimento: 30/12/2099",
        choices: [`Pagar agora|url:${charge.invoiceUrl}`],
      },
    ]);
    const [message] = await db
      .select()
      .from(schema.message)
      .where(eq(schema.message.conversationId, result.lead.conversationId!));
    expect(message?.text).toContain(charge.invoiceUrl);
    expect(message?.waMessageId).toMatch(/^uaz:/);
    expect(message?.origin).toBe("operator");
    expect(remote.size).toBe(count + 1);
    await createCharge(org, id, data);
    expect(sent.length).toBe(n + 1);

    // Recupera o vínculo se o processo cair depois de gravar a mensagem no histórico.
    await db
      .update(charges)
      .set({ delivery: "sending", messageId: null })
      .where(eq(charges.id, charge.id));
    const recovered = await resumeCharge(org, id, charge.id);
    expect(recovered.charges[0]!.delivery).toBe("sent");
    expect(menus).toHaveLength(1);

    failAfterSend = true;
    const uncertain = {
      ...data,
      description: "Entrega do botão sem confirmação",
    };
    await expect(createCharge(org, id, uncertain)).rejects.toThrow(
      /não foi confirmado/
    );
    await expect(createCharge(org, id, uncertain)).rejects.toThrow(
      /anterior ainda não foi confirmado/
    );
    expect(uazPaths).toEqual(["/send/menu", "/send/menu"]);
    expect(remote.size).toBe(count + 2);

    await setup("sandbox");
    await createCharge(org, id, { ...data, environment: "sandbox" });
    expect(uazPaths).toHaveLength(2);
    expect(
      (
        await db
          .select()
          .from(schema.conversation)
          .where(eq(schema.conversation.contactId, contact))
      ).length
    ).toBe(1);
  }, 30000);
  it("coleta uma única vez e cobra com o agente apenas nas condições aprovadas", async () => {
    await setup("sandbox");
    await getDb()
      .insert(schema.agentProfile)
      .values({ id: crypto.randomUUID(), organizationId: org, enabled: true });
    vi.stubEnv("BOT_API_KEY", "test-only-agent-billing-123");
    const details = {
      name: "Empresa teste",
      cpfCnpj: "11222333000181",
      email: "financeiro@example.test",
      phone: "51999990000",
      address: "Rua A",
      addressNumber: "20",
      postalCode: "90000000",
      complement: "",
      province: "Centro",
      city: "Porto Alegre",
      state: "RS",
    };
    const token = (url: string) => new URL(url).hash.slice(1);
    const first = token(await collectionLink(org, contactId));
    const current = token(await collectionLink(org, contactId));
    expect(await submitProfile(first, details)).toBe(false);
    expect(
      (
        await Promise.all([
          submitProfile(current, details),
          submitProfile(current, details),
        ])
      ).sort()
    ).toEqual([false, true]);
    expect(await readProfile(org, contactId)).toEqual(details);
    expect(await readProfile("outro-negocio", contactId)).toBeNull();
    const db = getDb();
    await db
      .update(schema.conversation)
      .set({ aiEnabled: true, handoffAt: null })
      .where(eq(schema.conversation.id, conversationId));
    const terms = {
      amountCents: 12345,
      environment: "sandbox" as const,
      description: "Cobrança autorizada",
      dueDate: "2099-12-29",
      billingType: "PIX" as const,
    };
    const bot = async (body: Record<string, unknown>) =>
      billingBot(
        new Request("http://localhost/api/bot/billing", {
          method: "POST",
          headers: {
            "x-api-key": "test-only-agent-billing-123",
            "content-type": "application/json",
          },
          body: JSON.stringify({ conversationId, ...body }),
        })
      );
    expect((await bot({ action: "charge", confirmed: true })).status).toBe(409);
    await setApproval(org, leadId, terms);
    const status = await (await bot({ action: "status" })).json();
    expect(status.ready).toBe(true);
    expect(JSON.stringify(status)).not.toContain(details.cpfCnpj);
    expect(
      (await bot({ action: "charge", offerToken: status.offerToken })).status
    ).toBe(409);
    expect(
      (await bot({ action: "charge", confirmed: true, offerToken: "antigo" }))
        .status
    ).toBe(409);
    const count = remote.size;
    for (let i = 0; i < 2; i++) {
      const r = await bot({
        action: "charge",
        confirmed: true,
        offerToken: status.offerToken,
      });
      expect(await r.json()).toMatchObject({
        issued: true,
        environment: "sandbox",
      });
    }
    expect(remote.size).toBe(count + 1);
    await setApproval(org, leadId, null);
    expect(
      (
        await bot({
          action: "charge",
          confirmed: true,
          offerToken: status.offerToken,
        })
      ).status
    ).toBe(409);
  });
  it("prepara o link da tarefa sem disparar mensagem, mesmo ao repetir a emissão", async () => {
    await setup("production");
    const profile = {
      name:"Pessoa de teste", cpfCnpj:"12345678909", email:"teste@example.test", phone:"51999990000",
      address:"Rua B",addressNumber:"12",postalCode:"90000000",complement:"",province:"Centro",city:"Porto Alegre",state:"RS"
    };
    await saveProfile(org,contactId,profile);
    const userId=crypto.randomUUID(), db=getDb();
    await db.insert(schema.user).values({id:userId,name:"Pessoa",email:userId+"@example.test"});
    try {
      const terms={...input,description:"Preparação em tarefa",profileVersion:(await view(org,leadId)).profile!.version};
      const before=sent.length, count=remote.size;
      await expect(prepareTaskCharge(org,leadId,{...terms,profileVersion:"stale"},userId)).rejects.toThrow(/cadastro/);
      const result=await prepareTaskCharge(org,leadId,terms,userId);
      expect(await prepareTaskCharge(org,leadId,terms,userId)).toEqual(result);
      expect(remote.size).toBe(count+1);
      expect(sent.length).toBe(before);
      expect((await db.select().from(charges).where(eq(charges.id,result.id)))[0]).toMatchObject({
        delivery:"held",createState:"ready",creatorUserId:userId,invoiceUrl:expect.stringMatching(/^https:/)
      });
    } finally {
      await db.delete(schema.user).where(eq(schema.user.id,userId));
    }
  });
  it("separa propostas de mesmo valor, reconcilia o aceite e reenvia só uma vez por pedido", async () => {
    const {sendProposedDocument,fulfillAcceptedProposal} = await import("@/server/proposals/fulfillment");
    const {acceptProposal,proposalDetail} = await import("@/server/proposals/service");
    const {agendaEntries} = await import("@/server/agenda/events");
    const sql = getSql();
    await setup("production");
    await sql`insert into settings_module(organization_id,module) values(${org},'proposals')`;
    const payer = encryptSecret(JSON.stringify({name:input.customerName,cpfCnpj:input.cpfCnpj,phone:"5551999990000"}));
    const content = {visibleFields:[],issuer:"CRM QA",items:[],description:"",terms:"",deliveryTerms:""};
    const make = async (deal?:string) => {
      const id = crypto.randomUUID(), sendId=crypto.randomUUID();
      await sql`insert into crm_proposal(id,organization_id,contact_id,lead_id,title,total_cents,billing_type,due_date,valid_until,payer_snapshot,content)
        values(${id},${org},${contactId},${deal ?? null},'Mesma proposta',${input.amountCents},'PIX',${input.dueDate},${input.dueDate},${JSON.stringify(payer)}::jsonb,${JSON.stringify(content)}::jsonb)`;
      await expect(fulfillAcceptedProposal(org,id)).rejects.toThrow(/aceite/);
      const n = menus.length;
      await sendProposedDocument(org,id,sendId);
      await sendProposedDocument(org,id,sendId);
      expect(menus).toHaveLength(n+1);
      await sql`update crm_proposal_dispatch set state='uncertain',message_id=null where organization_id=${org} and proposal_id=${id} and request_id=${sendId}`;
      await sendProposedDocument(org,id,crypto.randomUUID());
      expect(menus).toHaveLength(n+1);
      const {links} = await proposalDetail(org,id);
      expect(menus[n]?.choices).toEqual(["Abrir proposta|url:"+links!.url,"Abrir PDF|url:"+links!.pdfUrl]);
      await acceptProposal(new URL(links!.url).pathname.split("/").pop()!);
      return id;
    };
    const id=await make(), start=remote.size, before=menus.length;
    failAfterPayment=true;
    await expect(fulfillAcceptedProposal(org,id)).rejects.toThrow(/inconclusiva/);
    expect(remote.size).toBe(start+1);
    await fulfillAcceptedProposal(org,id,{manual:true});
    await fulfillAcceptedProposal(org,id);
    expect(menus).toHaveLength(before+1);
    const requestId=crypto.randomUUID();
    await fulfillAcceptedProposal(org,id,{resendPayment:true,requestId});
    await fulfillAcceptedProposal(org,id,{resendPayment:true,requestId});
    expect(menus).toHaveLength(before+2);
    await sql`update crm_proposal_dispatch set state='uncertain' where organization_id=${org} and proposal_id=${id} and kind='invoice' and request_id=${requestId}`;
    await fulfillAcceptedProposal(org,id,{resendPayment:true,requestId:crypto.randomUUID()});
    expect(menus).toHaveLength(before+2);
    const otherDeal = crypto.randomUUID();
    await sql`insert into lead(id,organization_id,contact_id,stage_id,is_primary,deal_title)
      select ${otherDeal},organization_id,contact_id,stage_id,false,'Outro serviço' from lead
      where organization_id=${org} and id=${leadId}`;
    const another=await make(otherDeal);
    await fulfillAcceptedProposal(org,another);
    expect(remote.size).toBe(start+2);
    expect(await sql`select id,lead_id from asaas_charge where organization_id=${org}
      and id in (${id},${another})`).toEqual(expect.arrayContaining([
      { id, lead_id: leadId }, { id: another, lead_id: otherDeal },
    ]));
    failAfterSend=true;
    await expect(sendProposedDocument(org,id,crypto.randomUUID())).rejects.toThrow();
    const outbound=sent.length;
    await expect(sendProposedDocument(org,id,crypto.randomUUID())).rejects.toThrow(/anterior/);
    expect(sent.length).toBe(outbound);
    const dates=await agendaEntries(org,input.dueDate,input.dueDate,"America/Sao_Paulo","charge");
    expect(dates.map(d=>d.id)).toEqual(expect.arrayContaining([id,another]));
  },30000);

});
