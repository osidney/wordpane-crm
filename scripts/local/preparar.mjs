import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

process.chdir(fileURLToPath(new URL("../..", import.meta.url)));
mkdirSync(".local-test", { recursive: true, mode: 0o700 });

// No Windows o openssl raramente está no PATH; o Git for Windows o inclui.
function openssl() {
  const candidatos = [];
  if (process.platform === "win32") {
    try {
      for (const linha of execFileSync("where.exe", ["git"], { encoding: "utf8" }).split(/\r?\n/)) {
        const raiz = linha.trim().replace(/[\\/]cmd[\\/]git\.exe$/i, "");
        if (raiz && raiz !== linha.trim()) candidatos.push(join(raiz, "usr", "bin", "openssl.exe"));
      }
    } catch { /* git fora do PATH */ }
    candidatos.push("C:\\Program Files\\Git\\usr\\bin\\openssl.exe");
    candidatos.push("C:\\Program Files\\OpenSSL-Win64\\bin\\openssl.exe");
  }
  candidatos.push("openssl");
  for (const bin of candidatos) {
    try { execFileSync(bin, ["version"], { stdio: "pipe" }); return bin; } catch { /* tenta o próximo */ }
  }
  throw new Error("OpenSSL não encontrado. Instale o OpenSSL ou o Git for Windows (que o inclui) e rode o script de novo.");
}

const cert = ".local-test/cert.pem";
const key = ".local-test/key.pem";
if (!existsSync(cert) || !existsSync(key)) {
  execFileSync(openssl(), ["req", "-x509", "-nodes", "-newkey", "rsa:2048",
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
