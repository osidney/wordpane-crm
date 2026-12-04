import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { reminderDefaults } from "@/lib/billing-reminders";
import { runBillingReminders } from "@/server/asaas/reminders";

const transport = vi.hoisted(() => ({ recipient: vi.fn(), send: vi.fn() }));
vi.mock("@/server/asaas/subscriptions", () => ({
  resolveRecurringReminderRecipient: transport.recipient,
}));
vi.mock("@/server/inbox/send", () => ({ sendText: transport.send }));

const dbUrl = new URL(
  process.env.DATABASE_URL || "postgresql://localhost/unused",
);
const enabled =
  process.env.ASAAS_POSTGRES_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(dbUrl.hostname) &&
  /^\/qa_asaas_\w+$/.test(dbUrl.pathname);

describe.runIf(enabled)(
  "Lembretes de recorrência com banco e provedores simulados",
  () => {
    const due = "2030-05-18";
    const clock = new Date("2030-05-17T13:05:00Z");
    const settings = {
      ...reminderDefaults,
      recurringEnabled: true,
      oneOffEnabled: false,
      recurringSender: "uaz:comercial",
      before: { ...reminderDefaults.before, enabled: true },
    };
    const expected = {
      id: "pay_1",
      subscription: "sub_1",
      customer: "cus_1",
      dueDate: due,
      status: "PENDING",
      deleted: false,
      value: 249,
      description: "Hospedagem",
      invoiceUrl: "https://www.asaas.com/i/fixture",
    };
    const customer = {
      id: "conv_1",
      expectedPhone: "5551988888888",
      expectedUazInstance: "wa_1",
    };
    let current = { ...expected };
    let active = true;
    let org: string;
    let listings: number;
    let paginated: boolean;
    const orgs: string[] = [];

    async function addOrg() {
      const id = crypto.randomUUID(),
        sql = getSql();
      orgs.push(id);
      await sql`insert into organization(id,name,slug) values(${id},'QA recorrência',${id})`;
      const secret = JSON.stringify(encryptSecret("qa-only"));
      await sql`insert into asaas_connection(id,organization_id,environment,active,api_key,webhook_token)
      values(${crypto.randomUUID()},${id},'production',true,${secret}::text::jsonb,${secret}::text::jsonb)`;
      await sql`insert into billing_reminder_rule values(${id},${JSON.stringify(settings)}::text::jsonb)`;
      return id;
    }
    beforeEach(async () => {
      for (const id of orgs)
        await getSql()`delete from billing_reminder_rule where organization_id=${id}`;
      current = { ...expected };
      active = true;
      listings = 0;
      paginated = false;
      transport.recipient.mockReset().mockResolvedValue(customer);
      transport.send.mockReset().mockResolvedValue({});
      vi.stubGlobal("fetch", async (input: string) => {
        const url = new URL(input);
        expect(url.host).toBe("api.asaas.com");
        if (url.pathname === "/v3/payments") {
          listings++;
          expect(url.searchParams.get("dueDate[ge]")).toBe(due);
          expect(url.searchParams.get("dueDate[le]")).toBe(due);
          if (paginated && url.searchParams.get("offset") === "0")
            return Response.json({
              hasMore: true,
              data: [{ ...expected, id: "avulsa", subscription: null }],
            });
          return Response.json({
            hasMore: false,
            data: [
              expected,
              { ...expected, id: "one_off", subscription: null },
            ],
          });
        }
        if (url.pathname === "/v3/subscriptions/sub_1")
          return Response.json({
            id: "sub_1",
            customer: "cus_1",
            status: active ? "ACTIVE" : "INACTIVE",
          });
        if (url.pathname === "/v3/payments/pay_1")
          return Response.json(current);
        throw Error("URL fora do simulador");
      });
      org = await addOrg();
    });
    afterAll(async () => {
      for (const id of orgs)
        await getSql()`delete from organization where id=${id}`;
      vi.unstubAllGlobals();
    });
    async function expire() {
      await getSql()`update recurring_reminder_scan set next_scan_at=now() where organization_id=${org}`;
    }
    it("disputa o disparo entre workers, respeita a janela e preserva o botão e o remetente", async () => {
      await Promise.all([
        runBillingReminders(clock),
        runBillingReminders(clock),
      ]);
      expect(listings).toBe(1);
      await expire();
      await runBillingReminders(clock);
      expect(transport.send).toHaveBeenCalledTimes(1);
      expect(transport.recipient).toHaveBeenCalledWith(
        org,
        expect.objectContaining({ environment: "production" }),
        "cus_1",
        settings.recurringSender,
      );
      expect(transport.send.mock.calls[0]?.[0]).toMatchObject({
        organizationId: org,
        conversationId: customer.id,
        expectedPhone: customer.expectedPhone,
        expectedUazInstance: customer.expectedUazInstance,
        uazapiButtons: {
          buttons: [
            { text: "Pagar agora", type: "URL", id: current.invoiceUrl },
          ],
        },
      });
      expect(transport.send.mock.calls[0]?.[0].text).toContain("18/05/2030");
      const history =
        await getSql()`select status from recurring_reminder_log where organization_id=${org}`;
      expect(history.map((r) => r.status)).toEqual(["Enviado"]);
    });
    it.each([
      "RECEIVED",
      "CONFIRMED",
      "REFUNDED",
      "DELETED",
      "INACTIVE_SUB",
      "MISMATCH",
      "WRONG_DATE",
      "WRONG_CUSTOMER",
      "BAD_URL",
    ])("revalida fatura e assinatura antes do disparo: %s", async (change) => {
      if (change === "INACTIVE_SUB") active = false;
      else if (change === "DELETED") current.deleted = true;
      else if (change === "MISMATCH") current.subscription = "sub_other";
      else if (change === "WRONG_DATE") current.dueDate = "2030-06-18";
      else if (change === "WRONG_CUSTOMER") current.customer = "other";
      else if (change === "BAD_URL")
        current.invoiceUrl = "https://example.org/pagamento";
      else current.status = change;
      await runBillingReminders(clock);
      expect(transport.send).not.toHaveBeenCalled();
    });
    it("envia o lembrete após vencimento mesmo quando a assinatura está na página seguinte", async () => {
      paginated = true;
      current.status = "OVERDUE";
      const delayed = {
        ...settings,
        before: { ...settings.before, enabled: false },
        after: { ...settings.after, enabled: true },
      };
      await getSql()`update billing_reminder_rule set settings=${JSON.stringify(delayed)}::text::jsonb where organization_id=${org}`;
      await runBillingReminders(new Date("2030-05-20T13:05:00Z"));
      expect(listings).toBe(2);
      expect(transport.send).toHaveBeenCalledTimes(1);
      expect(transport.send.mock.calls[0]?.[0].text).toContain(
        delayed.after.text,
      );
      expect(
        (
          await getSql()`select phase from recurring_reminder_log where organization_id=${org}`
        )[0]?.phase,
      ).toBe("after");
    });
    it("regras anteriores ao recurso, ambiente sandbox e horário diferente não consultam faturas", async () => {
      await runBillingReminders(new Date("2030-05-17T12:05:00Z"));
      await getSql()`update asaas_connection set environment='sandbox' where organization_id=${org}`;
      await runBillingReminders(clock);
      await getSql()`update asaas_connection set environment='production' where organization_id=${org}`;
      await getSql()`update billing_reminder_rule set settings=settings-'recurringEnabled'-'recurringSender'-'oneOffEnabled' where organization_id=${org}`;
      await runBillingReminders(clock);
      expect(listings).toBe(0);
      expect(transport.send).not.toHaveBeenCalled();
    });
    it("uma falha de entrega incerta não dispara uma segunda mensagem", async () => {
      transport.send.mockRejectedValueOnce(Error("timeout após entrega"));
      await runBillingReminders(clock);
      await expire();
      await runBillingReminders(clock);
      expect(transport.send).toHaveBeenCalledTimes(1);
      expect(
        (
          await getSql()`select status from recurring_reminder_log where organization_id=${org}`
        )[0]?.status,
      ).toBe("Sem confirmação");
    });
    it("reavalia canal indisponível e mantém o histórico de cada empresa independente", async () => {
      const second = await addOrg();
      transport.recipient.mockImplementation(async (id: string) => {
        if (id === org) throw Error("sem número");
        return customer;
      });
      await runBillingReminders(clock);
      expect(transport.send).toHaveBeenCalledTimes(1);
      expect(transport.send.mock.calls[0]?.[0].organizationId).toBe(second);
      transport.recipient.mockResolvedValue(customer);
      await expire();
      await runBillingReminders(clock);
      expect(transport.send.mock.calls[1]?.[0].organizationId).toBe(org);
    });
    it("respeita a desativação da regra durante a verificação", async () => {
      transport.recipient.mockImplementationOnce(async () => {
        await getSql()`delete from billing_reminder_rule where organization_id=${org}`;
        return customer;
      });
      await runBillingReminders(clock);
      expect(transport.send).not.toHaveBeenCalled();
    });
  },
);
