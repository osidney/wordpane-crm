// node --env-file=.env.local-test scripts/local/testar-login-nativo.mjs
// Only operates on the local simulator. Closes both test sessions.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
const origin = "http://127.0.0.1:3220";
const request = (path, options) => fetch(origin + path, { ...options, redirect: "manual" });
const post = (path, body, headers) => request(path, {
  method: "POST", body: JSON.stringify(body), headers: { "content-type":"application/json", origin, ...headers },
});
const cookie = response => response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const state = randomBytes(32).toString("base64url");
const path = "/app-connect?" + new URLSearchParams({ state, challenge });
const gate = await request(path);
assert.equal(gate.status, 307, "CRM local precisa estar atualizado");
const back = new URL(gate.headers.get("location"), origin).searchParams.get("next");
assert.ok(back.startsWith("/app-connect?"));
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD);
const login = await post("/api/auth/sign-in/email", { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD });
assert.equal(login.status, 200);
const source = cookie(login);
let app;
try {
  const page = await request(back, { headers: { cookie: source } });
  assert.equal(page.status, 200);
  const html = await page.text();
  function hidden(name) {
    const field = [...html.matchAll(/<input[^>]+>/g)].find(([tag]) => tag.includes('name="' + name + '"'));
    const value = field?.[0].match(/value="([^"]+)"/)?.[1];
    assert.ok(value, "Campo ausente " + name);
    return value;
  }
  const params = { state, challenge, signature:hidden("signature"), expires:hidden("expires") };
  function consent(choice, from = origin, fields = params) {
    return request("/api/app/authorize", { method:"POST", headers:{origin:from, cookie:source}, body:new URLSearchParams({...fields, choice}) });
  }
  assert.equal((await consent("allow","https://example.invalid")).status,403);
  assert.equal((await consent("allow",origin,{...params,state:"a".repeat(43)})).status,403);
  const deny = await consent("deny");
  assert.equal(deny.status,303);
  assert.equal(new URL(deny.headers.get("location")).searchParams.get("error"),"access_denied");
  const allow = await consent("allow");
  assert.equal(allow.status,303);
  const url = new URL(allow.headers.get("location"));
  assert.ok(url.href.startsWith("wordpanecrm://auth/callback?"));
  assert.ok(url.searchParams.get("state") === state);
  const code = url.searchParams.get("code");
  const exchange = (v = verifier) => post("/api/app/exchange", {code, verifier:v}, {"user-agent":"WordPane CRM / Teste local"});
  assert.equal((await exchange("x".repeat(43))).status,401);
  const results = await Promise.all([exchange(), exchange()]);
  app = cookie(results.find(r=>r.ok) ?? results[0]);
  assert.deepEqual(results.map(r=>r.status).sort(), [200,401]);
  assert.ok(app && app !== source);
  async function session(value) {
    const res = await request("/api/auth/get-session", {headers:{cookie:value}});
    assert.equal(res.status,200);
    return res.json();
  }
  const mobile = await session(app), browser = await session(source);
  assert.ok(mobile?.user.id && mobile.user.id === browser.user.id && mobile.session.id !== browser.session.id);
  assert.ok((await post("/api/auth/revoke-session",{token:mobile.session.token},{cookie:source})).ok);
  assert.ok(!(await session(app)) && (await session(source))?.user.id);
  app = null;
  console.log("OK · login, consentimento, origem, cancelamento, PKCE, uso único concorrente, sessão independente e revogação.");
} finally {
  for (const value of [app,source]) if (value) await post("/api/auth/sign-out", {}, {cookie:value});
}
