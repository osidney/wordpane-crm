// Piloto local descartável. Nunca usa DATABASE_URL nem acessa canais reais.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  copyFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
const secret = randomUUID();
const tmp = mkdtempSync(join(tmpdir(), "agent-pilot-"));
let container, pg;
try {
  container = docker(
    "run",
    "--rm",
    "-d",
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD=" + secret,
    "postgres:16-alpine",
  );
  const address = docker("port", container, "5432/tcp");
  assert.match(address, /^127\.0\.0\.1:\d+$/);
  for (let i = 0; i < 40; i++) {
    try {
      docker(
        "exec",
        container,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        "postgres",
      );
      break;
    } catch (e) {
      if (i === 39) throw e;
      await sleep(500);
    }
  }
  const url = "postgres://postgres:" + secret + "@" + address + "/postgres";
  pg = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(pg);
  const journal = JSON.parse(
    readFileSync("drizzle/meta/_journal.json", "utf8"),
  );
  journal.entries = journal.entries.filter((e) => e.idx <= 152);
  assert.equal(journal.entries.at(-1).tag, "0152_agent_memory");
  mkdirSync(join(tmp, "meta"));
  writeFileSync(join(tmp, "meta", "_journal.json"), JSON.stringify(journal));
  for (const { tag } of journal.entries)
    copyFileSync("drizzle/" + tag + ".sql", join(tmp, tag + ".sql"));
  await migrate(db, { migrationsFolder: tmp });
  const org = randomUUID();
  const legacy = {
    enabled: false,
    agents: [],
    channels: {},
    links: [],
    rules: [],
  };
  await pg`insert into organization(id,name) values(${org},'Piloto')`;
  await pg`insert into agent_team_version(organization_id,revision,config) values(${org},1,${JSON.stringify(legacy)})`;
  for (let i = 0; i < 2; i++)
    await migrate(db, { migrationsFolder: resolve("drizzle") });
  assert.deepEqual(
    await pg`select config from agent_team_version where organization_id=${org}`.then(
      (rows) => rows.map((r) => r.config),
    ),
    [legacy],
  );
  console.log("Migrações reaplicadas com revisão anterior preservada.");
  const run = (extra, ...files) =>
    execFileSync(
      "pnpm",
      ["exec", "vitest", "run", "--no-file-parallelism", ...files],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          AGENT_PILOT_ORG: "",
          AGENT_RESUME_ORG: "",
          ...extra,
          AGENT_TEST_DB: url,
          DATABASE_URL: url,
        },
      },
    );
  run(
    {},
    "tests/unit/agent-wait.test.ts",
    "tests/unit/agent-team-postgres.test.ts",
  );
  const pilot = randomUUID();
  run({ AGENT_PILOT_ORG: pilot }, "tests/unit/agent-wait.test.ts");
  run({ AGENT_RESUME_ORG: pilot }, "tests/unit/agent-pilot-resume.test.ts");
  console.log("Retomada em novo processo validada.");
} finally {
  if (pg) await pg.end({ timeout: 2 });
  rmSync(tmp, { recursive: true, force: true });
  if (container) docker("stop", "-t", "2", container);
}
