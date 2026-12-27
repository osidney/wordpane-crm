import { describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/auth/session";
import { authorizeCrmRequest } from "@/server/access/authorize";
import { publishTeamUpdate, subscribe, subscribeTeamUpdates } from "@/server/events/bus";
import {
  mergeTeamMessages, searchPeers, TEAM_PAGE_SIZE, TEAM_TEXT_LIMIT, teamQuery, teamRead, teamSend, teamPost, teamPatch,
  type TeamMessage, type TeamPeer,
} from "@/lib/team-messages";

describe("conversas privadas da equipe", () => {
  it("recebe somente destinatário e conteúdo, com identificador de reenvio", () => {
    const fields = { peer: "mem_b", text: " Olá! ", clientId: randomUUID() };
    expect(teamSend.parse(fields).text).toBe("Olá!");
    for (const extra of [{ senderId: "mem_a" }, { organizationId: "outra" }, { conversationId: "cv_1" },
      { peer: " " }, { text: " " }, { text: "a".repeat(TEAM_TEXT_LIMIT + 1) }, { clientId: "inválido" }]) {
      expect(teamSend.safeParse({ ...fields, ...extra }).success).toBe(false);
    }
    expect(teamQuery.safeParse({ peer: "mem_a", other: "mem_b" }).success).toBe(false);
    expect(teamQuery.safeParse({ peer: "mem_a", before: "-1" }).success).toBe(false);
    expect(teamQuery.parse({ peer: "mem_a", before: "123" })).toEqual({ peer: "mem_a", before: 123 });
  });

  it("separa o diretório, as conversas individuais e os grupos no contrato da API", () => {
    const group = randomUUID(), clientId = randomUUID();
    expect(teamQuery.parse({ workspace: "1" })).toEqual({ workspace: "1" });
    expect(teamQuery.parse({ group, before: "3" })).toEqual({ group, before: 3 });
    expect(teamQuery.safeParse({ group, peer: "b" }).success).toBe(false);
    expect(teamQuery.safeParse({ group, workspace: "1" }).success).toBe(false);
    expect(teamPost.parse({ group, clientId, text: " Oi " })).toEqual({ group, clientId, text: "Oi" });
    expect(teamPost.safeParse({ group, clientId, peer: "b", text: "Oi" }).success).toBe(false);
    expect(teamPatch.parse({ group, ids: [1] })).toEqual({ group, ids: [1] });
    expect(teamPatch.safeParse({ group, ids: [1], memberId: "b" }).success).toBe(false);
    expect(teamPatch.safeParse({ group, ids: [] }).success).toBe(false);
  });

  it("aceita até 99 colegas distintos e exige um nome válido para criar um grupo", () => {
    const input = { name: " Vendas ", memberIds: ["b"], clientId: randomUUID() };
    expect(teamPost.parse(input)).toEqual({ ...input, name: "Vendas" });
    const ids = Array.from({ length: 99 }, (_, i) => String(i));
    expect(teamPost.safeParse({ ...input, memberIds: ids }).success).toBe(true);
    for (const extra of [{ name: " " }, { name: "a".repeat(81) }, { name: "A\nB" }, { memberIds: [] },
      { memberIds: ["b", " b "] }, { memberIds: [...ids, "mais"] }, { organizationId: "outra" },
      { creatorId: "outro" }, { clientId: "inválido" }]) {
      expect(teamPost.safeParse({ ...input, ...extra }).success).toBe(false);
    }
  });

  it("limita a confirmação às mensagens indicadas na página", () => {
    const peer = "mem_b";
    expect(teamRead.safeParse({ peer, ids: [12, 13] }).success).toBe(true);
    for (const ids of [[], [0], [-1], [1.5], ["12"], new Array(TEAM_PAGE_SIZE + 1).fill(1)]) {
      expect(teamRead.safeParse({ peer, ids }).success).toBe(false);
    }
    expect(teamRead.safeParse({ peer, ids: [2], recipientId: "outro" }).success).toBe(false);
  });

  it("não entrega avisos nem conteúdo a outro membro, à organização ou a outro CRM", () => {
    const own = vi.fn(), other = vi.fn(), shared = vi.fn();
    const stop = [
      subscribe("crm", shared),
      subscribeTeamUpdates("crm", "ana", own),
      subscribeTeamUpdates("crm", "bia", other),
      subscribeTeamUpdates("crm2", "ana", other),
    ];
    try {
      publishTeamUpdate("crm", "ana");
      expect(own).toHaveBeenCalledExactlyOnceWith();
      expect(shared).not.toHaveBeenCalled();
      expect(other).not.toHaveBeenCalled();
    } finally {
      stop.forEach(clean => clean());
    }
    publishTeamUpdate("crm", "ana");
    expect(own).toHaveBeenCalledTimes(1);
  });

  it("respeita acesso de leitura, operação e ausência de acesso à Caixa", async () => {
    const check = async (access: "read" | "operate" | "none", method: string) => {
      const session: SessionContext = {
        organizationId: "org", role: "member", userId: "user",
        access: { memberId: "me", confidential: true,
          policy: { modules: { inbox: access }, actions: [], scope: "mine", triage: false } },
      };
      const request = new Request("https://crm.test/api/inbox/team", { method });
      return (await authorizeCrmRequest(session, request))?.status;
    };
    for (const method of ["GET", "POST", "PATCH"]) {
      expect(await check("operate", method)).toBeUndefined();
      expect(await check("none", method)).toBe(403);
      expect(await check("read", method)).toBe(method === "POST" ? 403 : undefined);
    }
  });

  it("combina páginas e atualizações fora de ordem sem desfazer uma leitura ou duplicar envios", () => {
    const msg = (id: number, read = false): TeamMessage =>
      ({ id, text: "Oi", mine: true, sentAt: "2026-12-01", read });
    expect(mergeTeamMessages([msg(2, true), msg(3)], [msg(1), msg(2), msg(3, true), msg(4)]))
      .toEqual([msg(1), msg(2, true), msg(3, true), msg(4)]);
  });

  it("busca pelo nome sem acentos e preserva o filtro de não lidas", () => {
    const rows: TeamPeer[] = [
      { id: "1", name: "Márcia", unread: 0, last: null },
      { id: "2", name: "Mário", unread: 2, last: { text: "Márcia", mine: false, sentAt: "2026-12-01" } },
    ];
    expect(searchPeers(rows, " MAR ", false)).toEqual(rows);
    expect(searchPeers(rows, "mar", true)).toEqual([rows[1]]);
    expect(searchPeers(rows, "marcia", false)).toEqual([rows[0]]);
  });
});
