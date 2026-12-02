import { DEFAULT_DOMAIN, runInitEnv } from "@/server/doctor/init-env";

function usage(): void {
  console.error(
    "WordPane CRM — configuração inicial\n" +
      "Uso: pnpm init-env [--domain crm.exemplo.com]\n" +
      `O domínio padrão é ${DEFAULT_DOMAIN}. O Caddy usa um certificado interno em localhost.`
  );
}

let domain: string | undefined;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const arg = args[i] ?? "";
  if (arg === "--domain" || arg.startsWith("--domain=")) {
    domain = arg === "--domain" ? args[++i] : arg.slice("--domain=".length);
    if (!domain) {
      console.error("Informe o domínio depois de --domain, por exemplo crm.exemplo.com.");
      process.exit(1);
    }
  } else if (arg === "--help" || arg === "-h") {
    usage();
    process.exit(0);
  } else {
    console.error(`Argumento desconhecido: ${arg}`);
    usage();
    process.exit(1);
  }
}

const outcome = await runInitEnv({ dir: process.cwd(), domain });
if (outcome.status === "exists") {
  console.error(`O arquivo ${outcome.envPath} já existe. Use pnpm doctor para verificar a configuração atual.`);
  process.exit(1);
}
if (outcome.status === "no_example") {
  console.error(`Arquivo de configuração ausente: ${outcome.examplePath}. Execute pnpm init-env na raiz do repositório.`);
  process.exit(1);
}
if (outcome.status === "bad_domain") {
  console.error(`Domínio inválido: "${outcome.domain}". Use apenas o hostname, por exemplo crm.exemplo.com.`);
  process.exit(1);
}

const { rendered, envPath } = outcome;
console.log(`WordPane CRM — configuração criada em ${envPath}`);
console.log(`Variáveis geradas: ${rendered.generated.join(", ")}`);
console.log(Object.entries(rendered.set).map(([k, v]) => `${k}=${v}`).join("\n"));
if (rendered.pending.length > 0) {
  console.log(`Preencha os valores de exemplo restantes em .env: ${rendered.pending.join(", ")}.`);
}
console.log("No primeiro acesso ao WordPane CRM, crie sua conta. Em Configurações, conecte os canais e provedores que deseja usar.");
if (rendered.set.DOMAIN === DEFAULT_DOMAIN) {
  console.log("Para testes restritos ao computador, consulte docs/teste-local.md. O Compose com Caddy usa https://localhost.");
}
console.log("Consulte INSTALL-IA.md para instalar no Dokploy ou o README.md para iniciar com Docker Compose.");
