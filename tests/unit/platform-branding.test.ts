// BRANDING_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/platform-branding.test.ts
// O teste integrado usa somente PostgreSQL descartável, sem ler o banco do CRM.
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/platform/branding/route";
import { GET as asset } from "@/app/api/branding/favicon/route";
import { PUT as change } from "@/app/api/settings/branding/route";
import { PUT as palette } from "@/app/api/settings/branding/palette/route";
import { PUT as upload, DELETE as remove } from "@/app/api/settings/branding/favicon/route";
import { getBrandingContext, getBrandingPolicy, isBrandingManaged, saveBranding } from "@/server/branding";
import { seal, openEnvelope } from "@/server/platform-envelope";
import { newLogin } from "@/lib/settings-center";
import { readPreference, recordPreference } from "@/server/settings/center";
import { deleteMediaFile, saveMediaFile } from "@/server/whatsapp/media";

const secret = randomBytes(32).toString("hex");
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ BETTER_AUTH_SECRET: secret }) }));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => ({ role: "owner", organizationId: "org" }),
}));
vi.mock("@/server/access/authorize", () => ({ authorizeCrmRequest: async () => null }));
vi.mock("@/lib/auth/browser-boundary", () => ({ strictBrowserAuthEnabled: () => false }));
vi.mock("@/server/whatsapp/media", () => ({
  readMediaFile: vi.fn(), saveMediaFile: vi.fn(), deleteMediaFile: vi.fn(),
}));

const installationId = randomUUID();
const branding = { name: "Agência Exemplo", accent: "#2468ab" };
const apply = { installationId, action: "apply", revision: 1, branding };
const release = { installationId, action: "release", revision: 2 };

function post(body: string) {
  return POST(new Request("https://crm.test/api/platform/branding", {
    method: "POST", body, headers: { "content-length": String(body.length) },
  }));
}

async function send(fields: object, nonce = randomUUID()) {
  const body = seal(secret, "branding:request:v1", { issued: Date.now(), nonce, ...fields });
  const response = await post(body);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  return openEnvelope(secret, "branding:reply:v1:" + nonce, await response.text());
}

function local(path = "", body?: object) {
  return new Request("https://crm.test/api/settings/branding" + path,
    { method: body ? "PUT" : "DELETE", body: JSON.stringify(body) });
}

describe("política de marca da instalação", () => {
  it("rejeita chave, finalidade, tamanho e janela de tempo inválidos", async () => {
    const data = { ...apply, nonce: randomUUID(), issued: Date.now() };
    for (const body of [
      seal(secret, "request", data),
      seal("x".repeat(32), "branding:request:v1", data),
      seal(secret, "branding:request:v1", { ...data, issued: Date.now() - 65_000 }),
      seal(secret, "branding:request:v1", { ...data, issued: Date.now() + 65_000 }),
      "a".repeat(1_048_577),
    ]) expect((await post(body)).status).toBe(403);
  });

  it("recusa campos locais, formatos desconhecidos e revisão inválida antes do banco", async () => {
    for (const data of [
      { ...apply, revision: 0 },
      { ...apply, installationId: "empresa" },
      { ...apply, branding: { ...branding, currency: "BRL" } },
      { ...apply, branding: { ...branding, accent: "red" } },
      { ...apply, branding: { ...branding, palette: { menu: "blue" } } },
      { ...release, branding },
      { ...apply, action: "delete" },
    ]) expect(await send(data)).toEqual({ status: "invalid", revision: 0 });
  });

  it.runIf(process.env.BRANDING_TEST_POSTGRES === "1")(
    "preserva marca e moeda locais, aplica antes do cadastro e serializa edições e revisões",
    async () => {
      const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();
      const password = randomBytes(32).toString("hex");
      const id = docker("run", "--pull=never", "--rm", "-d", "-e", "POSTGRES_PASSWORD=" + password,
        "--tmpfs", "/var/lib/postgresql/data", "-p", "127.0.0.1::5432", "postgres:16-alpine");
      try {
        for (let i = 0; i < 50; i++) {
          if (docker("exec", id, "sh", "-c", "pg_isready -h 127.0.0.1 -U postgres || true")
            .includes("accepting connections")) break;
          await wait(250);
        }
        const port = Number(docker("port", id, "5432/tcp").split(":")[1]);
        expect(port).toBeGreaterThan(0);
        db = postgres({ host: "127.0.0.1", port, user: "postgres", database: "postgres", password });
        drizzle(db); // ativa o mesmo tratamento de JSON do CRM
        await db`create table organization (id text primary key, metadata text)`;
        await db`create table verification (id text primary key, identifier text, value text, expires_at timestamp)`;
        await db`create table crm_preference (organization_id text, section text, subject text, value jsonb,
          revision int default 1, updated_at timestamp, primary key(organization_id, section, subject))`;
        await db`create table crm_settings_activity (organization_id text, actor text, action text)`;
        await db.unsafe(readFileSync("drizzle/0262_platform_branding.sql", "utf8"));

        vi.stubEnv("WORDPANE_MANAGED_BRANDING", "");
        expect(await isBrandingManaged()).toBe(false);
        vi.stubEnv("WORDPANE_MANAGED_BRANDING", "1");
        expect(await getBrandingPolicy()).toEqual({ managed: true, revision: 0, installationId: null });
        const pixels = { width: 8, height: 8, channels: 3 as const, background: "blue" };
        const png = await sharp({ create: pixels }).png().toBuffer();
        const oversized = await sharp({ create: { ...pixels, width: 2001, height: 2000 } }).png().toBuffer();
        for (const logo of [
          "data:image/svg+xml;base64,PHN2Zy8+",
          "data:image/png;base64," + png.subarray(0, 16).toString("base64"),
          "data:image/png;base64," + oversized.toString("base64"),
          "data:image/webp;base64," + png.toString("base64"),
        ]) expect(await send({ ...apply, branding: { ...branding, logo } })).toEqual({ status: "invalid", revision: 0 });

        const logo = "data:image/png;base64," + png.toString("base64");
        const first = { ...apply, branding: { ...branding, logo, favicon: logo, palette: { menu: "#222222", advisor: "#eeeeee" } } };
        const nonce = randomUUID();
        expect(await send(first, nonce)).toEqual({ status: "applied", revision: 1 });
        expect(await send(first, nonce)).toEqual({ status: "conflict", revision: 1 });
        expect(await send(first)).toEqual({ status: "applied", revision: 1 });
        expect(await send(apply)).toEqual({ status: "conflict", revision: 1 });
        expect(await send({ ...release, installationId: randomUUID() })).toEqual({ status: "conflict", revision: 1 });
        const context = await getBrandingContext();
        expect(context).toMatchObject({ organizationId: null, managed: true, branding: { ...branding, managed: true } });
        expect(JSON.stringify(context)).not.toContain("base64");
        for (const key of ["logo", "favicon"]) {
          const image = await asset(new Request("https://crm.test/api/branding/favicon?asset=" + key));
          expect(image.headers.get("content-type")).toBe("image/png");
          expect(Buffer.from(await image.arrayBuffer())).toEqual(png);
        }

        const original = { name: "Empresa", currency: "USD", accent: "#f38822" };
        await db`insert into organization values ('org', ${JSON.stringify({ branding: original, shared: 1 })})`;
        const owner = { userId: "owner", organizationId: "org", role: "owner" };
        const screens = ["login", "portal-login"] as const;
        const theme = newLogin(original.accent);
        for (const section of screens) {
          await db`insert into crm_preference (organization_id,section,subject,value)
            values ('org', ${section}, '', ${JSON.stringify(theme)}::text::jsonb)`;
          expect(await readPreference("org", section)).toEqual({ revision: 0, data: null });
          expect(await recordPreference(owner, { section, value: null }, 1)).toBe("locked");
          expect(await recordPreference(owner, { section, value: theme }, 0)).toBe("locked");
        }
        expect((await getBrandingContext("org")).branding.currency).toBe("USD");
        expect((await change(local("", original))).status).toBe(403);
        expect((await palette(local("/palette", { accent: "#bbbbbb", palette: null }))).status).toBe(403);
        expect((await change(local("", { currency: "EUR", logo: null }))).status).toBe(422);
        expect((await change(local("", { currency: "EUR" }))).status).toBe(200);
        for (const key of ["logo", "favicon"]) {
          expect((await upload(local("/favicon?asset=" + key, {}))).status).toBe(403);
          expect((await remove(local("/favicon?asset=" + key))).status).toBe(403);
        }
        expect(saveMediaFile).not.toHaveBeenCalled();
        expect(deleteMediaFile).not.toHaveBeenCalled();
        expect(await send(release)).toEqual({ status: "released", revision: 2 });
        expect(await send(first)).toEqual({ status: "conflict", revision: 2 });
        expect(await getBrandingPolicy()).toEqual({ installationId, revision: 2, managed: false });
        for (const section of screens) {
          expect(await readPreference("org", section)).toMatchObject({ revision: 1, data: { section, value: theme } });
          expect(await recordPreference(owner, { section, value: null }, 1)).toBe(2);
        }
        expect((await getBrandingContext("org")).branding).toMatchObject({ ...original, currency: "EUR" });
        expect((await change(local("", original))).status).toBe(200);

        // O editor local aguardará o commit e verá a nova política.
        let localWrite: Promise<boolean> | undefined;
        await db.begin(async tx => {
          expect(await isBrandingManaged(tx)).toBe(false);
          localWrite = saveBranding("org", { name: "Alteração simultânea" });
          await tx`update crm_platform_branding set identity = ${JSON.stringify(branding)}::text::jsonb, revision = 3`;
        });
        expect(await localWrite).toBe(false);
        expect(await send({ ...release, revision: 4 })).toEqual({ status: "released", revision: 4 });
        expect((await getBrandingContext("org")).branding.name).toBe(original.name);
        await db`insert into organization values ('other', null)`;
        expect(await send({ ...apply, revision: 5 })).toEqual({ status: "conflict", revision: 4 });
      } finally {
        vi.unstubAllEnvs();
        await db?.end({ timeout: 2 });
        docker("stop", "-t", "2", id);
      }
    },
    40_000,
  );
});
