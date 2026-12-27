import { describe, expect, it } from "vitest";
import { firstUnreadId, threadSnapshot } from "@/lib/inbox-reading";

const incoming = (id: string) => ({ id, direction: "in" as const });
const outgoing = (id: string) => ({ id, direction: "out" as const });
const history = [incoming("old"), outgoing("reply"), incoming("start"), outgoing("bot"), incoming("end")];

describe("Posição inicial da conversa", () => {
  it("conta apenas mensagens recebidas, mesmo quando há uma resposta automática no meio", () => {
    expect(firstUnreadId(history, 2)).toBe("start");
    expect(firstUnreadId([...history, outgoing("sent")], 1)).toBe("end");
  });

  it("abre no final se o histórico estiver lido, vazio ou contiver somente envios", () => {
    expect(firstUnreadId(history, 0)).toBeNull();
    expect(firstUnreadId([], 2)).toBeNull();
    expect(firstUnreadId([outgoing("sent")], 1)).toBeNull();
  });

  it("mantém a primeira entrada disponível se parte do histórico não existir mais", () => {
    expect(firstUnreadId([outgoing("sent"), ...history], 9)).toBe("old");
  });

  it("encontra uma pendência além da janela de renderização", () => {
    const items = Array.from({ length: 1000 }, (_, i) => i % 2 ? outgoing(String(i)) : incoming(String(i)));
    expect(firstUnreadId(items, 120)).toBe("760");
  });

  it("não desloca o início nem perde chegadas durante uma consulta parcialmente defasada", () => {
    const live = [incoming("a"), outgoing("b"), incoming("c")];
    const arrivals = new Map(live.map(m => [m.id, m]));
    const { messages, firstUnread } = threadSnapshot([...history, live[0]!], arrivals, 2);
    expect(firstUnread).toBe("start");
    expect(messages).toEqual([...history, ...live]);
  });

  it("em conversa lida, usa a primeira entrada ocorrida durante a abertura", () => {
    const live = [outgoing("a"), incoming("b"), incoming("c")];
    const arrivals = new Map(live.map(m => [m.id, m]));
    expect(threadSnapshot(history, arrivals, 0).firstUnread).toBe("b");
    expect(threadSnapshot([...history, ...live], arrivals, 0).firstUnread).toBe("b");
  });

  it("reaproveita o histórico sem copiar quando não há eventos simultâneos", () => {
    expect(threadSnapshot(history, new Map(), 0).messages).toBe(history);
  });
});
