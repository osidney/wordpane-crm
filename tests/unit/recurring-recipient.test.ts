import { dispatchScheduledChat } from "@/server/agenda/scheduled-chat";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, getSql, schema } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/crypto";
import {
  payerPhone,
  findPayerContacts,
} from "@/server/asaas/recurring-recipient";
import {
  manualInvoice,
  resolveRecurringReminderRecipient,
} from "@/server/asaas/subscriptions";
import { saveConnection } from "@/server/asaas/access";
import { saveCredentials } from "@/server/whatsapp/credentials";

it("normaliza telefones nacionais e preserva o DDI explícito", () => {
  expect(payerPhone("(51) 99999-0001")).toBe("5551999990001");
  expect(payerPhone("+1 202 555 0100")).toBe("12025550100");
  expect(payerPhone("telefone 51")).toBeNull();
});

const testDb = new URL(
  process.env.DATABASE_URL || "postgres://localhost/unused",
);
const isolated =
  process.env.ASAAS_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(testDb.hostname) &&
  /^\/qa_asaas_[a-z0-9_]+$/.test(testDb.pathname);
describe.runIf(isolated)(
  "reenvio de faturas com Asaas e conexões simuladas",
  () => {
    const org = randomUUID(),
      other = randomUUID(),
      contactId = randomUUID(),
      foreign = randomUUID();
    const access = {
      key: "local-test-asaas",
      environment: "production" as const,
    };
    const phone = "5551999990001",
      linkedPhone = "5551999990002",
      sender = "uaz:vendas";
    const actor = randomUUID();
    const owner = { organizationId: org, userId: actor, role: "owner" };
    const load = (
      payment: string,
      delivery?: Parameters<typeof manualInvoice>[4],
      preview?: string,
      source?: "asaas",
      session: SessionContext = owner,
    ) =>
      manualInvoice(
        session,
        "production",
        "sub_QA",
        payment,
        delivery,
        preview,
        source,
      );
    const sent: string[] = [];
    beforeAll(async () => {
      vi.stubEnv("ASAAS", "on");
      vi.stubEnv("UAZAPI_ENABLED", "true");
      vi.stubGlobal("fetch", async (raw: string, init: RequestInit = {}) => {
        const url = new URL(raw);
        if (url.hostname === "qa.uazapi.com" && url.pathname === "/send/menu") {
          const msg = JSON.parse(String(init.body));
          expect(msg.choices).toEqual(["Pagar agora|url:https://www.asaas.com/i/test"]);
          sent.push(msg.number);
          return Response.json({ messageid: randomUUID(), status: "sent" });
        }
        if (url.hostname !== "api.asaas.com")
          throw Error("Destino de teste inesperado");
        if (url.pathname === "/v3/payments") return Response.json({ data: [] });
        if (url.pathname === "/v3/customers/cus_QA")
          return Response.json({
            id: "cus_QA",
            name: "Oficina QA",
            mobilePhone: "",
            phone: "(51) 99999-0001",
          });
        if (url.pathname.startsWith("/v3/payments/"))
          return Response.json({
            id: url.pathname.split("/").pop(),
            subscription: "sub_QA",
            customer: "cus_QA",
            value: 123,
            dueDate: "2099-12-31",
            status: "PENDING",
            invoiceUrl: "https://www.asaas.com/i/test",
          });
        throw Error("Rota de teste inesperada");
      });
      const sql = getSql(),
        db = getDb();
      await sql`insert into organization(id,name) values(${org},'Teste'),(${other},'Outro teste')`;
      await sql`insert into "user"(id,name,email) values(${actor},'Operador',${actor + "@example.invalid"})`;
      await sql`insert into member(id,organization_id,user_id,role) values(${actor},${org},${actor},'owner')`;
      await sql`insert into contact(id,organization_id,channel,wa_identity,name,phone) values(${contactId},${org},'instagram','ig:123','Cadastro existente',${linkedPhone}),(${foreign},${other},'whatsapp',${linkedPhone},'Outro cadastro',${linkedPhone})`;
      await saveConnection(org, {
        environment: "production",
        apiKey: access.key,
        webhookToken: "local-only-test-webhook-with-long-secret",
      });
      await saveCredentials({
        organizationId: org,
        wabaId: "wa",
        phoneNumberId: "qa-meta",
        token: "qa-meta",
      });
      const tok = encryptSecret("qa-uaz");
      await db.insert(schema.uazapiCredentials).values({
        organizationId: org,
        accountKey: "vendas",
        instanceId: "qa-vendas",
        instanceName: "Vendas",
        baseUrl: "https://qa.uazapi.com",
        tokenIv: tok.iv,
        tokenCipher: tok.cipher,
        tokenTag: tok.tag,
        connected: true,
      });
    });
    afterAll(async () => {
      await getSql()`delete from organization where id in (${org},${other})`;
      await getSql()`delete from "user" where id=${actor}`;
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    });
    it("cria a conversa na conexão escolhida uma vez, vincula por pagador e permite escolher o Asaas em um único envio", async () => {
      const preview = await load("pay_1");
      expect(preview).toMatchObject({
        payer: { id: "cus_QA", phone },
        linkedContact: null,
        contacts: [],
        senders: [{ id: sender }],
      });
      const first = { phone, sender, attempt: randomUUID() };
      await Promise.all([load("pay_1", first), load("pay_1", first)]);
      const sql = getSql();
      const jobs =
        await sql`select j.expected_phone,j.expected_uaz_instance,p.wa_identity from scheduled_chat j join conversation c on c.id=j.conversation_id join contact p on p.id=c.contact_id where j.organization_id=${org}`;
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        expected_phone: phone,
        expected_uaz_instance: "qa-vendas",
        wa_identity: "uazacct:vendas:" + phone,
      });
      await expect(
        load("pay_1", { ...first, attempt: randomUUID() }),
      ).rejects.toThrow(/andamento/);
      await expect(
        load("pay_2", {
          phone: linkedPhone,
          sender,
          attempt: randomUUID(),
          contactId: foreign,
        }),
      ).rejects.toThrow(/contato ativo/);
      await expect(
        load("pay_2", { phone: linkedPhone, sender, attempt: randomUUID() }),
      ).rejects.toThrow(/telefone do pagador mudou/);
      expect(await findPayerContacts(owner, "Cadastro")).toMatchObject([
        { id: contactId },
      ]);
      await load("pay_2", {
        phone: linkedPhone,
        sender,
        contactId,
        attempt: randomUUID(),
      });
      expect(await load("pay_3")).toMatchObject({
        linkedContact: { id: contactId, phone: linkedPhone },
      });
      const reminder = await resolveRecurringReminderRecipient(
        org,
        access,
        "cus_QA",
        sender,
      );
      expect(reminder).toMatchObject({
        phone: linkedPhone,
        expectedUazInstance: "qa-vendas",
      });
      expect(await load("pay_3", undefined, undefined, "asaas")).toMatchObject({
        contacts: [{ phone }],
      });
      await load("pay_3", {
        phone,
        sender,
        source: "asaas",
        attempt: randomUUID(),
      });
      expect(
        (await resolveRecurringReminderRecipient(org, access, "cus_QA", sender))
          .phone,
      ).toBe(linkedPhone);
      await expect(
        load("pay_4", {
          phone: linkedPhone,
          sender: "meta",
          attempt: randomUUID(),
        }),
      ).rejects.toThrow(/24 horas/);
      // Mudança no cadastro depois da confirmação não autoriza entrega ao novo telefone.
      await sql`update contact set phone='5551999990009' where id=${reminder.contactId} and organization_id=${org}`;
      await dispatchScheduledChat();
      expect(sent).toEqual([phone, phone]);
      const states =
        await sql`select status,count(*)::int n from scheduled_chat where organization_id=${org} group by status order by status`;
      expect(states).toEqual([
        { status: "failed", n: 1 },
        { status: "sent", n: 2 },
      ]);
    });

    it("mantém o envio financeiro pelo Asaas e bloqueia vínculos e canais fora do escopo", async () => {
      const sql = getSql();
      const operator = {
        ...owner, role: "agent", access: {
          memberId: actor, confidential: true,
          policy: { scope: "all" as const, triage: true, modules: {
            finance: "operate" as const, contacts: "operate" as const, inbox: "operate" as const,
          }, actions: [] },
        },
      };
      const financeOnly = { ...operator, access: { ...operator.access,
        policy: { ...operator.access.policy, modules: { finance: "operate" as const } } } };
      await sql`update member set role='agent',crm_policy=${JSON.stringify(financeOnly.access.policy)}::text::jsonb
        where id=${actor} and organization_id=${org}`;
      const secret = randomUUID(), privatePhone = "5551999990123";
      await sql`insert into contact(id,organization_id,wa_identity,name,phone)
        values(${secret},${org},${"uazacct:vendas:" + privatePhone},'Sigiloso',${privatePhone})`;
      await sql`insert into conversation(id,organization_id,contact_id) values(${secret},${org},${secret})`;
      const delivery = { phone: privatePhone, contactId: secret, sender, attempt: randomUUID() };
      expect(await load("pay_preview", undefined, secret, undefined, operator))
        .toMatchObject({ canLinkContacts: true, senders: [{ id: sender }] });
      await sql`update asaas_payer_link set linked=true,contact_id=${secret}
        where organization_id=${org} and customer_id='cus_QA'`;
      await sql`update conversation set crm_confidential=true where id=${secret}`;
      expect(await findPayerContacts(operator, "Sigiloso")).toEqual([]);
      await expect(load("pay_preview", delivery, undefined, undefined, operator)).rejects.toMatchObject({ status: 403 });
      await expect(load("pay_preview", { ...delivery, contactId, phone: linkedPhone }, undefined, undefined, operator))
        .rejects.toMatchObject({ status: 403 });
      const preview = await load("pay_preview", undefined, undefined, undefined, operator);
      expect(preview).toMatchObject({ linkedContact: null, canLinkContacts: false });
      expect(JSON.stringify(preview)).not.toContain(secret);
      await expect(findPayerContacts(financeOnly, "Cadastro")).rejects.toMatchObject({ status: 403 });
      await expect(load("pay_5", undefined, contactId, undefined, financeOnly)).rejects.toMatchObject({ status: 403 });
      const financial = await load("pay_5", undefined, undefined, "asaas", financeOnly);
      expect(financial).toMatchObject({ canLinkContacts: false, linkedContact: null, contacts: [], senders: [{ id: sender }] });
      const external = { phone, source: "asaas" as const, sender, attempt: randomUUID() };
      expect(await load("pay_5", external, undefined, undefined, financeOnly)).toEqual({ queued: true });
      await sql`update conversation set crm_confidential=true where organization_id=${org}
        and contact_id in (select id from contact where organization_id=${org} and phone=${phone})`;
      expect(await load("pay_6", undefined, undefined, "asaas", operator)).toMatchObject({ contacts: [], senders: [] });
      await expect(load("pay_6", external, undefined, undefined, operator)).rejects.toMatchObject({ status: 403 });
      const sentBefore = sent.length;
      await dispatchScheduledChat();
      expect(sent).toHaveLength(sentBefore);
      const [blocked] = await sql`select status,detail from scheduled_chat where organization_id=${org} and id like ${"%" + external.attempt}`;
      expect(blocked).toMatchObject({ status: "failed", detail: expect.stringContaining("conversa") });
      await sql`update conversation set crm_confidential=false where organization_id=${org}`;
      await load("pay_allowed", { ...external, attempt: randomUUID() }, undefined, undefined, financeOnly);
      await dispatchScheduledChat();
      expect(sent).toHaveLength(sentBefore + 1);
      const channelAttempt = randomUUID();
      await load("pay_channel", { ...external, attempt: channelAttempt }, undefined, undefined, financeOnly);
      await sql`insert into crm_connection_access(organization_id,connection_key) values(${org},'whatsapp:vendas')`;
      expect(await load("pay_6", undefined, undefined, "asaas", operator)).toMatchObject({ contacts: [], senders: [] });
      await expect(load("pay_6", external, undefined, undefined, operator)).rejects.toThrow(/conexão/);
      await dispatchScheduledChat();
      const rows = await sql`select status,detail from scheduled_chat where organization_id=${org} and id like ${"%" + channelAttempt}`;
      expect(rows).toEqual([{ status: "failed", detail: expect.stringContaining("conexão") }]);
      expect(sent).toHaveLength(sentBefore + 1);
    });
  },
);
