import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { promisify } from "node:util";

const healthy = {
  version: "1.8.2",
  ok: true,
  mediaWritable: true,
  webhooks: { pendientes: 0, agotados: 0 },
  commit: "abc1234",
  commitVerified: true,
};

async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return "http://127.0.0.1:" + server.address().port;
}

async function run(pilot, ...rest) {
  const args = [
    "scripts/agent-rollout-check.mjs",
    "--version",
    healthy.version,
    "--pilot",
    pilot,
    ...rest,
  ];
  const result = await promisify(execFile)(process.execPath, args).catch(
    (err) => err,
  );
  assert.doesNotMatch(result.stdout + result.stderr, /127\.0\.0\.1|privado/);
  return { ...result, code: result.code ?? 0 };
}

test("aguarda resposta do piloto antes de consultar a próxima instalação", async (t) => {
  const events = [];
  const pilot = await listen(t, (req, res) => {
    events.push([req.method, req.url]);
    setTimeout(() => {
      events.push("resposta");
      res.end(
        JSON.stringify({
          ...healthy,
          webhooks: { pendientes: 3, agotados: 0 },
        }),
      );
    }, 50);
  });
  const next = await listen(t, (req, res) => {
    events.push([req.method, req.url]);
    res.end(JSON.stringify(healthy));
  });
  const result = await run(pilot, "--commit", "abc1234abcdef", next);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /nova tentativa/);
  assert.deepEqual(events, [
    ["GET", "/api/health"],
    "resposta",
    ["GET", "/api/health"],
  ]);
});

test("interrompe na primeira falha e não segue redirecionamento", async (t) => {
  let contacted = false;
  const next = await listen(t, (_, res) => {
    contacted = true;
    res.end(JSON.stringify(healthy));
  });
  const pilot = await listen(t, (_, res) => res.end(JSON.stringify(healthy)));
  for (const data of [
    { version: "1.8.1" },
    { commitVerified: false },
    { commit: "fffffff" },
    { ok: false },
    { mediaWritable: false },
    { webhooks: null },
    { webhooks: { pendientes: 0, agotados: 1 } },
    "redirect",
    "invalid",
    "unavailable",
  ]) {
    const fail = await listen(t, (_, res) => {
      if (data === "redirect") res.writeHead(302, { location: next });
      if (data === "unavailable") res.writeHead(503);
      res.end(
        data === "invalid"
          ? "privado"
          : JSON.stringify({ ...healthy, ...data, note: "privado" }),
      );
    });
    const result = await run(pilot, "--commit", "abc1234", fail, next);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /Instalação 2/);
    assert.equal(contacted, false);
  }
  const badPilot = await listen(t, (_, res) => res.end("{}"));
  assert.equal((await run(badPilot, next)).code, 1);
  assert.equal(contacted, false);
});

test("rejeita entradas inválidas antes de consultar o piloto", async (t) => {
  let contacted = false;
  const pilot = await listen(t, (_, res) => {
    contacted = true;
    res.end("{}");
  });
  for (const value of [
    pilot,
    "http://externa.invalid",
    "https://privado@test.invalid",
    pilot + "/?privado",
    pilot + "/path",
    "--pilot",
  ]) {
    assert.equal((await run(pilot, value)).code, 2);
  }
  assert.equal(contacted, false);
});
