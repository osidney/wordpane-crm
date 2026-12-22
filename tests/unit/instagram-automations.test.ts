import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { matchesInstagramKeyword, renderInstagramAutomationMessage, type InstagramRuleSettings } from "@/lib/instagram-automations";
import { continueInstagramAutomation, processInstagramComment } from "@/server/instagram/automation-engine";
import { instagramConnectionKey } from "@/server/instagram/automation-store";
import { parseMetaInstagramComment, parseZernioInstagramComment } from "@/server/instagram/comment-events";
import { instagramStorySource, normalizeInstagramComments, respondToInstagramStory, syncInstagramPostComments } from "@/server/instagram/publications";
import { deleteInstagramComment, instagramPageCursor, normalizeInstagramMedia } from "@/server/instagram/send";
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

  it("aceita exclusão confirmada e comentário explicitamente removido pelo provedor", async () => {
    const credentials: InstagramCredentials = {
      id: "integration", organizationId: "test", source: "meta", igUserId: "123",
      accountRef: null, username: null, webhookSecret: null, status: "connected", token: "test-token",
    };
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ success: true }))
      .mockResolvedValueOnce(Response.json({ success: true }))
      .mockResolvedValueOnce(Response.json({ success: false }))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ error: { code: 200 } }, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ error: "This comment has already been deleted." }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ error: "Platform rejected the operation", platformError: {
        message: "This comment was already removed.",
      } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ error: { code: 100, error_subcode: 33,
        message: "Object does not exist or is missing permissions",
      } }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ id: "789" }));
    vi.stubGlobal("fetch", request);
    try {
      await deleteInstagramComment(credentials, "456", "789");
      await deleteInstagramComment({ ...credentials, source: "zernio", accountRef: "social-account" }, "456", "789");
      expect(new URL(request.mock.calls[0]![0]).pathname).toMatch(/\/789$/);
      const zernioUrl = new URL(request.mock.calls[1]![0]);
      expect(zernioUrl.pathname).toMatch(/\/inbox\/comments\/456$/);
      expect(Object.fromEntries(zernioUrl.searchParams)).toEqual({ accountId: "social-account", commentId: "789" });
      expect(request.mock.calls.slice(0, 2).map(call => call[1].method)).toEqual(["DELETE", "DELETE"]);
      await expect(deleteInstagramComment(credentials, "456", "789")).rejects.toMatchObject({ status: 502 });
      await expect(deleteInstagramComment(credentials, "456", "789")).rejects.toMatchObject({ status: 502 });
      await expect(deleteInstagramComment(credentials, "456", "789")).rejects.toMatchObject({ status: 403, code: 200 });
      await expect(deleteInstagramComment(credentials, "456", "789")).resolves.toBe("unavailable");
      await expect(deleteInstagramComment({ ...credentials, source: "zernio", accountRef: "social-account" }, "456", "789")).resolves.toBe("unavailable");
      await expect(deleteInstagramComment(credentials, "456", "789")).rejects.toMatchObject({ status: 400, code: 100 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reconcilia um comentário indisponível somente após ler a publicação completa", async () => {
    const credentials: InstagramCredentials = {
      id: "integration", organizationId: "test", source: "meta", igUserId: "123",
      accountRef: null, username: null, webhookSecret: null, status: "connected", token: "test-token",
    };
    const missing = () => Response.json({ error: { code: 100, error_subcode: 33 } }, { status: 400 });
    const request = vi.fn()
      .mockResolvedValueOnce(missing()).mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(Response.json({ data: [{ id: "12" }], paging: { next: "next", cursors: { after: "p2" } } }))
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(missing()).mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(Response.json({ data: [{ id: "12", replies: { data: [{ id: "789" }] } }] }))
      .mockResolvedValueOnce(missing()).mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(Response.json({ error: { code: 200 } }, { status: 403 }));
    vi.stubGlobal("fetch", request);
    try {
      await expect(deleteInstagramComment(credentials, "456", "789")).resolves.toBe("unavailable");
      expect(new URL(request.mock.calls[3]![0]).searchParams.get("after")).toBe("p2");
      await expect(deleteInstagramComment(credentials, "456", "789")).rejects.toMatchObject({ code: 100 });
      await expect(deleteInstagramComment(credentials, "456", "789")).rejects.toMatchObject({ code: 100 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("confere a publicação pelo Zernio sem assumir ausência para comentários novos", async () => {
    const credentials: InstagramCredentials = {
      id: "integration", organizationId: "test", source: "zernio", igUserId: "123",
      accountRef: "social-account", username: null, webhookSecret: null, status: "connected", token: "test-token",
    };
    const missing = () => Response.json({ platformError: { code: 100, error_subcode: 33 } }, { status: 400 });
    const request = vi.fn()
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(missing()).mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(Response.json({ post: { id: "456" }, comments: [], pagination: { hasMore: false } }));
    vi.stubGlobal("fetch", request);
    try {
      await expect(deleteInstagramComment(credentials, "456", "789", new Date())).rejects.toMatchObject({ status: 400 });
      expect(request).toHaveBeenCalledTimes(1);
      await expect(deleteInstagramComment(credentials, "456", "789", new Date(Date.now() - 3_600_000)))
        .resolves.toBe("unavailable");
      const check = new URL(request.mock.calls[2]![0]);
      expect(check.searchParams.get("commentId")).toBe("789");
      expect(check.searchParams.get("accountId")).toBe("social-account");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("preserva data, fim da legenda e continuação da galeria", () => {
    const message = "a".repeat(600) + " lançamento";
    const createdTime = "2026-09-17T13:00:00.000Z";
    const [post] = normalizeInstagramMedia({ posts: [{ id: "33", createdTime, message, permalink: "https://www.instagram.com/reel/abc/" }] }, false);
    expect(post).toMatchObject({ id: "33", publishedAt: createdTime, caption: message, kind: "reel" });
    expect(instagramPageCursor({ pagination: { hasMore: true, nextCursor: "a+/=" } })).toBe("a+/=");
    expect(instagramPageCursor({ pagination: { hasMore: false, nextCursor: "a+/=" } })).toBeNull();
    expect(instagramPageCursor({ paging: { next: "page2", cursors: { after: "meta2" } } })).toBe("meta2");
  });

  it("normaliza mídia, tópicos de comentários e contexto de Stories", () => {
    const posts = normalizeInstagramMedia({ data: [{ id: "10", media_product_type: "REELS", media_url: "https://cdn.example/clip.mp4", permalink: "https://www.instagram.com/reel/test/" }] }, false);
    expect(posts).toEqual([{ id: "10", caption: "", url: "https://www.instagram.com/reel/test/", thumbnail: null, video: "https://cdn.example/clip.mp4", kind: "reel" }]);
    const timestamp = "2026-12-10T12:00:00Z";
    const rows = normalizeInstagramComments([{ id: "1", message: "Olá", timestamp, from: { id: "20" }, replies: [
      { id: "2", text: "Resposta da loja", from: { id: "10" }, timestamp },
      { id: "3", text: "Outra pessoa", from: { id: "30" }, timestamp, canReply: false },
    ] }], "10", null);
    expect(rows).toMatchObject([
      { external_id: "1", public_reply_text: "Resposta da loja", thread: [{ owner: true }, { owner: false }] },
      { external_id: "3", parent_id: "1", can_reply: false },
    ]);
    expect(instagramPageCursor({ pagination: { hasMore: true, cursor: "next" } })).toBe("next");
    expect(instagramStorySource("123")).toEqual({ id: "123", mention: false });
    expect(instagramStorySource(undefined, true)).toEqual({ id: null, mention: true });
    expect(instagramStorySource("malformed")).toBeNull();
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
      if (!init.body) return Response.json({ comments: [{ id: "historical", message: "eu quero", createdTime: "2026-12-10T12:00:00Z", from: { id: "buyer" },
        replies: [{ message: "Respondido no Instagram", from: { isOwner: true } }] }] });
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

  it("reabre a regra para um comentário novo e mantém idempotência do evento recebido", async () => {
    const sql = getSql();
    const meta = credentials("meta");
    const input = { id: "repeat-first", postId: settings.postId!, personId: "repeat-buyer", name: null, text: "eu quero", at: new Date(), eligible: true };
    const before = requests.length;
    await processInstagramComment(meta, input);
    await sql`update instagram_automation_event set comment_deleted_at=now()
      where organization_id=${org} and external_id='repeat-first'`;
    await processInstagramComment(meta, { ...input, id: "repeat-after-delete", at: new Date() });
    expect(requests).toHaveLength(before + 2);
    await sql`update instagram_automation_event set repeat_reset_at=now()-interval '1 millisecond'
      where organization_id=${org} and external_id='repeat-first'`;
    const fresh = { ...input, id: "repeat-after-reset", at: new Date() };
    await Promise.all([processInstagramComment(meta, fresh), processInstagramComment(meta, fresh)]);
    expect(requests).toHaveLength(before + 4);
  });

  it("importa respostas anteriores sem disparar campanha e registra uma resposta de Story uma vez", async () => {
    const before = requests.length;
    const zernio = credentials("zernio");
    await syncInstagramPostComments(zernio, settings.postId!);
    expect(requests).toHaveLength(before);
    const sql = getSql();
    expect(await sql`select public_status,public_reply_text from instagram_automation_event where organization_id=${org} and external_id='historical'`)
      .toEqual([{ public_status: "sent", public_reply_text: "Respondido no Instagram" }]);
    const contact = "ct_" + randomUUID(), conversationId = "cv_" + randomUUID();
    await sql`insert into contact (id,organization_id,name,wa_identity,channel) values (${contact},${org},'Pessoa','ig:story-user','instagram')`;
    await sql`insert into conversation (id,organization_id,contact_id,channel) values (${conversationId},${org},${contact},'instagram')`;
    await sql`insert into instagram_publication_policy (organization_id,connection_key,post_id,mode)
      values (${org},${instagramConnectionKey(zernio)},'91','manual')`;
    const input = { id: "story-reply-1", story: { id: "91", mention: false }, conversationId, name: "Pessoa", text: "Oi!", at: new Date() };
    const send = vi.fn();
    expect(await Promise.all([respondToInstagramStory(zernio, input, send), respondToInstagramStory(zernio, input, send)])).toEqual([true, true]);
    expect(send).not.toHaveBeenCalled();
    expect(await sql`select text from instagram_story_reply where organization_id=${org} and external_id='story-reply-1'`).toEqual([{ text: "Oi!" }]);
  });

  it("aplica uma única regra ao segundo post selecionado sem incluir outro post",async()=>{
    const sql=getSql(), zernio=credentials("zernio");
    const custom={...settings,postId:"712",postIds:["712","713"],keywords:["catálogo azul"],continuation:null};
    await sql`insert into instagram_automation (organization_id,connection_key,post_id,name,settings,active_since)
      values (${org},${instagramConnectionKey(zernio)},${custom.postId},${custom.name},${JSON.stringify(custom)}::text::jsonb,now()-interval '1 minute')`;
    const comment={id:"multi-713",postId:"713",personId:"actor-multi",name:null,text:"catálogo azul",at:new Date(),eligible:true};
    const count=requests.length;
    await processInstagramComment(zernio,{...comment,id:"multi-715",postId:"715"});
    expect(requests.length).toBe(count);
    await processInstagramComment(zernio,comment);
    expect(requests[count]?.url.pathname).toMatch(/comments\/713\/multi-713\/private-reply$/);
    expect(requests.length).toBe(count+2);
  });

  it("espera a resposta antes dos botões, registra uma única opção humana e evita duplicatas", async () => {
    const sql = getSql();
    const zernio = credentials("zernio");
    const custom: InstagramRuleSettings = { ...settings, postId: "6789", continuation: null, keywords: ["🔥"],
      publicVariants: ["Confira o Direct 👋"], buttons: [{ type: "human", label: "Falar com a equipe" }] };
    await sql`insert into instagram_automation (organization_id,connection_key,post_id,name,settings,active_since)
      values (${org},${instagramConnectionKey(zernio)},${custom.postId},${custom.name},${JSON.stringify(custom)}::text::jsonb,now()-interval '1 minute')`;
    const count = requests.length;
    await processInstagramComment(zernio, { id: "hot", postId: "6789", personId: "actor-hot", name: null, text: "🔥", at: new Date(), eligible: true });
    expect(requests[count]?.body).toEqual({ accountId:"ig-account", message:"Mensagem privada para você" });
    expect(["Confira o Direct 👋", "Avisei por mensagem no Direct"]).toContain(requests[count+1]?.body.message);
    const send = vi.fn(async () => true);
    const handoff = vi.fn(async () => {});
    const reply = { id: "choices", personId: "actor-hot", name: null, text: "Sim", at: new Date(Date.now() + 1000) };
    expect(await continueInstagramAutomation(zernio, { ...reply, id: "declined", text: "Não, obrigado" }, send, handoff)).toBe(false);
    await Promise.all([1,2].map(() => continueInstagramAutomation(zernio, reply, send, handoff)));
    expect(send).toHaveBeenCalledExactlyOnceWith("Escolha uma opção abaixo.", custom.buttons);
    expect(handoff).not.toHaveBeenCalled();
    const choice = { ...reply, id: "customer-choice", text: "Falar com a equipe" };
    expect(await continueInstagramAutomation(zernio, choice, send, handoff)).toBe(true);
    expect(await continueInstagramAutomation(zernio, choice, send, handoff)).toBe(true);
    expect(handoff).toHaveBeenCalledTimes(1);
    await processInstagramComment(zernio, { id: "hot-human", postId: "6789", personId: "actor-human", name: null, text: "🔥", at: new Date(), eligible: true });
    const ask = { ...reply, id: "direct-human", personId: "actor-human", text: "Quero falar com um atendente", at: new Date(Date.now() + 1000) };
    expect(await continueInstagramAutomation(zernio, ask, send, handoff)).toBe(true);
    expect(handoff).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
  });


  it("reserva uma única sequência por comentário com espera, avanço e passagem para a equipe", async () => {
    const sql = getSql(), c=credentials("zernio");
    const custom: InstagramRuleSettings = {...settings,postId:"977",continuation:null,steps:[
      {type:"wait",keywords:["sim"]},{type:"message",text:"Olá {{primeiro_nome}}"},
      {type:"wait",keywords:["pronto"]},{type:"move",toStageId:advance},{type:"human"}
    ]};
    await sql`insert into instagram_automation (organization_id,connection_key,post_id,name,settings,active_since)
      values (${org},${instagramConnectionKey(c)},${custom.postId},${custom.name},${JSON.stringify(custom)}::text::jsonb,now()-interval '1 minute')`;
    await processInstagramComment(c,{id:"seq",postId:"977",personId:"seq-actor",name:"Ana",text:"eu quero",at:new Date(),eligible:true});
    const send=vi.fn(async()=>true), handoff=vi.fn(async()=>{});
    const answer=(id:string,text:string)=>continueInstagramAutomation(c,{id,text,personId:"seq-actor",name:"Ana",at:new Date(Date.now()+1000)},send,handoff);
    expect(await answer("seq-no","outra")).toBe(true);
    await Promise.all([answer("seq-y","sim"),answer("seq-y","sim")]);
    expect(send).toHaveBeenCalledExactlyOnceWith("Olá Ana");
    expect(await answer("seq-z","pronto")).toBe(true);
    expect(handoff).toHaveBeenCalledTimes(1);
    expect((await sql`select funnel_result from instagram_automation_event where organization_id=${org} and external_id='seq-z'`)[0]?.funnel_result).toBe("moved");
    expect(await answer("seq-after","pronto")).toBe(false);
  });

  it("encerra a sequência quando a equipe intervém entre envios e não aciona a IA pausada", async () => {
    const sql=getSql(), c=credentials("zernio"), conversation=randomUUID();
    const custom:InstagramRuleSettings={...settings,postId:"985",continuation:null,steps:[
      {type:"message",text:"Primeira"},{type:"message",text:"Segunda"},{type:"agent"}]};
    await sql`insert into instagram_automation (organization_id,connection_key,post_id,name,settings,active_since)
      values (${org},${instagramConnectionKey(c)},${custom.postId},${custom.name},${JSON.stringify(custom)}::text::jsonb,now()-interval '1 minute')`;
    await processInstagramComment(c,{id:"pause",postId:"985",personId:"pause-actor",name:"Ana",text:"eu quero",at:new Date(),eligible:true});
    await sql`insert into conversation (id,organization_id,contact_id,channel,ai_enabled) select ${conversation},${org},id,'instagram',true from contact where organization_id=${org} and wa_identity='ig:pause-actor'`;
    const send=vi.fn(async()=>{await sql`update conversation set ai_enabled=false,handoff_at=now() where organization_id=${org} and id=${conversation}`});
    const consumed=await continueInstagramAutomation(c,{id:"pause-a",text:"sim",personId:"pause-actor",name:"Ana",at:new Date(Date.now()+1000)},send,undefined,conversation);
    expect(consumed).toBe(true);
    expect(send).toHaveBeenCalledExactlyOnceWith("Primeira");
    expect((await sql`select post_id from instagram_automation_event where organization_id=${org} and external_id='pause-a'`)[0]?.post_id).toBe("985");
  });
});
