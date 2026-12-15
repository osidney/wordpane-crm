// Executa as imagens locais em projetos efêmeros sem porta publicada ou saída externa.
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const old = process.argv[2];
const image = process.argv[3] ?? "wordpane-crm:local";
assert(
  old && old !== image,
  "Informe imagens locais diferentes para a base e a candidata.",
);
const key = () => randomBytes(32).toString("hex");
const env = {
  ...process.env,
  POSTGRES_PASSWORD: key(),
  BETTER_AUTH_SECRET: key(),
  ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  META_WEBHOOK_VERIFY_TOKEN: key(),
  UAZ_SIM_TOKEN: key(),
  ASAAS_SIM_TOKEN: key(),
  ASAAS_HOOK_TOKEN: key(),
};
function docker(args, input) {
  return execFileSync("docker", args, {
    env,
    input,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
  }).trim();
}
for (const name of [old, image]) {
  assert.match(name, /^[a-z0-9][a-z0-9._/:-]*$/);
  docker(["image", "inspect", name, "--format", "{{.Id}}"]);
}
const tmp = mkdtempSync(join(tmpdir(), "wp-canary-"));
const clean = [];
async function instance(label) {
  const project = "flow-" + randomUUID();
  const base = JSON.parse(
    docker([
      "compose",
      "-p",
      project,
      "-f",
      "docker-compose.local.yml",
      "config",
      "--format",
      "json",
    ]),
  );
  for (const service of [base.services.app, base.services.simulador]) {
    for (const v of service.volumes) {
      if (v.target === "/demo/ca.pem" || v.target === "/demo/cert.pem")
        v.source = join(tmp, "cert.pem");
      if (v.target === "/demo/key.pem") v.source = join(tmp, "key.pem");
    }
  }
  delete base.services.acesso;
  delete base.networks.entrada;
  assert.equal(base.networks.default.internal, true);
  delete base.services.app.build;
  for (const service of Object.values(base.services)) {
    service.restart = "no";
    service.pull_policy = "never";
    assert(
      !service.ports && Object.keys(service.networks).join() === "default",
    );
  }
  const compose = (...args) =>
    docker(
      ["compose", "-p", project, "-f", "-", ...args],
      JSON.stringify(base),
    );
  clean.push(() => compose("down", "--volumes", "--timeout", "3"));
  const password = key();
  function run(mode) {
    const container = compose("ps", "-q", "app");
    assert(container);
    return docker(
      ["exec", "-i", container, "node", "--input-type=module", "-"],
      "(" +
        probe.toString() +
        ")(" +
        JSON.stringify(mode) +
        "," +
        JSON.stringify(password) +
        "," +
        JSON.stringify(env.UAZ_SIM_TOKEN) +
        ")",
    );
  }
  function deploy(tag, mode) {
    base.services.app.image = tag;
    compose("up", "--no-build", "--pull", "never", "-d", "app");
    const v = run(mode);
    console.log(label, mode, v);
    return v;
  }
  const initial = deploy(old, "inicial");
  assert.notEqual(initial, version);
  assert.equal(deploy(image, "atualizar"), version);
  compose("restart", "-t", "3", "app");
  assert.equal(run("persistencia"), version);
  assert.equal(deploy(old, "reverter"), initial);
  assert.equal(deploy(image, "retomar"), version);
  return () => assert.equal(run("confirmar"), version);
}
async function probe(mode, password, token) {
  const assert = (await import("node:assert/strict")).default;
  const origin = "http://127.0.0.1:3220";
  const cookies = new Map();
  async function call(
    path,
    data,
    method = data ? "POST" : "GET",
    status = 200,
  ) {
    const res = await fetch("http://127.0.0.1:3000" + path, {
      method,
      headers: {
        origin,
        host: "127.0.0.1:3220",
        "content-type": "application/json",
        cookie: [...cookies].map(([k, v]) => k + "=" + v).join("; "),
      },
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    for (const c of res.headers.getSetCookie()) {
      const pair = c.split(";")[0],
        i = pair.indexOf("=");
      cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    if (res.status !== status)
      throw Error(method + " " + path + " HTTP " + res.status);
    return res.json();
  }
  let health;
  for (let retry = 0; retry < 60; retry++) {
    try {
      health = await call("/api/health");
      if (health.ok) break;
    } catch {}
    await new Promise((done) => setTimeout(done, 1000));
  }
  assert(health?.ok && health.mediaWritable && health.webhooks?.agotados === 0);
  const auth = { email: "piloto@example.invalid", password };
  const path = "/api/agent/team";
  if (mode === "inicial") {
    await call("/api/auth/sign-up/email", { ...auth, name: "Piloto de teste" });
  } else {
    await call("/api/auth/sign-in/email", auth);
    if (mode !== "reverter") {
      if (mode === "atualizar") {
        await call(
          "/api/settings/uazapi",
          { baseUrl: "https://wordpane-demo.uazapi.com", token },
          "PUT",
        );
      }
      const first = await call(path);
      const channel = first.options.channels.find(
        (c) => c.id.startsWith("wa:") && !c.name.includes("indisponível"),
      )?.id;
      assert(channel, "Canal de teste desconectado");
      if (mode === "atualizar") {
        assert.equal(first.revision, 0);
        const config = {
          enabled: true,
          agents: [
            {
              id: "a",
              name: "Lia",
              role: "Comercial",
              enabled: true,
              tone: "",
              model: "",
              knowledge: "",
              instructions: "",
              cost: 0,
              permissions: [],
            },
          ],
          channels: { [channel]: "copilot" },
          links: [],
          rules: [
            {
              id: "r",
              agent: "a",
              enabled: true,
              priority: 1,
              keywords: "",
              channel,
              stage: "",
              funnel: "",
              from: 0,
              until: 24,
              graph: {
                entry: "c",
                nodes: [
                  {
                    id: "c",
                    type: "condition",
                    field: "leadPriority",
                    value: "alta",
                    yes: "h",
                    no: "a",
                  },
                  { id: "h", type: "target", agent: "human" },
                  {
                    id: "a",
                    type: "target",
                    agent: "a",
                    direct: {
                      action: "none",
                      detail: "",
                      reply: "Atendimento de teste",
                    },
                  },
                ],
              },
            },
          ],
        };
        const save = { op: "save", revision: 0, config };
        await call(path, save);
        await call(path, save, "POST", 409);
        const scene = {
          channel,
          stage: "",
          funnel: "",
          hour: 10,
          previous: "",
          text: "Olá",
        };
        for (const priority of ["alta", "media"]) {
          const decision = await call(path, {
            op: "simulate",
            config,
            model: false,
            scene: { ...scene, leadPriority: priority },
          });
          assert.equal(decision.trace.length, 2);
          if (priority === "alta")
            assert.equal(decision.steps.at(-1), "Equipe humana");
          else {
            assert.equal(decision.result.reply, "Atendimento de teste");
            assert.equal(decision.state, "pending");
          }
        }
      } else {
        assert.equal(first.revision, mode === "persistencia" ? 1 : 2);
        assert.equal(first.turns.length, 0);
        const saved = await call(path + "?version=1");
        assert.equal(
          saved.config.rules[0].graph.nodes[2].direct.reply,
          "Atendimento de teste",
        );
        if (mode === "persistencia") {
          await call(path, {
            op: "save",
            revision: 1,
            config: {
              enabled: false,
              agents: [],
              rules: [],
              channels: {},
              links: [],
            },
          });
        } else assert.equal(first.config.enabled, false);
      }
    }
  }
  console.log(health.version);
}
try {
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-nodes",
      "-newkey",
      "rsa:2048",
      "-days",
      "1",
      "-subj",
      "/CN=WordPane CRM local",
      "-addext",
      "subjectAltName=DNS:wordpane-demo.uazapi.com",
      "-keyout",
      join(tmp, "key.pem"),
      "-out",
      join(tmp, "cert.pem"),
    ],
    { stdio: "pipe" },
  );
  const verify = await instance("Piloto");
  verify();
  const second = await instance("Segunda instalação");
  verify();
  second();
  console.log("Duas instalações verificadas em sequência.");
} finally {
  for (const down of clean.reverse()) down();
  rmSync(tmp, { recursive: true, force: true });
}
