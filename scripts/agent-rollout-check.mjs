// Auditoria de instalações já atualizadas. Não inicia nem retoma implantações.
import { parseArgs } from "node:util";

const usage =
  "Uso: node scripts/agent-rollout-check.mjs --version 1.8.2 --pilot URL [--commit SHA] [URL ...]";

function origin(raw) {
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    !(url.protocol === "https:" || (local && url.protocol === "http:")) ||
    url.href !== url.origin + "/"
  )
    throw Error();
  return url.origin;
}

function input() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      version: { type: "string", multiple: true },
      pilot: { type: "string", multiple: true },
      commit: { type: "string", multiple: true },
    },
  });
  const { version, pilot, commit } = values;
  if (
    version?.length !== 1 ||
    !/^\d+\.\d+\.\d+$/.test(version[0]) ||
    pilot?.length !== 1 ||
    (commit && (commit.length !== 1 || !/^[a-f\d]{7,40}$/i.test(commit[0])))
  )
    throw Error();
  const origins = [...pilot, ...positionals].map(origin);
  if (new Set(origins).size !== origins.length) throw Error();
  return {
    origins,
    version: version[0],
    commit: commit?.[0].slice(0, 7).toLowerCase(),
  };
}

async function check(base, { version, commit }) {
  const response = await fetch(base + "/api/health", {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { accept: "application/json" },
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    return "HTTP " + response.status;
  }
  const health = await response.json();
  if (health?.ok !== true) return "Banco indisponível";
  if (health.version !== version) return "Versão divergente";
  if (commit && (health.commitVerified !== true || health.commit !== commit))
    return "Commit divergente ou sem verificação de compilação";
  if (health.mediaWritable !== true) return "Mídia sem acesso de gravação";
  const { pendientes, agotados } = health.webhooks ?? {};
  if (![pendientes, agotados].every((n) => Number.isSafeInteger(n) && n >= 0))
    return "Estado da fila de webhooks indisponível";
  if (agotados > 0) return "Webhooks com tentativas esgotadas";
  return { pending: pendientes > 0 };
}

async function main() {
  let config;
  try {
    config = input();
  } catch {
    console.error(usage);
    console.error(
      "Informe origens HTTPS distintas, sem caminho ou credenciais. HTTP só é aceito em ambiente local.",
    );
    return 2;
  }
  for (const [i, base] of config.origins.entries()) {
    const label = i === 0 ? "Piloto" : "Instalação " + (i + 1);
    const result = await check(base, config).catch(
      () => "Falha na consulta de saúde",
    );
    if (typeof result === "string") {
      console.error(label + " · " + result + ". Verificação interrompida.");
      return 1;
    }
    console.log(
      label +
        " · OK · " +
        config.version +
        (config.commit ? " · commit verificado" : "") +
        (result.pending ? " · Há webhooks em nova tentativa" : ""),
    );
  }
  return 0;
}

process.exitCode = await main();
