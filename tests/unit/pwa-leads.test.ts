import { expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import { notifyRecentLeads } from "@/server/push/leads";

const { read, send, query } = vi.hoisted(() => ({
  read: vi.fn(),
  send: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/server/access/scope", () => ({ canReadContact: read }));
vi.mock("@/server/push/web", () => ({ notifyEvent: send }));
vi.mock("@/lib/db", () => ({ getSql: () => query }));

it("usa a entrada efetiva do funil e limita aos membros com acesso que ainda não viram o aviso", async () => {
  const at = new Date();
  query.mockResolvedValue([
    {
      id: "entry",
      contact_id: "lead-contact",
      seen_by: ["seen"],
      arrived_at: at,
    },
  ]);
  await notifyRecentLeads("org");
  expect(send).toHaveBeenCalledWith(
    "org",
    "leads",
    "entry",
    expect.any(Function),
    at,
  );
  const allowed = send.mock.calls[0]![3] as (
    s: SessionContext,
  ) => Promise<boolean>;
  const access = { memberId: "member", policy: null, confidential: false };
  const viewer = {
    organizationId: "org",
    role: "member",
    userId: "user",
    access,
  };
  expect(await allowed({ ...viewer, organizationId: "other" })).toBe(false);
  expect(
    await allowed({ ...viewer, access: { ...access, memberId: "seen" } }),
  ).toBe(false);
  expect(
    await allowed({
      ...viewer,
      access: {
        ...access,
        policy: {
          scope: "all",
          triage: true,
          modules: { pipeline: "none" },
          actions: [],
        },
      },
    }),
  ).toBe(false);
  expect(read).not.toHaveBeenCalled();
  read.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect(await allowed(viewer)).toBe(false);
  expect(await allowed(viewer)).toBe(true);
  expect(read).toHaveBeenCalledWith(viewer, "lead-contact");
});
