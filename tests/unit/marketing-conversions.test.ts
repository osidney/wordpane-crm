import { it, expect, vi, afterEach } from "vitest";
import {
  candidates,
  eventKey,
  matchingRules,
  outcome,
  payload,
  dispatch,
} from "@/server/marketing/conversions";
vi.mock("@/server/zernio", () => ({ ZERNIO_BASE: "https://mock.invalid/v1" }));
vi.mock("@/server/marketing/connectors", () => ({}));
vi.mock("@/server/marketing/analytics/queries", () => ({
  getMarketingReport: async () => ({
    leads: [
      {
        id: "lead",
        accountId: "ad",
        provider: "google",
        campaignId: "15",
        sale: true,
      },
    ],
  }),
}));
const sql = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
const c = {
  id: "hashed",
  event: "Purchase",
  name: "Nome privado",
  campaign: "Nome de campanha",
  campaignId: "15",
  account: "ad",
  manager: "a",
  provider: "google",
  time: 123,
  amount: 5.55,
  currency: "BRL",
  lead: "crm-private",
  origin: {
    gclid: "click",
    page: "https://example.invalid/private",
    email: "name@example.invalid",
  },
  blocked: "",
  state: "",
} as const;
const dest = { profileId: "p", accountId: "a", destinationId: "purchase" };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sql.mockReset();
});
it("eventos estáveis e separados por empresa e marco", () => {
  const id = eventKey("org", "Purchase", "id");
  expect(id).toEqual(eventKey("org", "Purchase", "id"));
  expect(id).not.toBe(eventKey("another", "Purchase", "id"));
  expect(id).not.toBe(eventKey("org", "PaymentConfirmed", "id"));
});
it("encaminha somente para regra compatível da conexão", () => {
  expect(
    matchingRules(
      {
        forwardingRules: [
          dest,
          { ...dest, accountId: "b" },
          { ...dest, eventNames: ["Lead"] },
          { ...dest, sources: ["site"] },
          { ...dest, eventNameMap: { Purchase: "Other" } },
        ],
      },
      "a",
      "Purchase",
    ),
  ).toEqual([dest]);
  const data = payload(c, dest);
  expect(data.events[0]?.user).toEqual({ clickIds: { gclid: "click" } });
  expect(JSON.stringify(data)).not.toMatch(/privado|private|example.invalid/);
  expect(data.events[0]?.value).toBe(5.55);
});
it("exige aceite do destino exato", () => {
  const status = (s: object) =>
    outcome(
      {
        eventsReceived: 1,
        destinations: [{ ...dest, eventsSent: 1, eventsFailed: 0, ...s }],
      },
      dest,
    );
  expect(status({})).toBe("accepted");
  expect(status({ eventsDropped: 1 })).toBe("refused");
  expect(status({ eventsFailed: 1 })).toBe("refused");
  expect(status({ eventsSkipped: 1 })).toBe("uncertain");
  expect(status({ accountId: "other" })).toBe("uncertain");
  expect(outcome({}, dest)).toBe("uncertain");
});
it("simulador nunca chama a API e recibo repetido bloqueia o evento", async () => {
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  sql.mockResolvedValueOnce([{}]).mockResolvedValue([]);
  expect(await dispatch("org", "u", c, dest, "ref1", "")).toBe("simulated");
  expect(await dispatch("org", "u", c, dest, "ref1", "")).toBe("duplicate");
  expect(f).not.toHaveBeenCalled();
});
it("confere chave, permissão, identidade e timeout sem repetição automática", async () => {
  const f = vi.fn().mockRejectedValue(new Error("timeout"));
  vi.stubGlobal("fetch", f);
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("MARKETING_CONVERSION_WRITES", "0");
  await expect(dispatch("org", "u", c, dest, "ref1", "test")).rejects.toThrow();
  vi.stubEnv("MARKETING_CONVERSION_WRITES", "1");
  await expect(
    dispatch("org", "u", c, { ...dest, accountId: "other" }, "ref1", "test"),
  ).rejects.toThrow();
  sql.mockResolvedValue([{}]);
  expect(await dispatch("org", "u", c, dest, "ref1", "test")).toBe("uncertain");
  expect(f).toHaveBeenCalledTimes(1);
});
it("protege a fila direta e exige o clique e a conexão correspondentes fora do simulador", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  const event = {
    id: "lead",
    ref: "lead",
    epoch: 123,
    kind: "Lead",
    queued: [],
    ad_origin: { gclid: "click" },
  };
  sql
    .mockResolvedValueOnce([
      { ...event, id: "invisivel" },
      { ...event, kind: "Purchase", google_enabled: true },
      { ...event, kind: "QualifiedLead", queued: ["google"] },
      { ...event, kind: "Schedule", ad_origin: {} },
      event,
    ])
    .mockResolvedValueOnce([
      { provider: "google", account_id: "ad", manager_id: "a" },
    ])
    .mockResolvedValueOnce([
      { event_id: eventKey("org", "Lead", "lead"), state: "accepted" },
    ]);
  const results = await candidates("org", "BRL", 30);
  expect(results.map((item) => item.blocked)).toEqual([
    "Conversão reservada ao funil direto",
    "Conversão reservada ao funil direto",
    "Sem identificador de clique",
    "",
  ]);
  expect(results.at(-1)?.state).toBe("accepted");
  sql
    .mockResolvedValueOnce([event])
    .mockResolvedValueOnce([
      { provider: "google", account_id: "outra", manager_id: "a" },
    ])
    .mockResolvedValueOnce([]);
  expect((await candidates("org", "BRL", 30))[0]?.blocked).toBe(
    "Conecte pela Zernio",
  );
});
