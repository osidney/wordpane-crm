import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../..", import.meta.url)));
mkdirSync(".local-test", { recursive: true, mode: 0o700 });
const cert = ".local-test/cert.pem";
const key = ".local-test/key.pem";
if (!existsSync(cert) || !existsSync(key)) {
  execFileSync("openssl", ["req", "-x509", "-nodes", "-newkey", "rsa:2048",
    "-days", "365", "-subj", "/CN=WordPane CRM local",
    "-addext", "subjectAltName=DNS:api.asaas.com,DNS:api-sandbox.asaas.com,DNS:wordpane-demo.uazapi.com",
    "-keyout", key, "-out", cert], { stdio: "pipe" });
  chmodSync(key, 0o600);
}
if (!existsSync(".env.local-test")) {
  const hex = () => randomBytes(32).toString("hex");
  const values = {
    POSTGRES_PASSWORD: hex(), BETTER_AUTH_SECRET: hex(),
    ENCRYPTION_KEY: randomBytes(32).toString("base64"), META_WEBHOOK_VERIFY_TOKEN: hex(),
    UAZ_SIM_TOKEN: hex(), ASAAS_SIM_TOKEN: hex(), ASAAS_HOOK_TOKEN: hex(),
    LOCAL_ADMIN_EMAIL: "admin@wordpane.test", LOCAL_ADMIN_PASSWORD: randomBytes(18).toString("base64url"),
  };
  writeFileSync(".env.local-test", Object.entries(values).map(([k,v]) => k+"="+v).join("\n")+"\n", {mode:0o600,flag:"wx"});
}
console.log("Ambiente local preparado. O acesso de teste está em .env.local-test.");
