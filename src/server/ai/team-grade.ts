import { createHash } from "node:crypto";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import type { Agent } from "@/lib/agent-team";

function fingerprint(org: string, agent: Agent) {
  return createHash("sha256")
    .update(JSON.stringify(["agent-evaluation", org, agent]))
    .digest("hex");
}
export function certificate(org: string, a: Agent, score: number) {
  if (!a.policy?.minScore || score < a.policy.minScore) return undefined;
  return JSON.stringify(
    encryptSecret(
      JSON.stringify({
        hash: fingerprint(org, a),
        until: Date.now() + 86400000,
      }),
    ),
  );
}
export function passed(org: string, a: Agent, token?: string) {
  if (!a.enabled || !a.policy?.minScore) return true;
  if (!token) return false;
  try {
    const data = JSON.parse(decryptSecret(JSON.parse(token)));
    return data.hash === fingerprint(org, a) && data.until > Date.now();
  } catch {
    return false;
  }
}
