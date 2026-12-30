import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import { googleAgendaForRange } from "@/server/agenda/google-calendar";
import { PUT } from "@/server/http/calendar-settings";

const { read, save } = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }));
vi.mock("@/server/agenda/google-events", () => ({ readGoogleAgenda: read }));
vi.mock("@/server/agenda/settings", () => ({ upsertSettings: save }));

const owner: SessionContext = { organizationId: "org", role: "owner", userId: "user" };
const restricted: SessionContext = {
  ...owner, role: "member", access: {
    memberId: "limited", confidential: false,
    policy: { modules: { calendar: "read" }, scope: "mine", triage: false, actions: [] },
  },
};
const zone = "America/Sao_Paulo";
const settings = { connector: "google", timezone: zone } as const;
const from = "2026-12-31", to = "2027-01-01";
const list = (user: SessionContext) =>
  googleAgendaForRange(user, from, to, { ...settings, googleVisibility: "public" });

beforeEach(() => {
  vi.stubEnv("AGENDA", "on");
  read.mockResolvedValue([]);
  save.mockResolvedValue(settings);
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("Visibilidade do Google Agenda", () => {
  it("não consulta o Google sem permissão, conector ou visibilidade", async () => {
    const blocked = { ...restricted, access: { ...restricted.access!, policy: { ...restricted.access!.policy!, modules: {} } } };
    expect((await list(blocked)).status).toBe("off");
    expect((await googleAgendaForRange(owner, from, to, { ...settings, connector: "zoom" })).status).toBe("off");
    expect((await googleAgendaForRange(owner, from, to, { ...settings, googleVisibility: "hidden" })).status).toBe("off");
    vi.stubEnv("AGENDA", "off");
    expect((await list(owner)).status).toBe("off");
    expect(read).not.toHaveBeenCalled();
  });

  it("oculta títulos por padrão, isola contas e perfis e só compartilha chamadas em andamento", async () => {
    await Promise.all([list(owner), list(owner), list(restricted), list({ ...owner, organizationId: "outra" })]);
    expect(read.mock.calls).toEqual([
      ["org", from, to, zone, true],
      ["org", from, to, zone, false],
      ["outra", from, to, zone, true],
    ]);
    await googleAgendaForRange(owner, from, to, settings);
    expect(read).toHaveBeenLastCalledWith("org", from, to, zone, false);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it("não propaga detalhes da falha e permite nova consulta", async () => {
    read.mockRejectedValueOnce(new Error("detalhe reservado"));
    expect(await list(owner)).toEqual({ status: "error", entries: [] });
    expect(await list(owner)).toEqual({ status: "ok", entries: [] });
  });

  it("aceita ano bissexto, rejeita janelas inválidas ou excessivas", async () => {
    for (const [a, b] of [["2027-02-29", "2027-03-01"], [to, from], ["2028-01-01", "2029-01-01"]] as const) {
      expect((await googleAgendaForRange(owner, a, b, settings)).status).toBe("error");
    }
    expect(read).not.toHaveBeenCalled();
    expect((await googleAgendaForRange(owner, "2028-01-01", "2028-12-31", settings)).status).toBe("ok");
  });

  it("somente a administração pode habilitar títulos e somente nas opções permitidas", async () => {
    const update = (session: SessionContext, googleVisibility: string) => PUT(session,
      new Request("http://localhost/api/calendar/settings", {
        method: "PUT", body: JSON.stringify({ googleVisibility }),
      }));
    expect((await update(restricted, "public")).status).toBe(403);
    const operator = { ...owner, role: "member" };
    expect((await PUT(operator, new Request("http://localhost/api/calendar/settings", {
      method: "PUT", body: JSON.stringify({ connector: "google" }),
    }))).status).toBe(403);
    expect((await update(owner, "all")).status).toBe(422);
    expect(save).not.toHaveBeenCalled();
    expect((await update(owner, "public")).status).toBe(200);
    expect(save).toHaveBeenCalledWith("org", expect.objectContaining({ googleVisibility: "public" }));
  });
});
