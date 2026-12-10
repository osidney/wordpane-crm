import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { matchesInstagramKeyword, renderInstagramAutomationMessage, type InstagramRuleSettings } from "@/lib/instagram-automations";
import { continueInstagramAutomation, processInstagramComment } from "@/server/instagram/automation-engine";
import { instagramConnectionKey } from "@/server/instagram/automation-store";
import { parseMetaInstagramComment, parseZernioInstagramComment } from "@/server/instagram/comment-events";
import type { InstagramCredentials } from "@/server/instagram/credentials";

describe("Gatilhos de comentários do Instagram", () => {
  it("normaliza pontuação e acentos sem disparar por substrings", () => {
    expect(matchesInstagramKeyword(" EU QUERO! 🙌", ["Eu quero"], "exact")).toBe(true);
    expect(matchesInstagramKeyword("eu quero cancelar", ["eu quero"], "exact")).toBe(false);
    expect(matchesInstagramKeyword("Olá, eu quêro saber", ["eu quero"], "phrase")).toBe(true);
    expect(matchesInstagramKeyword("eu querooo", ["eu quero"], "phrase")).toBe(false);
  });

  it("preenche nomes e usuário separadamente e usa a alternativa quando faltam dados", () => {
    expect(renderInstagramAutomationMessage("Oi, {{primeiro_nome}}! {{nome}} · {{usuario}} · {{conta_instagram}}", {
      fullName: "  Luísa   Alves ", username: "@lualves", account: "wordpane",
    })).toBe("Oi, Luísa! Luísa Alves · @lualves · @wordpane");
    expect(renderInstagramAutomationMessage("Oi, {{primeiro_nome}}!", { username: "lualves" })).toBe("Oi, @lualves!");
    expect(renderInstagramAutomationMessage("Oi, {{primeiro_nome}}!", {})).toBe("Oi!");
    expect(renderInstagramAutomationMessage("Falo com {{usuario|você}}.", {})).toBe("Falo com você.");
  });

  it("normaliza os dois provedores e separa as próprias respostas", () => {
    const meta = { field: "comments", value: { id: "88", from: { id: "21", username: "cliente" }, media: { id: "31" }, text: "eu quero" } };
    expect(parseMetaInstagramComment(meta, "11", 1796920000)).toMatchObject({ id: "88", personId: "21", postId: "31", eligible: true });
    expect(parseMetaInstagramComment(meta, "21", 1796920000)).toBeNull();
    const zernio = {
      event: "comment.received", account: { platform: "instagram" },
      comment: { id: "88", platformPostId: "31", text: "eu quero", createdAt: "2026-12-10T12:00:00Z", author: { id: "21", username: "cliente", picture: "https://scontent.cdninstagram.com/profile.jpg" } },
    };
    expect(parseZernioInstagramComment(zernio, "11")).toMatchObject({
      id: "88", personId: "21", postId: "31", eligible: true, photoUrl: "https://scontent.cdninstagram.com/profile.jpg",
    });
    expect(parseZernioInstagramComment({ ...zernio, comment: { ...zernio.comment, author: { ...zernio.comment.author, isOwnAccount: true } } }, "11")).toBeNull();
    expect(parseZernioInstagramComment({ ...zernio, comment: { ...zernio.comment, isReply: true } }, "11")?.eligible).toBe(false);
    expect(parseZernioInstagramComment({ ...zernio, comment: {
      ...zernio.comment, author: { ...zernio.comment.author, picture: "http://example.test/avatar.png" },
    } }, "11")?.photoUrl).toBeNull();
  });
});

describe.skipIf(process.env.INSTAGRAM_AUTOMATIONS_DATABASE_QA !== "1")("Automações com Postgres e provedores simulados", () => {
  const org = "qa-ig-" + randomUUID();
  const enter = "st_" + randomUUID(), advance = "st_" + randomUUID(), original = "st_" + randomUUID();
  const requests: { url: URL; body: Record<string, unknown> }[] = [];
  const settings: InstagramRuleSettings = {
    name: "Eu quero", postId: "123456", match: "exact", keywords: ["eu quero"],
    privateText: "Mensagem privada para {{primeiro_nome|você}}", publicText: "Avisei {{usuario|por mensagem}} no Direct", funnelId: "principal", entryStageId: enter, fromStageId: original,
    continuation: { keywords: ["sim", "eu quero"], text: "Próximo passo, {{nome}}", toStageId: advance },
  };
  function credentials(source: InstagramCredentials["source"]): InstagramCredentials {
    return { id: "cred", organizationId: org, source, igUserId: "444444", accountRef: source === "zernio" ? "ig-account" : null,
      username: "teste", webhookSecret: null, status: "connected", token: "mock-token" };
  }
  beforeAll(async () => {
    if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(process.env.DATABASE_URL!).hostname)) throw new Error("Use um banco de teste local.");
    const sql = getSql();
    await sql`insert into organization (id,name,slug) values (${org},'QA Instagram',${org})`;
    await sql`insert into settings_module (organization_id,module) values (${org},'instagram_automations')`;
    await sql`insert into sales_funnel (organization_id,id,name) values (${org},'outro','Outro funil')`;
    await sql`insert into pipeline_stage (id,organization_id,funnel_id,name,position) values
      (${original},${org},'outro','Interesse',0),(${enter},${org},'principal','Entrada Instagram',0),(${advance},${org},'principal','Qualificado',1)`;
    for (const source of ["zernio", "meta"] as const) {
      await sql`insert into instagram_automation (organization_id,connection_key,post_id,name,settings,active_since)
        values (${org},${instagramConnectionKey(credentials(source))},${settings.postId},${settings.name},${JSON.stringify(settings)}::text::jsonb,now()-interval '1 minute')`;
    }
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      requests.push({ url: new URL(url), body });
      if (body.recipient?.comment_id === "refused") return Response.json({ error: { code: 10 } }, { status: 403 });
      if (body.recipient?.comment_id === "meta-mapped") return Response.json({ message_id: "out", recipient_id: "meta-scope" });
      return Response.json({ id: "out" });
    }));
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await getSql()`delete from organization where id=${org}`;
    await getSql().end();
  });

  it("responde uma vez via Zernio, abre oportunidade e avança ao responder no Direct", async () => {
    const zernio = credentials("zernio");
    const comment = { id: "z1", postId: settings.postId!, personId: "actor-z", name: "Ana Lima", fullName: "Ana Lima", username: "analima", photoUrl: "https://scontent.cdninstagram.com/profile.jpg", text: "Eu quero!", at: new Date(), eligible: true };
    await processInstagramComment(zernio, { ...comment, id: "irrelevant", postId: "999" });
    expect(requests).toHaveLength(0);
    await Promise.all([processInstagramComment(zernio, comment), processInstagramComment(zernio, comment)]);
    await processInstagramComment(zernio, { ...comment, id: "z2" });
    expect(requests).toHaveLength(2);
    expect(requests[0]?.url.pathname).toMatch(/\/inbox\/comments\/123456\/z1\/private-reply$/);
    expect(requests[0]?.body.message).toBe("Mensagem privada para Ana");
    expect(requests[1]?.body).toEqual({ accountId: "ig-account", commentId: "z1", message: "Avisei @analima no Direct" });
    const [created] = await getSql()`select lead_id,funnel_result,direct_sent_at,public_status,public_reply_text,person_photo_url from instagram_automation_event
      where organization_id=${org} and external_id='z1'`;
    expect(created).toMatchObject({
      funnel_result: "created", public_status: "sent", public_reply_text: "Avisei @analima no Direct",
      person_photo_url: "https://scontent.cdninstagram.com/profile.jpg",
    });
    const send = vi.fn(async () => true);
    const reply = { id: "direct-1", personId: comment.personId, name: null, text: "Sim", at: new Date(Date.now() + 1000) };
    expect(await continueInstagramAutomation(zernio, reply, send)).toBe(true);
    expect(await continueInstagramAutomation(zernio, reply, send)).toBe(true);
    expect(send).toHaveBeenCalledExactlyOnceWith("Próximo passo, Ana Lima");
    expect(await getSql()`select stage_id from lead where id=${created?.lead_id}`).toEqual([{ stage_id: advance }]);
  });

  it("usa o ID do destinatário retornado pela Meta e transfere um lead existente", async () => {
    const sql = getSql();
    const contact = "ct_" + randomUUID();
    await sql`insert into contact (id,organization_id,name,wa_identity,channel) values (${contact},${org},'Pessoa','ig:meta-scope','instagram')`;
    const lead = "l_" + randomUUID();
    await sql`insert into lead (id,organization_id,contact_id,stage_id,position) values (${lead},${org},${contact},${original},0)`;
    await processInstagramComment(credentials("meta"), { id: "meta-mapped", postId: settings.postId!, personId: "comment-user", name: null, text: "eu quero", at: new Date(), eligible: true });
    expect(requests.at(-2)?.body).toEqual({ recipient: { comment_id: "meta-mapped" }, message: { text: "Mensagem privada para você" } });
    expect(requests.at(-1)?.url.pathname).toMatch(/\/meta-mapped\/replies$/);
    expect(await sql`select stage_id from lead where id=${lead}`).toEqual([{ stage_id: enter }]);
    expect(await sql`select from_stage_id,to_stage_id from lead_stage_event where organization_id=${org} and lead_id=${lead}`)
      .toEqual([{ from_stage_id: original, to_stage_id: enter }]);
  });

  it("registra falha da Meta e não publica resposta de Direct enviado", async () => {
    const before = requests.length;
    await processInstagramComment(credentials("meta"), {
      id: "refused", postId: settings.postId!, personId: "actor-refused", name: null, text: "eu quero", at: new Date(), eligible: true,
    });
    expect(requests).toHaveLength(before + 1);
    const [row] = await getSql()`select state,direct_sent_at,public_status,funnel_result from instagram_automation_event
      where organization_id=${org} and external_id='refused'`;
    expect(row).toMatchObject({ state: "failed", direct_sent_at: null, public_status: null, funnel_result: "created" });
  });
});
