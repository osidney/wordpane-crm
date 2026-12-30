import { describe, expect, it, vi } from "vitest";
import type { CrmPolicy } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { mayManageJourneys } from "@/server/email-marketing/journey";
import { processEmailMarketing } from "@/server/email-marketing/worker";
import { sendEmail, SendingPaused } from "@/server/email-marketing/sender";

const mocks = vi.hoisted(() => ({
  sql: vi.fn<(query: TemplateStringsArray) => Promise<never[]>>(async () => []),
  smtp: vi.fn(),
}));
vi.mock("@/lib/db", async (actual) => ({
  ...(await actual<typeof import("@/lib/db")>()),
  getSql: () => mocks.sql,
}));
vi.mock("@/server/mail/smtp", () => ({ smtpSettings: mocks.smtp }));

describe("Execução de E-mail marketing", () => {
  it("não avança a fila nem usa o SMTP geral para testes de uma empresa sem o módulo", async () => {
    await processEmailMarketing("empresa");
    const from = { sender: "Equipe", replyTo: "", fromEmail: "equipe@example.test" };
    const to = { email: "contato@example.test", name: "Contato" };
    await expect(sendEmail("empresa", from, to, { blocks: [], subject: "Teste", preheader: "" }))
      .rejects.toBeInstanceOf(SendingPaused);
    expect(mocks.smtp).not.toHaveBeenCalled();
    const queries = mocks.sql.mock.calls.map((args) => String(args[0])).join(" ");
    expect(queries).toContain("module='email_marketing'");
    expect(queries).not.toMatch(/\b(update|insert|delete)\b/i);
  });

  it("exige editar e enviar e-mails para gerir jornadas, independentemente do acesso ao WhatsApp", () => {
    const session = (actions: CrmPolicy["actions"]): SessionContext => ({
      organizationId: "empresa",
      userId: "autor",
      role: "member",
      access: {
        memberId: "membro",
        confidential: false,
        policy: {
          scope: "all",
          triage: true,
          modules: { emailMarketing: "operate", contacts: "operate", tasks: "operate", pipeline: "read" },
          actions,
        },
      },
    });
    expect(mayManageJourneys(session(["editEmailCampaigns", "launchCampaigns"]))).toBe(false);
    expect(mayManageJourneys(session(["sendEmailCampaigns"]))).toBe(false);
    expect(mayManageJourneys(session(["editEmailCampaigns", "sendEmailCampaigns"]))).toBe(true);
  });
});
