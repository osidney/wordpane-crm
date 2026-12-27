import type { Agent } from "@/lib/agent-team";
import type { UsageInput } from "./team-budget";

export type UsageContext = {
  kind: string;
  channel?: string;
  channelLimit?: number;
  execution?: string;
  agent?: Agent;
};

export class BudgetDenied extends Error {
  constructor() {
    super(
      "Sem saldo ou estimativa para esta operação. Encaminhe para a equipe.",
    );
  }
}

type Options = UsageContext & {
  org?: string;
  provider: string;
  model: string;
  estimate?: number;
  tokenRates?: boolean;
  rates?:{inputRate:number;outputRate:number};
};
type Counter = (input: number, output: number) => void;

export async function measured<T>(
  options: Options,
  run: (record: Counter) => Promise<T>,
) {
  const { org, agent, provider, model, execution, kind, channel } = options;
  if (
    !org ||
    (process.env.NODE_ENV === "test" &&
      process.env.VITEST &&
      !process.env.AGENT_TEST_DB &&
      !process.env.AGENT_METER_TEST)
  )
    return run(() => {});
  const { reserveUsage, finishUsage } = await import("./team-budget");
  const local = provider === "local" && (kind === "ocr" || kind === "index");
  const policy = options.rates??agent?.policy;
  const usage: UsageInput = {
    org,
    provider,
    model,
    kind,
    id: (execution || kind) + ":" + crypto.randomUUID(),
    channel: channel || "system",
    agent: agent?.id || "",
    limit: agent?.policy?.monthlyBudget,
    channelLimit: options.channelLimit,
    estimate: local ? 0 : Math.max(options.estimate || 0, agent?.cost || 0),
  };
  if (!(await reserveUsage(usage).catch(() => false))) throw new BudgetDenied();
  let input = 0,
    output = 0,
    reported = false,
    failed = true;
  try {
    const value = await run((i, o) => {
      input = i;
      output = o;
      reported = true;
    });
    failed = false;
    return value;
  } finally {
    const cost = local
      ? 0
      : options.tokenRates &&
          reported &&
          policy?.inputRate != null &&
          policy.outputRate != null &&
          (policy.inputRate || policy.outputRate)
        ? (input * policy.inputRate + output * policy.outputRate) / 1000000
        : null;
    // Nunca repetir uma chamada paga só porque a conciliação falhou.
    await finishUsage({ ...usage, input, output, failed, cost }).catch(() => {
      throw new BudgetDenied();
    });
  }
}
