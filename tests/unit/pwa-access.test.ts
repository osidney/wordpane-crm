import { expect, it } from "vitest";
import { authorizeCrmRequest } from "@/server/access/authorize";
import type { SessionContext } from "@/lib/auth/session";

const agent: SessionContext = {
  userId: "agent",
  organizationId: "org",
  role: "member",
  access: {
    memberId: "m",
    confidential: true,
    policy: {
      scope: "mine",
      triage: false,
      modules: { inbox: "operate" },
      actions: [],
    },
  },
};

it.each(["GET", "POST"])(
  "atendente acessa apenas a rota de preferências por %s",
  async (method) => {
    const access = (path: string) =>
      authorizeCrmRequest(
        agent,
        new Request("http://localhost/api/" + path, { method }),
      );
    expect(await access("pwa/push")).toBeUndefined();
    expect((await access("pwa/push/admin"))?.status).toBe(403);
    expect((await access("settings/apps"))?.status).toBe(403);
  },
);
