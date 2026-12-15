// Piloto local descartável. Nunca usa DATABASE_URL nem acessa canais reais.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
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
          AGENT_TEST_DB: url,
          DATABASE_URL: url,
          ...extra,
        },
      },
    );
  run(
    {},
    "tests/unit/agent-wait.test.ts",
    "tests/unit/agent-finance.test.ts",
    "tests/unit/agent-budget-postgres.test.ts",
    "tests/unit/agent-returns.test.ts",
    "tests/unit/agent-knowledge.test.ts",
    "tests/unit/agent-team-postgres.test.ts",
    "tests/unit/agent-team-sequence.test.ts",
    "tests/unit/supervisor-queue.test.ts",
    "tests/unit/agent-offers-postgres.test.ts",
    "tests/unit/agent-reactivation.test.ts",
    "tests/unit/agent-sales.test.ts",
    "tests/unit/recovery-postgres.test.ts",
  );
  const pilot = randomUUID();
  run({ AGENT_PILOT_ORG: pilot }, "tests/unit/agent-wait.test.ts");
  // Sem volumes do host. A revisão com PDF usa a mesma chave de mídia do CRM.
  const exec = (...args) => docker("exec", container, ...args);
  const bytes = Buffer.from(
    "%PDF-1.4\n% WordPane piloto " + randomUUID() + "\n%%EOF\n",
  );
  const digest = (data) => createHash("sha256").update(data).digest("hex");
  const doc = { id: digest(bytes), name: "Piloto.pdf" };
  const mediaKey = `${org}/agent-pdf-${doc.id}`;
  const [fixture] =
    await pg`select config from agent_team_version where organization_id=${pilot} and revision=1`;
  const config = fixture.config;
  config.enabled = false;
  config.channels = {};
  config.agents[0].permissions.push("attachPdf");
  config.rules[0].graph = {
    entry: "pdf",
    nodes: [
      { type: "target", id: "pdf", agent: config.agents[0].id, document: doc },
    ],
  };
  await pg`insert into agent_team_version(organization_id,revision,config) values(${org},2,${JSON.stringify(config)}::text::jsonb)`;
  exec("mkdir", "-p", "/tmp/media/" + org, "/tmp/restored");
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "sh",
      "-c",
      'cat > "$1"',
      "pilot",
      "/tmp/media/" + mediaKey,
    ],
    { input: bytes },
  );
  exec("pg_dump", "-U", "postgres", "-Fc", "-f", "/tmp/pilot.dump", "postgres");
  exec("tar", "-C", "/tmp/media", "-cf", "/tmp/media.tar", ".");
  // Alterações após o ponto de recuperação não podem aparecer no destino.
  await pg`insert into agent_team_version(organization_id,revision,config) values(${org},3,${JSON.stringify(legacy)}::text::jsonb)`;
  exec("rm", "/tmp/media/" + mediaKey);
  exec("createdb", "-U", "postgres", "pilot_restored");
  exec(
    "pg_restore",
    "-U",
    "postgres",
    "--single-transaction",
    "-d",
    "pilot_restored",
    "/tmp/pilot.dump",
  );
  exec("tar", "-C", "/tmp/restored", "-xf", "/tmp/media.tar");
  const restoredUrl = new URL("/pilot_restored", url).href;
  const restored = postgres(restoredUrl, { max: 1, onnotice: () => {} });
  try {
    const rows =
      await restored`select revision,config from agent_team_version where organization_id=${org} order by revision`;
    assert.deepEqual(
      [...rows],
      [
        { revision: 1, config: legacy },
        { revision: 2, config },
      ],
    );
    const ref = rows[1].config.rules[0].graph.nodes[0].document;
    const file = execFileSync("docker", [
      "exec",
      container,
      "cat",
      `/tmp/restored/${org}/agent-pdf-${ref.id}`,
    ]);
    assert.equal(digest(file), ref.id);
    assert.deepEqual(file, bytes);
    console.log(
      "Backup restaurado em banco separado com as revisões 1 e 2 e o PDF íntegro.",
    );
  } finally {
    await restored.end({ timeout: 2 });
  }
  run(
    {
      AGENT_RESUME_ORG: pilot,
      AGENT_TEST_DB: restoredUrl,
      DATABASE_URL: restoredUrl,
    },
    "tests/unit/agent-pilot-resume.test.ts",
  );
  console.log("Retomada em novo processo a partir do backup validada.");
} finally {
  if (pg) await pg.end({ timeout: 2 });
  rmSync(tmp, { recursive: true, force: true });
  if (container) docker("stop", "-t", "2", container);
}
