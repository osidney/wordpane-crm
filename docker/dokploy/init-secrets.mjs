import { randomUUID } from "node:crypto";
import { access, chmod, chown, link, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { generateSecrets } from "/run/wordpane-init-env.ts";

const directory = "/run/wordpane-secrets";
const registry = directory + "/installation.json";
const postgresVersion = "/var/lib/postgresql/data/PG_VERSION";
const generators = generateSecrets();
const names = Object.keys(generators);
const supplied = Object.fromEntries(names.flatMap(name =>
  process.env[name] ? [[name, process.env[name]]] : []
));

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function writePrivate(path, data, owner, publish) {
  const temporary = path + "." + randomUUID();
  try {
    await writeFile(temporary, data, { mode: 0o600, flag: "wx" });
    if (owner) await chown(temporary, owner, owner);
    await publish(temporary, path);
  } finally {
    await unlink(temporary).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

const base = new URL(process.env.APP_BASE_URL ?? "");
if (base.protocol !== "https:" || base.origin !== process.env.APP_BASE_URL?.replace(/\/$/, "")) {
  throw new Error("APP_BASE_URL deve ser a origem HTTPS do CRM.");
}

await chmod(directory, 0o711);
if (!await exists(registry)) {
  if (await exists(postgresVersion) && names.some(name => !supplied[name])) {
    throw new Error("Banco existente sem registro de segredos. Restaure o volume de segredos ou informe todos os valores originais no Dokploy.");
  }
  try {
    await writePrivate(registry, JSON.stringify({ ...generators, ...supplied }), 0, link);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
}

const saved = JSON.parse(await readFile(registry, "utf8"));
for (const name of names) {
  if (typeof saved[name] !== "string" || !saved[name]) throw new Error("Registro de segredos incompleto.");
  if (supplied[name] && supplied[name] !== saved[name]) {
    throw new Error("O valor informado para " + name + " diverge do registro desta instalação.");
  }
}

function env(values) {
  return Object.entries(values).map(([k, v]) => k + "='" + v.replace(/'/g, "'\\''") + "'").join("\n") + "\n";
}

const databaseUrl = "postgresql://postgres:" + encodeURIComponent(saved.POSTGRES_PASSWORD) + "@postgres:5432/vocero";
const { POSTGRES_PASSWORD, BOT_API_KEY, ...appSecrets } = Object.fromEntries(names.map(name => [name, saved[name]]));

await Promise.all([
  writePrivate(directory + "/postgres.env", env({ POSTGRES_PASSWORD }), 0, rename),
  writePrivate(directory + "/app.env", env({ ...appSecrets, BOT_API_KEY, DATABASE_URL: databaseUrl }), 0, rename),
  writePrivate(directory + "/nea.env", env({ CRM_BOT_API_KEY: BOT_API_KEY, DATABASE_URL: databaseUrl }), 10001, rename),
]);
console.log("Variáveis persistentes da instalação prontas.");
