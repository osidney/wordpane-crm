import { randomUUID } from "node:crypto";
import { describe, it, expect, afterAll, beforeAll, vi } from "vitest";
import { encryptSecret } from "@/lib/crypto";
import { signThread } from "@/server/zernio/inbox-extra";
import { emailHistory } from "@/server/zernio/mail";
vi.mock("@/server/zernio/mail", () => ({ emailHistory: vi.fn() }));
import { agendaEntries } from "@/server/agenda/events";
import { getSql } from "@/lib/db";
import {
  personalCommitments,
  commitmentRange,
} from "@/server/tasks/commitments";
import {
  searchTaskLinks,
  validateTaskLinks,
  resolveTaskLinks,
} from "@/server/tasks/sources";

const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.CRM_TASKS_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
  /^\/qa_tasks_\w+$/.test(url.pathname);
describe.runIf(enabled)("compromissos e vínculos do CRM", () => {
  const org = randomUUID(),
    other = randomUUID(),
    user = randomUUID(),
    peer = randomUUID(),
    owner = randomUUID(),
    member = randomUUID();
  const person = randomUUID(),
    foreign = randomUUID(),
    deal = randomUUID(),
    stage = randomUUID(),
    chat = randomUUID(),
    msg = randomUUID(),
    charge = randomUUID(),
    book = randomUUID(),
    job = randomUUID(),
    company = randomUUID(),
    campaign = randomUUID();
  beforeAll(async () => {
    const sql = getSql();
    vi.stubEnv("AGENDA", "on");
    vi.stubEnv("ASAAS", "on");
    for (const id of [org, other])
      await sql`insert into organization(id,name,slug) values(${id},'Teste de origem',${id})`;
    for (const id of [user, peer])
      await sql`insert into "user"(id,name,email) values(${id},'Equipe',${id + "@example.org"})`;
    await sql`insert into member(id,user_id,organization_id,role) values(${owner},${user},${org},'owner'),(${member},${peer},${org},'member')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'prospecting'),(${org},'campaigns')`;
    for (const [id, o] of [
      [person, org],
      [foreign, other],
    ])
      await sql`insert into contact(id,organization_id,name,phone,wa_identity) values(${id!},${o!},'Empresa de teste','5511000000000','5511000000000')`;
    await sql`insert into pipeline_stage(id,organization_id,name,position) values(${stage},${org},'Novo',1)`;
    await sql`insert into lead(id,organization_id,contact_id,stage_id,next_action,next_owner,next_due) values(${deal},${org},${person},${stage},'Ligar',${owner},'2030-04-11 02:59')`;
    await sql`insert into conversation(id,organization_id,contact_id,assignee_id) values(${chat},${org},${person},${member})`;
    await sql`insert into message(id,organization_id,conversation_id,direction,text) values(${msg},${org},${chat},'in','Enviar proposta')`;
    await sql`insert into booking(id,organization_id,contact_id,conversation_id,creator_user_id,scheduled_at,duration_minutes) values(${book},${org},${person},${chat},${user},'2030-04-10 15:00',30)`;
    await sql`insert into scheduled_chat(id,organization_id,conversation_id,recipient,channel,body,due) values(${job},${org},${chat},'Empresa','whatsapp','Revisar','2030-04-10 10:00')`;
    await sql`insert into asaas_charge(id,organization_id,lead_id,conversation_id,creator_user_id,environment,fingerprint,payer_key,amount_cents,description,due_date,billing_type,create_state,invoice_url) values(${charge},${org},${deal},${chat},${user},'production','teste','teste',500,'Entrada','2030-04-10','PIX','ready','https://example.org/fatura')`;
    await sql`insert into prospect_company(id,organization_id,name,owner_id,next_action,next_due) values(${company},${org},'Empresa QA',${owner},'Prospectar','2030-04-10 18:00+00')`;
    await sql`insert into wa_campaign(id,organization_id,name,spec) values(${campaign},${org},'Campanha QA','{}')`;
  });
  afterAll(async () => {
    const sql = getSql();
    for (const id of [org, other])
      await sql`delete from organization where id=${id}`;
    for (const id of [user, peer]) await sql`delete from "user" where id=${id}`;
    vi.unstubAllEnvs();
  });
  it("retorna atribuições reais, trata o fuso no último minuto e acompanha a origem ao cancelar", async () => {
    const feed = async (u: string) =>
      (await personalCommitments(org, u, "2030-04-10", "2030-04-10")).items;
    const items = await feed(user);
    expect(items.map((i) => i.kind).sort()).toEqual([
      "action",
      "booking",
      "charge",
      "prospect",
    ]);
    expect(items.find((i) => i.id === charge)).toMatchObject({
      allDay: true,
      day: "2030-04-10",
      externalUrl: "https://example.org/fatura",
    });
    expect((await feed(peer)).map((i) => i.id)).toEqual([job]);
    await getSql()`update booking set status='cancelada' where id=${book}`;
    expect((await feed(user)).some((i) => i.id === book)).toBe(false);
    expect(
      (await personalCommitments(other, user, null, null, true)).items,
    ).toEqual([]);
    expect(() =>
      commitmentRange("2030-04-12", "2030-04-10", false, "UTC"),
    ).toThrow();
  });
  it("resolve registros pela organização, visibilidade financeira e estado do módulo", async () => {
    const links = [
      { kind: "message", id: msg },
      { kind: "contact", id: person },
      { kind: "lead", id: deal },
      { kind: "campaign", id: campaign },
      { kind: "prospect", id: company },
      { kind: "charge", id: charge },
    ];
    expect(
      (await resolveTaskLinks(org, links, user)).map((i) => i.kind),
    ).toEqual(links.map((l) => l.kind));
    expect(
      (await resolveTaskLinks(org, links, peer)).map((i) => i.kind),
    ).toEqual(["message", "contact", "lead", "prospect"]);
    expect(
      (await searchTaskLinks(org, user, "message", "proposta"))[0]?.href,
    ).toContain("message=" + msg);
    await expect(
      validateTaskLinks(org, [{ kind: "contact", id: foreign }], user),
    ).rejects.toThrow();
    const sql = getSql();
    await sql`delete from settings_module where organization_id=${org} and module='prospecting'`;
    expect(
      await resolveTaskLinks(org, [{ kind: "prospect", id: company }], user),
    ).toEqual([]);
  });
  it("valida conta, prova e mensagem do e-mail antes de criar o vínculo", async () => {
    vi.stubEnv("ZERNIO_INBOX", "on");
    const account = randomUUID(),
      thread = randomUUID(),
      message = randomUUID(),
      box = randomUUID(),
      sql = getSql();
    const secret = encryptSecret("token-ficticio");
    await sql`insert into zernio_inbox_account(id,organization_id,account_id,platform,display_name,token_cipher,token_iv,token_tag)
    values(${box},${org},${account},'imap','Caixa de teste',${secret.cipher},${secret.iv},${secret.tag})`;
    vi.mocked(emailHistory).mockResolvedValue({
      items: [
        {
          id: message,
          text: "Pedido de orçamento",
          time: "2030-01-10T12:00:00Z",
          outgoing: false,
          canReply: true,
        },
      ],
      next: null,
    });
    const ref = (proof: string, id: string) => ({
      kind: "emailMessage",
      id: JSON.stringify([account, thread, proof, id]),
    });
    const proof = signThread(org, account, thread);
    await expect(
      validateTaskLinks(org, [ref(proof, message)], user),
    ).resolves.toBeUndefined();
    expect(
      (await resolveTaskLinks(org, [ref(proof, message)], user))[0]?.href,
    ).toContain("emailMessage=" + message);
    await expect(
      validateTaskLinks(
        org,
        [ref(signThread(other, account, thread), message)],
        user,
      ),
    ).rejects.toThrow();
    await expect(
      validateTaskLinks(org, [ref(proof, "mensagem-inexistente")], user),
    ).rejects.toThrow();
    await sql`delete from zernio_inbox_account where id=${box}`;
    expect(await resolveTaskLinks(org, [ref(proof, message)], user)).toEqual(
      [],
    );
  });
  it("exibe na Agenda as tarefas da própria pessoa com módulo ativo no dia e fuso corretos", async () => {
    const sql = getSql();
    const mine = randomUUID(),
      theirs = randomUUID(),
      tomorrow = randomUUID();
    for (const [id, assignee, due] of [
      [mine, owner, "2030-04-11T02:59Z"],
      [theirs, member, "2030-04-10T17:00Z"],
      [tomorrow, owner, "2030-04-11T03:00Z"],
    ]) {
      await sql`insert into crm_task(id,organization_id,title,assignee_id,due_at,request_id,request_hash)
        values(${id!},${org},'Tarefa pessoal',${assignee!},${due!},${randomUUID()},'fixture')`;
    }
    const day = (u?: string) =>
      agendaEntries(
        org,
        "2030-04-10",
        "2030-04-10",
        "America/Sao_Paulo",
        "task",
        u,
      );
    expect(await day(user)).toEqual([]);
    await sql`insert into settings_module(organization_id,module) values(${org},'tasks')`;
    expect(await day()).toEqual([]);
    expect(await day(user)).toMatchObject([
      {
        id: mine,
        kind: "task",
        day: "2030-04-10",
        time: "23:59",
        status: "Pendente",
      },
    ]);
    expect(await day(peer)).toMatchObject([{ id: theirs }]);
    await sql`update crm_task set status='done' where id=${mine}`;
    expect((await day(user))[0]?.status).toBe("Concluída");
    await sql`delete from settings_module where organization_id=${org} and module='tasks'`;
    expect(await day(user)).toEqual([]);
  });
});
