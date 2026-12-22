import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notifyInbox, preference, pushConfig } from "@/server/push/web";

const { sql, allowed, send } = vi.hoisted(() => ({
  sql: vi.fn(),
  allowed: vi.fn(),
  send: vi.fn(),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: "https://crm.example.org" }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/crypto", () => ({ decryptSecret: (s: string) => s }));
vi.mock("@/server/push/native", () => ({ allowed }));
vi.mock("web-push", () => ({ default: { sendNotification: send } }));
const key = "B" + "A".repeat(86);
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/test",
  expirationTime: null,
  keys: { auth: "a".repeat(22), p256dh: key },
};
const row = {
  session_id: "s",
  encrypted_subscription: JSON.stringify(JSON.stringify(subscription)),
};
beforeEach(() => {
  vi.stubEnv("PWA_PUSH", "on");
  vi.stubEnv("PWA_VAPID_SUBJECT", "mailto:ops@example.org");
  vi.stubEnv("PWA_VAPID_PRIVATE_KEY", "x".repeat(43));
  vi.stubEnv("PWA_VAPID_PUBLIC_KEY", key);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
it("ignora configuração ausente ou incompleta", async () => {
  vi.stubEnv("PWA_PUSH", "");
  expect(pushConfig()).toBeUndefined();
  vi.stubEnv("PWA_PUSH", "on");
  vi.stubEnv("PWA_VAPID_PRIVATE_KEY", "");
  await notifyInbox("org", "chat");
  expect(sql).not.toHaveBeenCalled();
});
it("limita inscrições ao serviço de push, sem usuário fornecido pelo cliente", () => {
  const input = { enabled: true, subscription };
  expect(preference.safeParse(input).success).toBe(true);
  expect(preference.safeParse({ ...input, user: "another" }).success).toBe(
    false,
  );
  for (const endpoint of [
    "http://fcm.googleapis.com/a",
    "https://fcm.googleapis.com.example.org/a",
    "https://fcm.googleapis.com@localhost/a",
    "https://127.0.0.1/a",
    "https://web.push.apple.com:42/a",
  ]) {
    expect(
      preference.safeParse({
        ...input,
        subscription: { ...subscription, endpoint },
      }).success,
    ).toBe(false);
  }
});
it("entrega apenas o identificador da conversa a quem tem permissão", async () => {
  sql.mockResolvedValueOnce([row, row]);
  allowed.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await notifyInbox("org", "chat");
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    subscription,
    JSON.stringify({ type: "inbox", conversationId: "chat" }),
    expect.objectContaining({ TTL: 300 }),
  );
});
it.each([404, 410])(
  "remove apenas a inscrição expirada em %i",
  async (statusCode) => {
    sql.mockResolvedValueOnce([row]);
    allowed.mockResolvedValue(true);
    send.mockRejectedValue({ statusCode });
    await notifyInbox("org", "chat");
    expect(sql.mock.calls[1]!.slice(1)).toEqual([
      "org",
      "s",
      row.encrypted_subscription,
    ]);
  },
);
