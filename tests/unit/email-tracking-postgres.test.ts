import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { blankSpec, version } from "@/lib/email-marketing/campaign";
import { getEnv } from "@/lib/env";
import { GET, HEAD, POST } from "@/app/api/email-marketing/t/[token]/route";
import { POST as callback } from "@/app/api/email-marketing/events/route";
import { canSendTo, setConsent } from "@/server/email-marketing/audience";
import { pauseEmailMarketing } from "@/server/email-marketing/module";
import { rotateCallback, sendEmail, SendingPaused } from "@/server/email-marketing/sender";

// Chamadas diretas aos handlers. SMTP simulado antes de carregar o remetente.
const smtp = vi.hoisted(() => {
  const mail = vi.fn(),
    close = vi.fn();
  return { mail, close, createTransport: vi.fn(() => ({ sendMail: mail, close })) };
});
vi.mock("nodemailer", () => ({ default: { createTransport: smtp.createTransport } }));
vi.mock("@/server/mail/smtp", () => ({
  smtpSettings: async () => ({
    enabled: true,
    fromEmail: "equipe@example.test",
    host: "smtp.example.test",
    port: 465,
    security: "tls",
    username: "",
    password: null,
  }),
}));
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.CRM_EMAIL_TRACKING_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
  /^\/(marketing|qa_email_\w+)$/.test(url.pathname);

describe.runIf(enabled)("Rastreamento e entrega de e-mails no PostgreSQL local", () => {
  const org = randomUUID(),
    other = randomUUID(),
    actor = randomUUID(),
    campaign = randomUUID();
  const from = { sender: "Equipe QA", fromEmail: "equipe@example.test", replyTo: "equipe@example.test" };
  const spec = blankSpec("Rastreamento");
  spec.mode = "content";
  spec.subjects[0] = "Olá, {{primeiro_nome}}!";
  const links = [
    "https://example.test/a",
    "https://example.test/b?oferta=1&curso=2",
    "https://example.test/c",
  ];
  links.forEach(
    (href, i) =>
      (spec.versions[i] = [
        { type: "button", text: "Saiba mais", href, color: "#084423", radius: 8, align: "center" },
      ]),
  );
  const content = { ...version(spec, 1), preheader: "Conheça nossa oferta" };
  const job = () => ({
    id: randomUUID(),
    token: randomUUID(),
    contact: randomUUID(),
    email: randomUUID() + "@example.test",
  });
  const tracked = job(),
    unsubscribed = job(),
    delivered = job(),
    revoked = job();
  type Job = ReturnType<typeof job>;
  const context = (j: Job) => ({ params: Promise.resolve({ token: j.token }) });
  const path = (j: Job) => "/api/email-marketing/t/" + j.token;
  const request = (j: Job, query = "", body?: BodyInit) =>
    new Request("https://example.test" + path(j) + query, body ? { method: "POST", body } : {});
  async function status(j: Job) {
    const [record] = await getSql()`select state, opened_at, clicked_at, delivered_at, unsubscribed_at
      from email_marketing_jobs where organization_id=${org} and id=${j.id}`;
    return record!;
  }
  beforeAll(async () => {
    const db = getSql();
    for (const id of [org, other]) {
      await db`insert into organization(id,name,slug) values(${id},'Teste rastreamento',${id})`;
      await db`insert into email_marketing_settings(organization_id,sender,from_email,daily_limit,interval_days,enabled)
        values(${id},${from.sender},${from.fromEmail},100,0,true)`;
    }
    await db`insert into settings_module(organization_id,module) values(${org},'email_marketing') on conflict do nothing`;
    await db`insert into email_marketing_campaigns(organization_id,id,actor_id,name,spec,state,sender)
      values(${org},${campaign},${actor},${spec.name},${JSON.stringify(spec)}::text::jsonb,'running',${JSON.stringify(from)}::text::jsonb)`;
    for (const [index, j] of [tracked, unsubscribed, delivered, revoked].entries()) {
      const profile = JSON.stringify(encryptSecret(JSON.stringify({ email: j.email })));
      await db`insert into contact(organization_id,id,name,wa_identity,directory_profile)
        values(${org},${j.contact},'Teste QA',${"5511000000" + index},${profile}::text::jsonb)`;
      await setConsent(org, actor, {
        op: "grant",
        contactId: j.contact,
        email: j.email,
        evidence: { date: "2025-01-01", source: "Autorização de teste", confirmed: true },
      });
      await db`insert into email_marketing_jobs(organization_id,id,campaign_id,contact_id,email,name,token,variant,state,sent_at)
        values(${org},${j.id},${campaign},${j.contact},${j.email},'Teste QA',${j.token},1,${j === tracked ? "sending" : "sent"},now())`;
    }
  });
  afterAll(async () => {
    const db = getSql();
    await db`delete from organization where id in (${org},${other})`;
    await db.end();
  });

  it("envia os links da variante B e cabeçalhos de descadastro ao transporte simulado e exclui métricas no teste", async () => {
    smtp.mail.mockResolvedValueOnce({ accepted: [tracked.email] }).mockResolvedValueOnce({ accepted: [] });
    const to = { email: tracked.email, name: "Teste QA" };
    expect(await sendEmail(org, from, to, content, tracked)).toBe(true);
    await getSql()`update email_marketing_jobs set state='sent' where organization_id=${org} and id=${tracked.id}`;
    expect(smtp.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.example.test",
        secure: true,
        disableFileAccess: true,
        disableUrlAccess: true,
      }),
    );
    const base = new URL(getEnv().APP_BASE_URL).origin + path(tracked);
    const payload = smtp.mail.mock.calls[0]![0];
    expect(payload).toMatchObject({
      subject: "Olá, Teste!",
      to: tracked.email,
      headers: {
        "List-Unsubscribe": "<" + base + ">",
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        "X-WordPane-Delivery": tracked.id,
      },
    });
    for (const rendered of [payload.html, payload.text]) {
      expect(rendered).toContain(base + "?link=0");
      expect(rendered).not.toContain(links[1]);
    }
    expect(payload.html).toContain(base + "?open=1");
    expect(await sendEmail(org, from, to, content)).toBe(false);
    const preview = smtp.mail.mock.calls[1]![0];
    expect(preview.subject).toBe("[TESTE] Olá, Teste!");
    expect(preview.headers).toBeUndefined();
    expect(preview.html).not.toContain("/api/email-marketing/t/");
    expect(preview.text).toContain(links[1]);
    smtp.mail.mockRejectedValueOnce(new Error("Transporte indisponível"));
    await expect(sendEmail(org, from, to, content)).rejects.toThrow("Transporte indisponível");
    expect(smtp.close).toHaveBeenCalledTimes(3);
  });

  it("impede o teste em outra empresa sem o módulo e não repete um envio já concluído", async () => {
    const to = { email: tracked.email, name: "Teste QA" };
    const count = smtp.createTransport.mock.calls.length;
    await expect(sendEmail(other, from, to, content)).rejects.toBeInstanceOf(SendingPaused);
    await expect(sendEmail(org, from, to, content, delivered)).rejects.toBeInstanceOf(SendingPaused);
    expect(smtp.createTransport).toHaveBeenCalledTimes(count);
  });

  it("não contabiliza HEAD e redireciona apenas para o destino salvo na variante recebida", async () => {
    expect(HEAD().body).toBeNull();
    for (const query of ["?link=-1", "?link=1", "?link=https://other.test", "?link=99999"]) {
      expect((await GET(request(tracked, query), context(tracked))).status).toBe(404);
    }
    expect((await GET(request(tracked), context(job()))).status).toBe(404);
    expect(await status(tracked)).toMatchObject({ opened_at: null, clicked_at: null });
    const open = await GET(request(tracked, "?open=1"), context(tracked));
    expect(open.headers.get("content-type")).toBe("image/gif");
    expect(open.headers.get("cache-control")).toContain("no-store");
    const first = (await status(tracked)).opened_at;
    expect(first).toBeTruthy();
    await GET(request(tracked, "?open=1"), context(tracked));
    expect((await status(tracked)).opened_at).toEqual(first);
    const click = await GET(request(tracked, "?link=0&url=https://other.test"), context(tracked));
    expect(click.status).toBe(302);
    expect(click.headers.get("location")).toBe(links[1]);
    expect(click.headers.get("referrer-policy")).toBe("no-referrer");
    expect((await status(tracked)).clicked_at).toBeTruthy();
    const clicks =
      await getSql()`select url from email_marketing_clicks where organization_id=${org} and job_id=${tracked.id}`;
    expect(clicks.map((item) => item.url)).toEqual([links[1]]);
  });

  it("pede confirmação em GET, exige POST explícito e interrompe novos envios e métricas após o descadastro", async () => {
    const j = unsubscribed,
      ctx = context(j);
    const text = await (await GET(request(j), ctx)).text();
    expect(text).toContain("Cancelar inscrição");
    expect(text).not.toContain(j.email);
    const invalid = new URLSearchParams({ "List-Unsubscribe": "No" });
    expect((await POST(request(j, "", invalid), ctx)).status).toBe(400);
    expect(await canSendTo(org, j.contact, j.email)).toBe(true);
    const body = new URLSearchParams({ "List-Unsubscribe": "One-Click" });
    expect((await POST(request(j, "", body), context(job()))).status).toBe(404);
    expect((await POST(request(j, "", body), ctx)).status).toBe(200);
    const first = (await status(j)).unsubscribed_at;
    expect(first).toBeTruthy();
    const form = new FormData();
    form.set("List-Unsubscribe", "One-Click");
    expect((await POST(request(j, "", form), ctx)).status).toBe(200);
    expect(await (await GET(request(j), ctx)).text()).toContain("Inscrição cancelada");
    expect(await canSendTo(org, j.contact, j.email)).toBe(false);
    await GET(request(j, "?open=1"), ctx);
    await GET(request(j, "?link=0"), ctx);
    expect(await status(j)).toMatchObject({ opened_at: null, clicked_at: null, unsubscribed_at: first });
    expect(
      await getSql()`select id from email_marketing_clicks where organization_id=${org} and job_id=${j.id}`,
    ).toHaveLength(0);
  });

  it("isola callbacks por empresa, invalida a chave anterior e não reabilita um contato bloqueado em entregas tardias", async () => {
    const dispatch = (j: Job, event: string, key?: string) =>
      callback(
        new Request("https://example.test/api/email-marketing/events", {
          method: "POST",
          headers: key ? { authorization: "Bearer " + key } : {},
          body: JSON.stringify({ id: j.id, event }),
        }),
      ).then((response) => response.status);
    const obsolete = await rotateCallback(org),
      key = await rotateCallback(org),
      foreign = await rotateCallback(other);
    expect(await dispatch(delivered, "bounce")).toBe(401);
    expect(await dispatch(delivered, "bounce", obsolete)).toBe(401);
    expect(await dispatch(delivered, "bounce", foreign)).toBe(404);
    expect(await dispatch(delivered, "unrecognized", key)).toBe(422);
    expect(await canSendTo(org, delivered.contact, delivered.email)).toBe(true);
    expect(await dispatch(delivered, "delivered", key)).toBe(200);
    const first = (await status(delivered)).delivered_at;
    expect(first).toBeTruthy();
    expect(await dispatch(delivered, "bounce", key)).toBe(200);
    expect((await status(delivered)).state).toBe("bounce");
    expect(await canSendTo(org, delivered.contact, delivered.email)).toBe(false);
    for (const event of ["complaint", "complaint", "delivered"]) {
      expect(await dispatch(delivered, event, key)).toBe(200);
    }
    expect(await status(delivered)).toMatchObject({ state: "complaint", delivered_at: first });
    expect(await dispatch(revoked, "unsubscribe", key)).toBe(200);
    expect((await status(revoked)).unsubscribed_at).toBeTruthy();
    expect(await canSendTo(org, revoked.contact, revoked.email)).toBe(false);
    const reasons =
      await getSql()`select reason from email_marketing_suppressions where organization_id=${org} and reason in ('complaint','bounce') order by reason`;
    expect(reasons.map((item) => item.reason)).toEqual(["bounce", "complaint"]);
  });

  it("preserva o descadastro de mensagens anteriores após desativar o módulo", async () => {
    const db = getSql();
    await db.begin(async (tx) => {
      await tx`delete from settings_module where organization_id=${org} and module='email_marketing'`;
      await pauseEmailMarketing(tx, org);
    });
    const body = new URLSearchParams({ "List-Unsubscribe": "One-Click" });
    expect((await POST(request(tracked, "", body), context(tracked))).status).toBe(200);
    expect((await status(tracked)).unsubscribed_at).toBeTruthy();
    expect(await canSendTo(org, tracked.contact, tracked.email)).toBe(false);
    expect(await db`select enabled from email_marketing_settings where organization_id=${other}`)
      .toMatchObject([{ enabled: true }]);
  });
});
