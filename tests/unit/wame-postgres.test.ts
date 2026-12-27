import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { expect, it, vi } from "vitest";
import { WAME_CHANNELS } from "@/lib/wame";

// WAME_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/wame-postgres.test.ts
// Banco vazio e efêmero. Sem volumes do usuário, sem chaves reais e sem envio pela rede.
const callbacks = vi.hoisted(() => [] as Array<() => Promise<void>>);
vi.mock("next/server", async orig => ({
  ...(await orig<typeof import("next/server")>()),
  after: (callback: () => Promise<void>) => callbacks.push(callback),
}));

it.runIf(process.env.WAME_TEST_POSTGRES === "1")("integra os quatro canais com o PostgreSQL e o transporte simulado", async () => {
  const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();
  const password = randomBytes(24).toString("hex");
  const key = randomBytes(24).toString("hex");
  const peer = "5511999991010";
  const outbound: Record<string, string>[] = [];
  const observed: string[] = [];
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit) => {
    if (String(url) !== "https://server.wame.api.br/" + key + "/message/text" || init.method !== "POST") {
      throw new Error("O simulador recusou uma requisição inesperada.");
    }
    outbound.push(JSON.parse(String(init.body)));
    return Response.json({ status: 200, data: { key: { id: "reply-1", fromMe: true }, status: "PENDING" } });
  });

  const container = docker("run", "--pull=never", "-d", "--rm", "--tmpfs", "/var/lib/postgresql/data",
    "-p", "127.0.0.1::5432", "-e", "POSTGRES_DB=wame_test", "-e", "POSTGRES_PASSWORD=" + password,
    "postgres:16-alpine");
  let close: (() => Promise<void>) | undefined;
  let stopDispatch: (() => void) | undefined;
  try {
    const binding = docker("port", container, "5432/tcp");
    expect(binding).toMatch(/^127\.0\.0\.1:\d+$/);
    const url = "postgresql://postgres:" + password + "@" + binding + "/wame_test";
    vi.stubEnv("WAME_ENABLED", undefined);
    for (const [name, value] of Object.entries({
      DATABASE_URL: url, BETTER_AUTH_SECRET: randomBytes(24).toString("hex"),
      APP_BASE_URL: "http://127.0.0.1:3220", ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      META_WEBHOOK_VERIFY_TOKEN: randomBytes(16).toString("hex"), CHANNELS: "whatsapp",
      WORDPANE_LOCAL_SIMULATOR: "0", PWA_PUSH: "off", NATIVE_PUSH: "off",
      BRAIN_DISPATCH_URL: "https://brain.invalid/dispatch", BOT_API_KEY: randomBytes(24).toString("hex"),
      AGENT_COALESCE_MS: "120000",
    })) vi.stubEnv(name, value);
    for (let attempt = 0; ; attempt++) {
      try {
        docker("exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "wame_test");
        break;
      } catch (err) {
        if (attempt > 40) throw err;
        await wait(250);
      }
    }
    const { getEnv } = await import("@/lib/env");
    expect(getEnv().DATABASE_URL).toBe(url);
    expect("__wordpanecrmSql" in globalThis).toBe(false);
    const { getDb, getSql } = await import("@/lib/db");
    const sql = getSql();
    close = () => sql.end({ timeout: 2 });
    await migrate(getDb(), { migrationsFolder: "./drizzle" });

    const { onUserCreated } = await import("@/server/auth/on-signup");
    const { addWameInstance, getWamePrivateConfig, setWameChannels, listWameInstances } = await import("@/server/wame/settings");
    const { subscribe } = await import("@/server/events/bus");
    stopDispatch = (await import("@/server/dispatch/worker")).detenerWorker;
    const { POST } = await import("@/app/api/webhooks/wame/[token]/route");
    const { sendText } = await import("@/server/inbox/send");
    await sql`insert into "user"(id, name, email) values ('tester', 'Teste', 'wame@example.test')`;
    await onUserCreated("tester", "Teste");
    const [organization] = await sql<{ id: string }[]>`select id from organization`;
    const org = organization!.id;
    await sql`update agent_profile set enabled=true where organization_id=${org}`;
    const unsubscribe = subscribe(org, e => observed.push(e.type));
    expect(await addWameInstance(org, "Loja Teste", key, {
      ok: true, connected: true, blocked: false, webhook: "enabled",
    })).toBe(true);
    const account = (await listWameInstances(org))[0]!;
    expect(account.enabledChannels).toEqual([]);
    const { token } = (await getWamePrivateConfig(org, account.id))!;

    const timestamp = String(Math.floor(Date.now() / 1000));
    const webhook = async (provider: string, value: object, official = true) => {
      const body = { object: "wame", instance: key, official, provider, entry: [{
        id: "wame." + Buffer.from(key).toString("base64url"), changes: [{ field: "messages", value: {
          messaging_product: provider, metadata: { phone_number_id: key }, ...value,
        } }],
      }] };
      const req = new Request("https://example.test/webhook", { method: "POST", body: JSON.stringify(body) });
      const response = await POST(req, { params: Promise.resolve({ token }) });
      for (const work of callbacks.splice(0)) await work();
      return response.status;
    };

    const msg = { id: "same-id", type: "text", from: peer, timestamp, text: { body: "Olá!" } };
    for (const channel of WAME_CHANNELS) {
      expect(await webhook(channel, { messages: [msg] })).toBe(403);
    }
    expect(await setWameChannels(org, account.id, [...WAME_CHANNELS])).toBe(true);
    expect(await webhook("whatsapp", { messages: [msg] }, false)).toBe(403);
    for (const channel of WAME_CHANNELS) {
      const value = { contacts: [{ wa_id: peer, profile: { name: "Maria" } }], messages: [msg] };
      expect(await webhook(channel, value)).toBe(200);
      expect(await webhook(channel, value)).toBe(200);
      expect(await webhook(channel, { messages: [{ ...msg, from_me: true }] })).toBe(200);
    }
    stopDispatch();
    const dispatches = await sql`select d.conversation_id from dispatch d join message m
      on m.conversation_id=d.conversation_id and d.message_ids=jsonb_build_array(m.id)
      where d.organization_id=${org} and d.status='pendiente' and m.direction='in'`;
    expect(dispatches).toHaveLength(4);
    const events = await sql`select status, payload from webhook_event`;
    expect(events.map(e => e.status)).toEqual(WAME_CHANNELS.map(() => "procesado"));
    expect(JSON.stringify(events)).not.toContain(key);
    expect(JSON.stringify(events)).not.toContain(token);
    const conversations = await sql`select c.id, c.channel, p.wa_identity, p.name, c.unread_count, c.last_inbound_at,
      crm_contact_connection(p.channel,p.wa_identity) connection
      from conversation c join contact p on p.id=c.contact_id join lead l on l.contact_id=p.id
      where c.organization_id=${org}`;
    expect(conversations).toHaveLength(4);
    const { listConversations } = await import("@/server/inbox/queries");
    const { accounts } = await import("@/server/ai/team-store");
    const { canReadConversation, readCrmAccess } = await import("@/server/access/scope");
    const { saveConnectionAccess } = await import("@/server/channels/connection-access");
    const all = await listConversations(org);
    expect(all).toHaveLength(4);
    expect(all.every(chat => chat.composer.wame && !chat.composer.media &&
      chat.accountName === "WAME · Loja Teste" && chat.windowOpen)).toBe(true);
    const routing = await accounts(org);
    expect(routing.filter(item => item.allowed).map(item => item.key).sort())
      .toEqual(WAME_CHANNELS.map(channel => channel + ":wame-" + account.id).sort());
    await sql`insert into "user"(id, name, email) values ('attendant', 'Atendimento', 'operator@example.test')`;
    await sql`insert into member(id, organization_id, user_id, role) values ('operator', ${org}, 'attendant', 'member')`;
    const allowed = { key: "telegram:wame-" + account.id, restricted: true, memberIds: [] as string[] };
    expect(await saveConnectionAccess(org, allowed)).toBe(true);
    const viewer = { organizationId: org, role: "member", userId: "attendant", access: await readCrmAccess(org, "attendant") };
    const telegram = all.find(chat => chat.channel === "telegram")!;
    expect(await canReadConversation(viewer, telegram.id)).toBe(false);
    const visible = await listConversations(org, undefined, new Date(), undefined, viewer);
    expect(visible).toHaveLength(3);
    expect(visible.some(chat => chat.id === telegram.id)).toBe(false);
    expect(await saveConnectionAccess(org, { ...allowed, memberIds: ["operator"] })).toBe(true);
    expect(await canReadConversation(viewer, telegram.id)).toBe(true);
    expect(observed.filter(type => type === "message.new")).toHaveLength(4);
    for (const channel of WAME_CHANNELS) {
      const row = conversations.find(c => c.channel === channel)!;
      const prefix = "wame:" + account.id + ":" + channel + ":";
      expect(row).toMatchObject({ name: "Maria", unread_count: 1, wa_identity: prefix + peer,
        connection: channel + ":wame-" + account.id });
      expect(row.last_inbound_at).toBeTruthy();
      await sendText({ organizationId: org, conversationId: row.id, text: "Bom dia!", aiGenerated: channel === "telegram" });
      expect(outbound.at(-1)).toMatchObject({ provider: channel, to: peer, text: "Bom dia!" });
      for (const status of ["delivered", "read", "delivered"]) {
        expect(await webhook(channel, { statuses: [{ id: "reply-1", timestamp, status, recipient_id: peer }] })).toBe(200);
      }
      const rows = await sql`select direction, status, wa_message_id from message where conversation_id=${row.id}
        order by direction`;
      const messagePrefix = prefix + (channel === "telegram" ? peer + "_" : "");
      expect([...rows]).toEqual([
        { direction: "in", status: "delivered", wa_message_id: messagePrefix + "same-id" },
        { direction: "out", status: "read", wa_message_id: messagePrefix + "reply-1" },
      ]);
    }
    expect(observed.filter(type => type === "message.status")).toHaveLength(8);
    expect(observed.filter(type => type === "message.new")).toHaveLength(8);
    await sql`update conversation set last_inbound_at=now()-interval '25 hours' where organization_id=${org}`;
    for (const row of conversations.filter(c => c.channel !== "telegram")) {
      await expect(sendText({ organizationId: org, conversationId: row.id, text: "Janela vencida" }))
        .rejects.toMatchObject({ code: "window_closed" });
    }
    expect(await setWameChannels(org, account.id, [])).toBe(true);
    expect(await webhook("whatsapp", { messages: [msg] })).toBe(403);
    await expect(sendText({ organizationId: org, conversationId: conversations[0]!.id, text: "Desativado" }))
      .rejects.toThrow();
    expect(outbound).toHaveLength(4);
    await sql`update agent_profile set enabled=false where organization_id=${org}`;
    expect(await setWameChannels(org, account.id, [...WAME_CHANNELS])).toBe(true);
    for (const channel of WAME_CHANNELS) {
      // Mesma entrega na fila e mesmo ID externo em um envelope diferente.
      expect(await webhook(channel, { contacts: [{ wa_id: peer, profile: { name: "Maria" } }], messages: [msg] })).toBe(200);
      expect(await webhook(channel, { messages: [msg] })).toBe(200);
    }
    expect((await listWameInstances(org))[0]!.lastInbound).toEqual({});
    expect(observed.filter(type => type === "message.new")).toHaveLength(8);
    for (const channel of WAME_CHANNELS) {
      expect(await webhook(channel, { messages: [{ ...msg, id: "novo" }] })).toBe(200);
      const [account] = await listWameInstances(org);
      expect(Date.parse(account!.lastInbound[channel]!)).toBe(Number(timestamp) * 1000);
    }
    expect(observed.filter(type => type === "message.new")).toHaveLength(12);
    const { ingestInboundMessage } = await import("@/server/inbox/ingest");
    const { getWameAccess, removeWameInstance, resolveWameWebhook, refreshWameInstance } = await import("@/server/wame/settings");
    for (const channel of ["whatsapp", "instagram", "messenger"] as const) {
      const prefix = channel === "instagram" ? "ig" : channel === "messenger" ? "fb" : "";
      await ingestInboundMessage({
        organizationId: org, timestamp, type: "text", text: "Olá!",
        waMessageId: prefix ? prefix + "_same-id" : "same-id",
        identity: { identity: prefix ? prefix + ":" + peer : peer, profileName: "Maria",
          waUserId: null, phone: prefix ? null : peer, channel },
      });
    }
    expect(observed.filter(type => type === "message.new")).toHaveLength(12);
    expect(await getWameAccess("outra-empresa", account.id, "telegram")).toBeNull();
    expect(await setWameChannels("outra-empresa", account.id, [])).toBe(false);
    expect(await removeWameInstance("outra-empresa", account.id)).toBe(false);
    expect(await getWamePrivateConfig("outra-empresa", account.id)).toBeNull();
    const snapshot = { ok: true, blocked: false, connected: true, webhook: "enabled" } as const;
    expect(await addWameInstance(org, "Chave duplicada", key, snapshot)).toBe(false);
    expect(await refreshWameInstance(org, account.id, { ...snapshot, blocked: true })).toBe(true);
    expect(await getWameAccess(org, account.id, "telegram")).toBeNull();
    expect(await resolveWameWebhook(token)).toBeNull();
    expect(await removeWameInstance(org, account.id)).toBe(true);
    expect(await getWamePrivateConfig(org, account.id)).toBeNull();
    expect(await listWameInstances(org)).toEqual([]);
    expect(await addWameInstance(org, "Restaurada", key, snapshot)).toBe(true);
    expect((await listWameInstances(org))[0]).toMatchObject({ id: account.id, enabledChannels: [], lastInbound: {} });
    expect(await resolveWameWebhook(token)).toBeNull();
    expect((await getWamePrivateConfig(org, account.id))!.token).not.toBe(token);
    unsubscribe();
  } finally {
    stopDispatch?.();
    try { await close?.(); } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      docker("stop", "--time", "2", container);
    }
  }
}, 90000);
