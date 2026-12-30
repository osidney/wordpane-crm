import type { Config } from "@/server/fiscal/provider";
import { labels } from "@/server/fiscal/service";
import styles from "./fiscal.module.css";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const money = (cents: number) => brl.format(cents / 100);
export const providerName = {
  asaas: "Asaas",
  notaas: "Notaas",
  nacional: "Emissor Nacional",
} satisfies Record<Config["provider"], string>;

export function Status({ state }: { state: string }) {
  return (
    <span className={styles.badge} data-state={state}>
      {state === "review" ? "Para revisar" : labels[state] ?? "Em análise"}
    </span>
  );
}

export function Environment({ env, provider }: {
  env: Config["environment"];
  provider?: Config["provider"];
}) {
  return (
    <span className={styles.badge} data-state={env}>
      {provider && providerName[provider] + " · "}
      {env === "sandbox" ? "Homologação" : "Produção"}
    </span>
  );
}
