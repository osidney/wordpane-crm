import { z } from "zod";
const list = z
  .array(z.string().trim().min(1).max(512))
  .max(500)
  .refine((a) => new Set(a).size === a.length);
const money = z
  .number()
  .positive()
  .max(100000)
  .refine((n) => Math.abs(Math.round(n * 10000) - n * 10000) < 0.000001);
export const supervisorConfigSchema = z
  .strictObject({
    enabled: z.boolean(),
    pause: z.boolean(),
    channels: list,
    agents: list,
    sample: z.int().min(1).max(100),
    dailyLimit: z.int().min(1).max(1000),
    dailyBudget: money,
    cost: money,
  })
  .refine(
    (c) =>
      !c.enabled ||
      (c.channels.length > 0 && c.agents.length > 0 && c.cost <= c.dailyBudget),
  );
export type SupervisorConfig = z.infer<typeof supervisorConfigSchema>;
export type SupervisorStatus = {
  revision: number;
  config: SupervisorConfig;
  stats: {
    waiting: number;
    failed: number;
    done: number;
    used: number;
    spent: number;
  };
};
export const defaultSupervisor: SupervisorConfig = {
  enabled: false,
  pause: false,
  channels: [],
  agents: [],
  sample: 10,
  dailyLimit: 20,
  dailyBudget: 5,
  cost: 0.25,
};
export function inScope(c: SupervisorConfig, channel: string, agent: string) {
  return c.enabled && c.channels.includes(channel) && c.agents.includes(agent);
}
