import { createHash } from "node:crypto";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { route, type Team } from "@/lib/agent-team";

function fingerprint(org: string, revision: number, config: Team) {
  return createHash("sha256")
    .update(JSON.stringify(["lab-critical-v1", org, revision, config]))
    .digest("hex");
}

export function checkCritical(org: string, revision: number, config: Team) {
  const automatic = Object.keys(config.channels).filter(
    (key) => config.channels[key] === "auto",
  );
  const defaults = automatic.map((channel) => ({
    scene: {
      channel,
      previous: "",
      funnel: "",
      stage: "",
      hour: 12,
      text: "Quero um atendente",
    },
    expected: "human",
  }));
  const results = [...defaults, ...(config.critical ?? [])].map(
    ({ scene, expected }, i) => {
      // Exercise the routing branch even in a disabled draft. Never issue proof for it.
      const decision = route({ ...config, enabled: true }, scene);
      const actual = decision.agent?.id ?? "human";
      const known =
        Object.hasOwn(config.channels, scene.channel) &&
        (!scene.previous || config.agents.some((a) => a.id === scene.previous));
      return {
        builtin: i < defaults.length,
        channel: scene.channel,
        expected,
        actual,
        reason: decision.reason,
        ok: known && actual === expected &&
          (i >= defaults.length || decision.reason === "Cliente pediu atendimento humano"),
      };
    },
  );
  const until = Date.now() + 86400000;
  const token =
    config.enabled && automatic.length && results.every((r) => r.ok)
      ? JSON.stringify(
          encryptSecret(
            JSON.stringify({ hash: fingerprint(org, revision, config), until }),
          ),
        )
      : undefined;
  return { results, token, until };
}
export function criticalPassed(
  org: string,
  revision: number,
  config: Team,
  token?: string,
) {
  if (!config.enabled || !Object.values(config.channels).includes("auto"))
    return true;
  if (!token) return false;
  try {
    const proof = JSON.parse(decryptSecret(JSON.parse(token)));
    return (
      proof.until > Date.now() &&
      proof.hash === fingerprint(org, revision, config)
    );
  } catch {
    return false;
  }
}
