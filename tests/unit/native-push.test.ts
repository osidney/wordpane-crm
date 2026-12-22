import { generateKeyPairSync } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { pushConfig, deliver } from "@/server/push/fcm";
import { allowed, preference, notifyInbox } from "@/server/push/native";
import { canReadConversation, readCrmAccess } from "@/server/access/scope";

vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: "https://crm.example.org" }),
}));
vi.mock("@/server/access/scope", () => ({
  readCrmAccess: vi.fn(),
  canReadConversation: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  getSql: () => {
    throw Error("unexpected SQL");
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("sem adesão administrativa ou chave válida não consulta dispositivos nem envia", async () => {
  vi.stubEnv("NATIVE_PUSH", "");
  expect(pushConfig()).toBeUndefined();
  vi.stubEnv("NATIVE_PUSH", "on");
  vi.stubEnv("FCM_SERVICE_ACCOUNT_JSON", "{}");
  expect(pushConfig()).toBeUndefined();
  await notifyInbox("org", "chat");
});
it("aceita apenas o dispositivo, nunca um usuário ou URL de destino", () => {
  const item = {
    enabled: true,
    platform: "ios",
    token: "x".repeat(80),
    projectId: "crm-test",
  };
  expect(preference.safeParse(item).success).toBe(true);
  expect(preference.safeParse({ ...item, userId: "other" }).success).toBe(
    false,
  );
  expect(
    preference.safeParse({ ...item, token: "https://bad.example" }).success,
  ).toBe(false);
  expect(preference.safeParse({ enabled: false }).success).toBe(true);
});
it("revalida o módulo, a conexão e a visibilidade de cada conversa", async () => {
  const person = { role: "member", user_id: "u" };
  vi.mocked(readCrmAccess).mockResolvedValue({
    memberId: "m",
    confidential: true,
    policy: {
      scope: "mine",
      triage: false,
      modules: { inbox: "none" },
      actions: [],
    },
  });
  expect(await allowed("org", "chat", person)).toBe(false);
  expect(canReadConversation).not.toHaveBeenCalled();
  vi.mocked(readCrmAccess).mockResolvedValue({
    memberId: "m",
    confidential: true,
    policy: null,
    connectionLimited: true,
  });
  vi.mocked(canReadConversation)
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  expect(await allowed("org", "chat", person)).toBe(false);
  expect(await allowed("org", "chat", person)).toBe(true);
  expect(canReadConversation).toHaveBeenCalledWith(
    expect.objectContaining({ organizationId: "org", userId: "u" }),
    "chat",
  );
});
it("OAuth compartilhado, aviso genérico e baixa apenas por UNREGISTERED", async () => {
  const { privateKey: key } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const config = {
    email: "test@example.com",
    key,
    projectId: "crm-test",
    origin: "https://crm.example.org",
  };
  const mock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ access_token: "example", expires_in: 3600 }),
    )
    .mockResolvedValueOnce(Response.json({ name: "ok" }))
    .mockResolvedValueOnce(
      Response.json(
        { error: { details: [{ errorCode: "UNREGISTERED" }] } },
        { status: 404 },
      ),
    )
    .mockResolvedValueOnce(Response.json({ error: {} }, { status: 404 }));
  vi.stubGlobal("fetch", mock);
  expect(
    await Promise.all([deliver(config, "one"), deliver(config, "two")]),
  ).toEqual(["sent", "remove"]);
  await expect(deliver(config, "three")).rejects.toThrow("FCM");
  expect(mock).toHaveBeenCalledTimes(4);
  const [url, options] = mock.mock.calls[1]!;
  expect(url).toBe(
    "https://fcm.googleapis.com/v1/projects/crm-test/messages:send",
  );
  expect(options.redirect).toBe("error");
  const { message } = JSON.parse(options.body);
  expect(message.notification).toEqual({
    title: "Nova mensagem",
    body: "Abra a caixa de entrada do CRM.",
  });
  expect(message.data).toEqual({ type: "inbox", origin: config.origin });
});
