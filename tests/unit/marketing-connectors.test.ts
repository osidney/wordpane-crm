import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { NextRequest } from "next/server";
import { oauth } from "@/server/marketing/connectors/oauth";
import {
  discover,
  exchange,
  report,
  valid,
  authorize,
} from "@/server/marketing/connectors/providers";
import {
  listAvailable,
  connectZernio,
  marketingZernioToken,
  availableKeys,
  connectAccount,
  disconnectAccount,
  syncAccount,
  tickMarketing,
} from "@/server/marketing/connectors";
let db: ReturnType<typeof postgres>;
const { session } = vi.hoisted(() => ({
  session: { role: "owner", organizationId: "org", userId: "id" },
}));
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/lib/auth/session", () => ({
  getSessionOrNull: async () => session,
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
    APP_BASE_URL: "https://local.test",
  }),
}));
vi.mock("@/server/zernio/saved-keys", () => ({
  savedKeys: async () => [{ id: "key", label: "Conta", token: "test-zernio" }],
  savedToken: async (org: string, key: string) =>
    org === "org" && key === "key" ? "test-zernio" : undefined,
}));
vi.mock("@/server/marketing/connectors/zernio", () => ({
  discoverZernio: async () => [
    {
      id: "10",
      name: "Meta",
      provider: "meta",
      manager: "abc",
      currency: "BRL",
      timezone: "UTC",
    },
  ],
  reportZernio: async () => [
    {
      day: new Date().toISOString().slice(0, 10),
      campaign_id: "3",
      campaign_name: "X",
      ad_id: "4",
      ad_name: "Y",
      status: "",
      spend: 7,
      impressions: 2,
      clicks: 1,
    },
  ],
}));
it("bloqueia descoberta no simulador", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  await expect(availableKeys("org")).rejects.toThrow("simulador");
  expect(await marketingZernioToken("org", "meta", "10")).toBeUndefined();
});
const http = vi.fn();
const answer = (x: unknown) => http.mockResolvedValueOnce(Response.json(x));
const day = "2026-12-20";
const account = { id: "10", name: "Conta", currency: "BRL", timezone: "UTC" };
const c = { token: "test-token", expires: 0 };
beforeEach(() => {
  session.role = "owner";
  vi.stubGlobal("fetch", http);
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  for (const key of [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_DEVELOPER_TOKEN",
    "META_APP_ID",
    "META_APP_SECRET",
  ])
    vi.stubEnv("MARKETING_" + key, key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  http.mockReset();
});
it("não acessa provedores no simulador ou sem autorização", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  await expect(discover("meta", "t")).rejects.toThrow("simulador");
  session.role = "member";
  expect(
    (
      await oauth(new NextRequest("https://local.test"), "google", false)
    ).headers.get("location"),
  ).toContain("adsError=access");
  expect(http).not.toHaveBeenCalled();
});
it("autoriza Google offline e renova o token", async () => {
  const url = new URL(authorize("google", "state", "https://local.test"));
  expect(url.searchParams.get("access_type")).toBe("offline");
  answer({ access_token: "token", refresh_token: "a" });
  const x = await exchange("google", "c", "https://local.test");
  answer({ access_token: "next" });
  expect(await valid("google", { ...x, expires: 0 })).toMatchObject({
    token: "next",
    refresh: "a",
  });
});
it("resolve MCC e mantém totais de campanhas sem criativo", async () => {
  answer({ resourceNames: ["customers/123"] });
  answer({
    results: [
      {
        customer: {
          id: "123",
          currencyCode: "BRL",
          timeZone: "UTC",
          status: "ENABLED",
          manager: true,
        },
      },
    ],
  });
  answer({
    results: [
      { customerClient: { id: "10", currencyCode: "BRL", timeZone: "UTC" } },
    ],
  });
  const [a] = await discover("google", "t");
  expect(a?.manager).toBe("123");
  const row = {
    campaign: { id: "9", name: "Anúncio", status: "ENABLED" },
    segments: { date: day },
    metrics: { costMicros: "990000", clicks: "1", impressions: "100" },
  };
  answer({
    results: [row, { ...row, campaign: { ...row.campaign, id: "8" } }],
  });
  answer({
    results: [{ ...row, adGroupAd: { ad: { id: "1", name: "Site" } } }],
  });
  const res = await report("google", c, a!, day, day);
  expect(res).toHaveLength(2);
  expect(res[0]).toMatchObject({ spend: 0.99, ad_name: "Site" });
  expect(res[1]).toMatchObject({ campaign_id: "8", ad_id: "" });
  expect(http.mock.calls[4]?.[1].headers["login-customer-id"]).toBe("123");
});
it("seleciona contas paginadas da Meta, sem seguir links externos ou expor tokens", async () => {
  answer({ data: [], paging: { next: "https://malicious.invalid/?after=1" } });
  answer({
    data: [
      {
        account_id: "10",
        currency: "BRL",
        timezone_name: "UTC",
        name: "Conta",
        account_status: 1,
      },
    ],
  });
  expect(await discover("meta", "t")).toEqual([account]);
  expect(http.mock.calls[1]?.[0]).toContain("https://graph.facebook.com/");
  expect(http.mock.calls[1]?.[0]).toContain("after=1");
  await expect(valid("meta", c)).rejects.toThrow("expirou");
});
it("lê criativos e investimento do Meta Ads", async () => {
  answer({
    data: [
      {
        date_start: day,
        campaign_id: "3",
        campaign_name: "X",
        ad_id: "4",
        ad_name: "Y",
        clicks: "1",
        impressions: "2",
        spend: "8.70",
      },
    ],
  });
  answer({
    "4": {
      effective_status: "ACTIVE",
      creative: { thumbnail_url: "https://cdn.test/image.jpg" },
    },
  });
  expect(await report("meta", c, account, day, day)).toMatchObject([
    { ad_id: "4", spend: 8.7, preview_url: "https://cdn.test/image.jpg" },
  ]);
});
it.runIf(process.env.MARKETING_CONNECT_POSTGRES === "1")(
  "OAuth isolado, reexecução sem duplicação, falhas sem perda e desconexão",
  async () => {
    const docker = (...args: string[]) =>
      execFileSync("docker", args, { encoding: "utf8" }).trim();
    const password = randomBytes(32).toString("hex");
    const id = docker(
      "run",
      "--rm",
      "--pull=never",
      "-d",
      "-e",
      "POSTGRES_PASSWORD=" + password,
      "--tmpfs",
      "/var/lib/postgresql/data",
      "-p",
      "127.0.0.1::5432",
      "postgres:16-alpine",
    );
    try {
      for (let n = 0; n < 50; n++) {
        if (
          docker(
            "exec",
            id,
            "sh",
            "-c",
            "pg_isready -h 127.0.0.1 -U postgres || true",
          ).includes("accepting connections")
        )
          break;
        await wait(250);
      }
      db = postgres({
        host: "127.0.0.1",
        port: Number(docker("port", id, "5432/tcp").split(":")[1]),
        user: "postgres",
        database: "postgres",
        password,
      });
      await db.unsafe(
        "create table organization(id text primary key);insert into organization values('org');create table settings_module(organization_id text,module text);insert into settings_module values('org','marketing');",
      );
      await db.unsafe(readFileSync("drizzle/0190_marketing.sql", "utf8"));
      await db.unsafe(
        readFileSync("drizzle/0191_marketing_sources.sql", "utf8"),
      );
      const res = await oauth(
        new NextRequest("https://local.test"),
        "meta",
        false,
      );
      const state = res.cookies.get("marketing-meta")!.value;
      const back = new NextRequest(
        "https://local.test?state=" + state + "&code=test",
        { headers: { cookie: "marketing-meta=" + state } },
      );
      answer({ access_token: "temp" });
      answer({ access_token: "test-token" });
      expect(
        (await oauth(back, "meta", true)).headers.get("location"),
      ).toContain("provider=meta");
      expect(
        (await oauth(back, "meta", true)).headers.get("location"),
      ).toContain("adsError=auth");
      await expect(listAvailable("org", "meta", "other")).rejects.toThrow(
        "novamente",
      );
      answer({
        data: [
          {
            account_id: "10",
            currency: "BRL",
            timezone_name: "UTC",
            name: "Conta",
            account_status: 1,
          },
        ],
      });
      const row = {
        data: [
          {
            date_start: new Date().toISOString().slice(0, 10),
            campaign_id: "3",
            campaign_name: "X",
            ad_id: "4",
            ad_name: "Y",
            clicks: "1",
            impressions: "2",
            spend: "8.70",
          },
        ],
      };
      answer(row);
      answer({});
      await connectAccount("org", "meta", "10");
      expect(
        JSON.stringify(await db`select * from marketing_access`),
      ).not.toContain("test-token");
      answer(row);
      answer({});
      await db`update marketing_access set next_sync=now()`;
      await tickMarketing();
      expect(await db`select * from marketing_daily`).toHaveLength(1);
      http.mockResolvedValueOnce(new Response("test-token", { status: 401 }));
      await expect(syncAccount("org", "meta", "10")).rejects.toThrow("acesso");
      expect(await db`select * from marketing_daily`).toHaveLength(1);
      expect(
        JSON.stringify(await db`select * from marketing_account`),
      ).not.toContain("test-token");
      expect(await availableKeys("org")).toEqual([
        { id: "key", label: "Conta" },
      ]);
      await expect(
        connectZernio("org", { saved: "key" }, "meta", "10", "wrong"),
      ).rejects.toThrow("indisponível");
      await connectZernio("org", { saved: "key" }, "meta", "10", "abc");
      expect(await db`select source from marketing_account`).toEqual([
        { source: "zernio" },
      ]);
      expect(await db`select spend::int from marketing_daily`).toEqual([
        { spend: 7 },
      ]);
      await syncAccount("org", "meta", "10");
      expect(await marketingZernioToken("org", "meta", "10")).toBe(
        "test-zernio",
      );
      expect(await marketingZernioToken("other", "meta", "10")).toBeUndefined();
      await connectZernio(
        "org",
        { manual: "manual-token" },
        "meta",
        "10",
        "abc",
      );
      expect(
        JSON.stringify(await db`select * from marketing_access`),
      ).not.toContain("manual-token");
      expect(await marketingZernioToken("org", "meta", "10")).toBe(
        "manual-token",
      );
      await disconnectAccount("org", "meta", "10");
      expect(await marketingZernioToken("org", "meta", "10")).toBeUndefined();
      expect(await db`select * from marketing_access`).toHaveLength(0);
      expect(await db`select * from marketing_authorization`).toHaveLength(0);
    } finally {
      await db?.end({ timeout: 1 });
      docker("rm", "-f", id);
    }
  },
  45000,
);
it("lista anunciantes diretos sem MCC", async () => {
  answer({ resourceNames: ["customers/10"] });
  answer({
    results: [
      {
        customer: {
          id: "10",
          currencyCode: "BRL",
          timeZone: "UTC",
          status: "ENABLED",
          descriptiveName: "Conta",
        },
      },
    ],
  });
  expect(await discover("google", "t")).toEqual([account]);
});
