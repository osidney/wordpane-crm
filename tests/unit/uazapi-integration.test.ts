import {defaultSync} from "@/lib/uaz-sync";
import {saveSync, syncOptions, syncGrants, revokeSync} from "@/server/uazapi/sync";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi, describe } from "vitest";
import { eq, and } from "drizzle-orm";
import { POST as startConversation } from "@/app/api/contacts/[id]/start-conversation/route";
const current = vi.hoisted(() => ({
  organizationId: "",
  userId: "qa",
  role: "owner",
}));
vi.mock("@/lib/auth/session", async (original) => ({
  ...(await original<typeof import("@/lib/auth/session")>()),
  requireSession: async () => current,
}));
import { observedGroupNames } from "@/server/uazapi/group-participants";
import { getDb, getSql, schema } from "@/lib/db";
import { configureUazGroups, configureUaz, listUazAccounts, removeUaz, verifyUaz } from "@/server/uazapi/settings";
import { POST as hook } from "@/app/api/webhooks/uazapi/[organizationId]/route";
import {
  sendText,
  sendMediaMessage,
  sendUazInteractive,
} from "@/server/inbox/send";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { extraInboxEnabled } from "@/server/zernio/module";
import { buscarMensajes } from "@/server/inbox/buscar-mensajes";
import { listConversations, listMessages } from "@/server/inbox/queries";
import { ensureAssetAvailable, leerAdjunto } from "@/server/whatsapp/media";

describe.skipIf(process.env.UAZAPI_DATABASE_QA !== "1")(
  "Uazapi em Postgres local com provedor simulado",
  () => {
    const org = "qa-uaz-" + randomUUID(),
      instance = "instance-" + randomUUID();
    const token = "test-instance-token";
    let dir = "";
    const secondToken = "second-test-instance";
    const registeredHooks = new Map<string, {id:string;url:string}[]>();
    const filters = new Map<string, string[]>();
    const outbound: { auth: string; path: string; body: Record<string, unknown> }[] = [];
    const webhook = async (event: Record<string, unknown>, auth = token, key = "principal") => {
      const req = new Request("http://localhost/api/webhooks/uazapi/" + org + "?account=" + key, {
        method: "POST",
        body: JSON.stringify({ EventType: "messages", token: auth, ...event }),
      });
      return hook(req, { params: Promise.resolve({ organizationId: org }) });
    };
    beforeAll(async () => {
      if (
        !["127.0.0.1", "localhost", "[::1]"].includes(
          new URL(process.env.DATABASE_URL!).hostname,
        )
      )
        throw new Error("Este teste usa apenas Postgres local.");
      dir = await mkdtemp(join(tmpdir(), "wordpanecrm-uaz-"));
      vi.stubEnv("MEDIA_DIR", dir);
      vi.stubEnv("UAZAPI_ENABLED", "true");
      vi.stubEnv("BRAIN_DISPATCH_URL", "");
      vi.stubEnv("BOT_API_KEY", "");
      await getDb()
        .insert(schema.organization)
        .values({ id: org, name: "Uazapi QA", slug: org });
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, options: RequestInit) => {
          expect(new URL(url).origin).toBe("https://mock.uazapi.com");
          const auth = (options.headers as Record<string, string>).token ?? "";
          expect([token, secondToken]).toContain(auth);
          const path = new URL(url).pathname;
          const body =
            typeof options.body === "string" ? JSON.parse(options.body) : {};
          if (path === "/instance/status")
            return Response.json({
              instance: { id: auth === token ? instance : "second-instance", name: auth === token ? "Loja" : "Filial", status: "connected" },
              status: { connected: true },
            });
          if (path === "/webhook") {
            const configured = registeredHooks.get(auth) ?? [];
            if (options.method === "GET") return Response.json(configured.length ? configured : null);
            if (body.action === "add") {
              configured.push({ id: randomUUID(), url: body.url });
            } else if (body.action === "update") {
              expect(configured.find(hook => hook.id === body.id)?.url).toBe(body.url);
            } else if (body.action === "delete") {
              registeredHooks.set(auth, configured.filter(hook => hook.id !== body.id));
              return Response.json({});
            }
            filters.set(auth, body.excludeMessages);
            registeredHooks.set(auth, configured);
            return Response.json(configured);
          }
          if (path === "/group/info") {
            expect(body).toEqual({ groupjid: "120363000000001@g.us" });
            return Response.json({
              JID: body.groupjid,
              Participants: [{ JID: "259205722321028@lid", PhoneNumber: "5511977777777@s.whatsapp.net" }],
              participant_profiles: [{ lid: "259205722321028@lid", display_name: "Pessoa de teste" }],
            });
          }
          if (path === "/message/download")
            return Response.json({
              mimetype: "image/png",
              base64Data: Buffer.from("sample-image").toString("base64"),
            });
          if (path.startsWith("/send/")) {
            outbound.push({ auth, path, body });
            return Response.json({
              messageid: "OUT" + outbound.length,
              id: "internal" + outbound.length,
            });
          }
          throw new Error("Chamada externa não programada");
        }),
      );
    });
    afterAll(async () => {
      try {
        if (dir) {
          await getDb()
            .delete(schema.organization)
            .where(eq(schema.organization.id, org));
          await rm(dir, { recursive: true, force: true });
        }
      } finally {
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
        await getSql().end();
      }
    });
    it("valida a origem, persiste e deduplica eventos, envia texto, arquivo e interativos e concilia recibo antecipado", async () => {
      await configureUaz(org, "https://mock.uazapi.com", token);
      expect(registeredHooks.get(token)).toHaveLength(1);
      await verifyUaz(org, false);
      expect(registeredHooks.get(token)).toHaveLength(1);
      const input = {
        id: "local-in",
        messageid: "IN",
        chatid: "5511999999999@s.whatsapp.net",
        senderName: "Teste",
        fromMe: false,
        messageType: "ImageMessage",
        text: "Uma imagem",
        messageTimestamp: Date.now() - 3 * 86400000,
        content: { mimetype: "image/png", caption: "Uma imagem" },
      };
      expect((await webhook({ message: input }, "incorrect")).status).toBe(401);
      expect((await webhook({ message: input })).status).toBe(204);
      expect((await webhook({ message: input })).status).toBe(204);
      const [conv] = await listConversations(org);
      expect(conv?.composer.uazapi).toBe(true);
      expect(conv?.windowOpen).toBe(true);
      const rows = await getDb()
        .select()
        .from(schema.message)
        .where(eq(schema.message.organizationId, org));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.text).toBe("Uma imagem");
      const asset = await ensureAssetAvailable(org, rows[0]!.mediaAssetId!);
      expect(asset?.fetchStatus).toBe("available");
      expect((await leerAdjunto(org, asset!))?.data.toString()).toBe(
        "sample-image",
      );
      const receipt = (state: string) =>
        webhook({
          EventType: "messages_update",
          state,
          event: { MessageIDs: ["OUT1"], IsGroup: false },
        });
      await receipt("Read");
      await sendText({
        organizationId: org,
        conversationId: conv!.id,
        text: "Olá",
        replyToMessageId: rows[0]!.id,
      });
      await receipt("Delivered");
      const [first] = await getDb()
        .select()
        .from(schema.message)
        .where(
          and(
            eq(schema.message.organizationId, org),
            eq(schema.message.waMessageId, "uaz:" + org + ":OUT1"),
          ),
        );
      expect(first?.status).toBe("read");
      expect(outbound[0]).toMatchObject({
        path: "/send/text",
        body: { number: "5511999999999", text: "Olá", replyid: "IN" },
      });
      await sendMediaMessage({
        organizationId: org,
        conversationId: conv!.id,
        file: {
          mimeType: "image/png",
          data: Buffer.from("out-image"),
          fileName: "amostra.png",
        },
      });
      expect(outbound[1]).toMatchObject({
        path: "/send/media",
        body: {
          mimetype: "image/png",
          type: "image",
          file: Buffer.from("out-image").toString("base64"),
        },
      });
      const btn = { id: "sim", text: "Aceitar", type: "REPLY" as const };
      await sendUazInteractive(org, conv!.id, {
        type: "buttons",
        text: "Oferta",
        buttons: [btn],
      });
      const card = {
        image: "https://example.com/p.jpg",
        text: "Plano A",
        buttons: [btn],
      };
      await sendUazInteractive(org, conv!.id, {
        type: "carousel",
        text: "Planos",
        cards: [card, { ...card, text: "Plano B" }],
      });
      expect(outbound.slice(2).map((x) => x.path)).toEqual([
        "/send/menu",
        "/send/carousel",
      ]);
      expect(
        (
          await webhook({
            message: {
              ...input,
              id: "echo",
              messageid: "OUT1",
              fromMe: true,
              wasSentByApi: true,
            },
          })
        ).status,
      ).toBe(204);
      expect(
        await getDb()
          .select({ id: schema.message.id })
          .from(schema.message)
          .where(eq(schema.message.organizationId, org)),
      ).toHaveLength(5);
      // O provedor recebe o PDF, mas a resposta HTTP se perde.
      const pdf = {
        organizationId: org, conversationId: conv!.id,
        file: { mimeType: "application/pdf", fileName: "proposta.pdf", data: Buffer.alloc(6.5 * 1024 * 1024) },
      };
      const lost = vi.fn(async (_url: unknown, _options?: RequestInit): Promise<Response> => {
        throw new DOMException("Timeout", "TimeoutError");
      });
      vi.mocked(fetch).mockImplementationOnce(lost).mockResolvedValueOnce(Response.json({ messages: [] }));
      await expect(sendMediaMessage(pdf)).rejects.toMatchObject({ messageId: expect.any(String), deliveryUnconfirmed: true });
      expect(lost).toHaveBeenCalledTimes(1);
      const documents = await getDb().select().from(schema.message).where(and(
        eq(schema.message.organizationId, org), eq(schema.message.type, "document"),
      ));
      expect(documents).toMatchObject([{ status: "pending", waMessageId: null, error: expect.any(String) }]);
      const localId = documents[0]!.id;
      const readStatus = async (id: string) => (await getDb().select().from(schema.message)
        .where(eq(schema.message.id, id)))[0];
      const tracking = { track_source: "wordpane_crm", track_id: localId };
      expect(JSON.parse(String(lost.mock.calls[0]![1]?.body))).toMatchObject(tracking);
      const delivered = { ...tracking, fromMe: true, wasSentByApi: true, status: "Delivered", messageid: "PDF1" };
      const update = () => webhook({ EventType: "messages_update", state: "Delivered", event: { MessageIDs: ["PDF1"] } });
      const { bindMedia } = await import("@/server/uazapi/tracked-media");
      await bindMedia(org, "outra", localId, "uaz:" + org + "~outra:PDF1", "read");
      expect((await readStatus(localId))?.waMessageId).toBeNull();
      vi.mocked(fetch).mockResolvedValueOnce(Response.json({ messages: [{ ...delivered, messageid: "OUTRO" }] }));
      await update();
      expect((await readStatus(localId))?.waMessageId).toBeNull();
      vi.mocked(fetch).mockResolvedValueOnce(Response.json({ messages: [delivered] }));
      await update();
      await update();
      expect(await readStatus(localId)).toMatchObject({ status: "delivered", error: null, waMessageId: "uaz:" + org + ":PDF1" });

      // O eco identificado chega antes da resposta HTTP, que acaba se perdendo.
      vi.mocked(fetch).mockImplementationOnce(async (_, options) => {
        const body = JSON.parse(String(options?.body));
        await webhook({ message: { ...input, ...delivered, messageType: "DocumentMessage",
          track_id: body.track_id, messageid: "PDF2", status: "Read" } });
        throw new DOMException("Timeout", "TimeoutError");
      }).mockResolvedValueOnce(Response.json({ messages: [] }));
      const early = await sendMediaMessage(pdf);
      expect(await readStatus(early.messageId)).toMatchObject({ status: "read", error: null, waMessageId: "uaz:" + org + ":PDF2" });

      // A consulta por rastreio recupera um envio sem eco ou resposta HTTP.
      vi.mocked(fetch).mockImplementationOnce(lost).mockImplementationOnce(async (url, opts) => {
        if (!String(url).endsWith("/message/find")) throw new Error("Esperava consulta");
        const query = JSON.parse(String(opts?.body));
        return Response.json({ messages: [{ ...delivered, messageid: "PDF3", track_id: query.track_id }] });
      });
      const recovered = await sendMediaMessage(pdf);
      expect(await readStatus(recovered.messageId)).toMatchObject({ status: "delivered", error: null, waMessageId: "uaz:" + org + ":PDF3" });
      expect(lost).toHaveBeenCalledTimes(2);
      vi.mocked(fetch).mockResolvedValueOnce(Response.json({ status: "failed" }));
      await expect(sendMediaMessage(pdf)).rejects.toMatchObject({ providerRejectionStatus: 422 });
      const rejected = await getDb().select().from(schema.message).where(and(
        eq(schema.message.organizationId, org), eq(schema.message.type, "document"), eq(schema.message.status, "failed"),
      ));
      expect(rejected).toHaveLength(1);
      const importedId = "ct_" + randomUUID();
      await getDb()
        .insert(schema.contact)
        .values({
          id: importedId,
          organizationId: org,
          name: "Contato importado",
          phone: "5511988888888",
          waIdentity: "5511988888888",
        });
      current.organizationId = org;
      const started = await startConversation(
        new Request(
          "http://localhost/api/contacts/" + importedId + "/start-conversation",
          {
            method: "POST",
            body: JSON.stringify({ text: "Primeiro contato" }),
          },
        ),
        { params: Promise.resolve({ id: importedId }) },
      );
      expect(started.status).toBe(200);
      expect(outbound.at(-1)).toMatchObject({
        path: "/send/text",
        body: { number: "5511988888888", text: "Primeiro contato" },
      });
      await removeUaz(org);
      expect((await webhook({ message: input })).status).toBe(401);
    });
    it("separa contatos, ofertas e respostas de um cliente que escreve para dois números", async () => {
      const base = "https://mock.uazapi.com";
      await configureUaz(org, base, token);
      await configureUaz(org, base, secondToken);
      await expect(configureUaz(org,base,secondToken,undefined,"principal")).rejects.toMatchObject({status:409});
      const secondary = (await listUazAccounts(org)).find(a => a.name === "Filial")!;
      await getDb().insert(schema.pipelineStage).values({id: randomUUID(), organizationId: org, name: "Entrada", position: 0});
      const number = "5511977777777";
      const message = { id: "shared", messageid: "shared", chatid: number + "@s.whatsapp.net", senderName: "Mesmo cliente", fromMe: false, messageType: "Conversation", text: "Oi", messageTimestamp: Date.now() };
      expect((await webhook({message}, token, secondary.key)).status).toBe(401);
      for (const [auth, key] of [[secondToken, secondary.key], [token, "principal"]]) {
        expect((await webhook({message}, auth, key)).status).toBe(204);
      }
      const conversations = (await listConversations(org)).filter(c => c.contact.phone === number);
      expect(conversations).toHaveLength(2);
      const ids = conversations.map(c => c.contact.id);
      expect(new Set(ids).size).toBe(2);
      const leads = await getDb().select().from(schema.lead).where(eq(schema.lead.organizationId, org));
      expect(leads.filter(l => ids.includes(l.contactId))).toHaveLength(2);
      for (const c of conversations) {
        await sendUazInteractive(org, c.id, {type:"buttons",text:"Sua cobrança", buttons:[{type:"URL",text:"Abrir cobrança",id:"https://example.com/pagamento"}]});
        expect(outbound.at(-1)).toMatchObject({auth:c.accountName === "Filial" ? secondToken : token, body:{number}});
      }
      await removeUaz(org, secondary.key);
      expect((await webhook({message}, secondToken, secondary.key)).status).toBe(401);
      expect((await webhook({message})).status).toBe(204);
      await configureUaz(org, base, secondToken);
      expect((await listUazAccounts(org)).find(a => a.name === "Filial")?.key).toBe(secondary.key);
      expect((await webhook({message}, secondToken, secondary.key)).status).toBe(204);
      expect((await listConversations(org)).filter(c => ids.includes(c.contact.id))).toHaveLength(2);
    });
    it("atende grupos somente na conexão habilitada e guarda o histórico ao desligar", async () => {
      const secondary = (await listUazAccounts(org)).find(a => a.name === "Filial")!;
      const message = {
        messageid: "GROUP-IN",
        chatid: "120363000000001@g.us",
        senderName: "Pessoa de teste",
        sender_pn: "5511977777777@s.whatsapp.net",
        sender_lid: "259205722321028@lid",
        fromMe: false,
        messageType: "Conversation",
        text: "Mensagem exclusiva de grupo",
        messageTimestamp: Date.now(),
      };
      const event = { message, chat: { name: "Grupo de teste" } };
      await webhook(event);
      expect((await listConversations(org)).some(c => c.group)).toBe(false);

      await configureUazGroups(org, "principal", true);
      expect(filters.get(token)).toEqual([]);
      await verifyUaz(org, false);
      expect(filters.get(token)).toEqual([]);
      expect(filters.get(secondToken)).toEqual(["isGroupYes"]);
      await webhook(event, secondToken, secondary.key);
      expect((await listConversations(org)).some(c => c.group)).toBe(false);

      await webhook(event);
      await webhook(event);
      const group = (await listConversations(org)).find(c => c.group)!;
      expect(group).toMatchObject({ contact: { name: "Grupo de teste", phone: null }, aiEnabled: false, feedbackAvailable: false });
      const rows = await listMessages(org, group.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.message).toMatchObject({ groupSenderName: "Pessoa de teste", groupSenderIds: ["5511977777777@s.whatsapp.net", "259205722321028@lid"] });
      expect(await observedGroupNames(org, group.id)).toContainEqual({ id: "259205722321028@lid", name: "Pessoa de teste" });
      expect(await getDb().select().from(schema.lead).where(eq(schema.lead.contactId, group.contact.id))).toHaveLength(0);

      await sendText({ organizationId: org, conversationId: group.id, text: "Valeu @Pessoa de teste!", groupMentions: [
        { id: "5511977777777@s.whatsapp.net", label: "Pessoa de teste" },
      ] });
      expect(outbound.at(-1)?.body).toMatchObject({ text: "Valeu @5511977777777!", mentions: "5511977777777" });
      expect((await listMessages(org, group.id)).at(-1)?.message.text).toBe("Valeu @Pessoa de teste!");
      await expect(sendText({ organizationId: org, conversationId: group.id, text: "Valeu @Outro!",
        groupMentions: [{ id: "5511923456789@s.whatsapp.net", label: "Outro" }],
      })).rejects.toMatchObject({code: "invalid_group_mentions"});
      expect(outbound.at(-1)).toMatchObject({ auth: token, path: "/send/text", body: { number: message.chatid } });
      await expect(sendText({ organizationId: org, conversationId: group.id, text: "Automação", automated: true })).rejects.toThrow();

      await configureUazGroups(org, "principal", false);
      expect(filters.get(token)).toEqual(["isGroupYes"]);
      expect((await listConversations(org)).some(c => c.group)).toBe(false);
      expect(await buscarMensajes(org, "exclusiva de grupo")).toHaveLength(0);
      await expect(sendText({ organizationId: org, conversationId: group.id, text: "Bloqueada" })).rejects.toThrow();
      await configureUazGroups(org, "principal", true);
      expect(await listMessages(org, group.id)).toHaveLength(2);
    });

    it("mantém conversas privadas até o comando do aparelho e impede reativação por replay",async()=>{
      const key="principal";
      const policy={...defaultSync,mode:"selective" as const};
      await expect(saveSync(org,key,policy)).rejects.toMatchObject({status:409});
      const stageId=randomUUID();
      await getDb().insert(schema.pipelineStage).values({id:stageId,organizationId:org,name:"Indicação",position:10});
      await expect(saveSync(org,key,{...policy,assigneeId:"unknown"},true)).rejects.toMatchObject({status:422});
      expect(filters.get(token)).toEqual([]);
      vi.mocked(fetch).mockResolvedValueOnce(new Response(null,{status:503}));
      await expect(saveSync(org,key,{...policy,stageId},true)).rejects.toThrow();
      expect((await listUazAccounts(org)).find(a=>a.key===key)).toMatchObject({groupsEnabled:true,mode:"full"});
      await saveSync(org,key,{...policy,stageId},true);
      expect(filters.get(token)).toEqual(["isGroupYes"]);
      expect((await listUazAccounts(org)).find(a=>a.key===key)).toMatchObject({groupsEnabled:false,mode:"selective"});
      expect((await syncOptions(org,key)).policy.stageId).toBe(stageId);
      const number="5511983342233";
      const now=Date.now()+10000;
      const msg=(offset:number,text:string,extra:object={})=>({message:{messageid:"select-"+offset,
        chatid:number+"@s.whatsapp.net",messageType:"Conversation",fromMe:true,wasSentByApi:false,
        messageTimestamp:now+offset,text,...extra}});
      const contacts=()=>getSql()`select id from contact where organization_id=${org} and phone=${number}`;
      await webhook(msg(1,"privada"));
      await webhook(msg(2,policy.start,{fromMe:false}));
      await webhook(msg(3,policy.start,{wasSentByApi:true}));
      await webhook(msg(4,policy.start,{messageType:"ImageMessage"}));
      expect(await contacts()).toHaveLength(0);
      await Promise.all([webhook(msg(6,policy.start)),webhook(msg(6,policy.start))]);
      expect(await contacts()).toHaveLength(1);
      const opts=await syncOptions(org,key);
      expect(opts.grantCount).toBe(1);
      expect(opts).not.toHaveProperty("grants");
      const page=await syncGrants(org,key,"(11) 98334-2233",4);
      expect(page).toMatchObject({total:1,found:1,page:1,pages:1});
      expect(await syncGrants(org,key,"inexistente",1)).toMatchObject({total:1,found:0,items:[]});
      const id=page.items[0]!.id;
      const [chat]=await getSql()`select id,ai_enabled from conversation where organization_id=${org} and contact_id=${id}`;
      expect(chat!.ai_enabled).toBe(false);
      expect(await getSql()`select stage_id from lead where organization_id=${org} and contact_id=${id}`).toEqual([{stage_id:stageId}]);
      expect(await getSql()`select 1 from funnel_notice where organization_id=${org} and lead_id in (select id from lead where contact_id=${id})`).toHaveLength(1);
      await webhook(msg(5,"antiga",{fromMe:false}));
      await webhook(msg(7,"pedido",{fromMe:false}));
      await webhook(msg(8,"resposta"));
      await webhook(msg(9,policy.stop));
      await webhook(msg(6,policy.start));
      await webhook(msg(10,"privada novamente",{fromMe:false}));
      await expect(sendText({organizationId:org,conversationId:chat!.id,text:"teste"})).rejects.toThrow("liberada");
      expect((await listMessages(org,chat!.id)).map(r=>r.message.text).sort()).toEqual(["pedido","resposta"]);
      expect((await syncOptions(org,key)).grantCount).toBe(0);
      await webhook(msg(11,policy.start));
      await revokeSync(org,key,id);
      expect((await syncOptions(org,key)).grantCount).toBe(0);
      await saveSync(org,key,{...policy,mode:"registered"});
      await webhook(msg(12,"cadastrado",{fromMe:false}));
      await webhook(msg(13,"desconhecido",{fromMe:false,chatid:"5511983342211@s.whatsapp.net"}));
      expect(await getSql()`select id from contact where organization_id=${org} and phone='5511983342211'`).toHaveLength(0);
      expect(await listMessages(org,chat!.id)).toHaveLength(3);
    });

    it("pagina por conta e ajusta a última página após uma pausa", async () => {
      const key = "principal";
      await saveSync(org, key, {...defaultSync,mode:"selective"});
      const pg = getSql();
      await pg`with people as (
        insert into contact(id, organization_id, name, wa_identity)
        select gen_random_uuid()::text, ${org}, 'Pessoa ' || n, 'qa-' || n from generate_series(1,11) n
        returning id, wa_identity
      ) insert into uaz_sync_grant(organization_id,account_key,identity,contact_id,changed_at)
        select ${org},${key},wa_identity,id,1 from people`;
      const second = await syncGrants(org,key,"pessoa",2);
      expect(second).toMatchObject({total:11,found:11,page:2,pages:2});
      expect(second.items).toHaveLength(1);
      await revokeSync(org,key,second.items[0]!.id);
      const last = await syncGrants(org,key,"",2);
      expect(last).toMatchObject({total:10,page:1,pages:1});
      expect(last.items).toHaveLength(10);
      expect((await syncGrants(org,"outra","",1)).items).toHaveLength(0);
    });

    it("habilita o Zernio por organização sem depender das variáveis de implantação", async () => {
      vi.stubEnv("ZERNIO_INBOX", "off");
      const other = org + "-uninstalled";
      expect(await extraInboxEnabled(org)).toBe(false);
      await getSql()`insert into settings_module (organization_id,module) values (${org},'zernio')`;
      try {
        expect(await extraInboxEnabled(org)).toBe(true);
        expect(await extraInboxEnabled(other)).toBe(false);
        expect([...await enabledChannelsForOrg(org)]).toEqual(expect.arrayContaining(["whatsapp", "instagram", "messenger", "tiktok"]));
      } finally {
        await getSql()`delete from settings_module where organization_id=${org} and module='zernio'`;
      }
      expect(await extraInboxEnabled(org)).toBe(false);
      vi.stubEnv("ZERNIO_INBOX", "on");
      expect(await extraInboxEnabled(org)).toBe(true);
    });
  },
);
