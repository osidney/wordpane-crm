import { afterEach, expect, it, vi } from "vitest";
import { subscribeEvents } from "@/components/use-events";

class Stream extends EventTarget {
  static OPEN = 1;
  static CLOSED = 2;
  static instances: Stream[] = [];
  readyState = Stream.OPEN;
  onerror?: () => void;
  onopen?: () => void;
  close = vi.fn(() => { this.readyState = Stream.CLOSED; });
  constructor() {
    super();
    Stream.instances.push(this);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("compartilha um fluxo entre menu, funil e card e reconecta apenas uma vez", () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("EventSource", Stream);
  const listener = () => ({current:{onPipelineUpdated:vi.fn(), onReconnect:vi.fn(), onMessageNew:vi.fn()}});
  const menu = listener(), board = listener(), card = listener();
  const offMenu = subscribeEvents(menu), offBoard = subscribeEvents(board), offCard = subscribeEvents(card);
  try {
    expect(Stream.instances).toHaveLength(1);
    const first = Stream.instances[0]!;
    first.dispatchEvent(new MessageEvent("pipeline.updated", {data:"{}"}));
    for (const sub of [menu,board,card]) expect(sub.current.onPipelineUpdated).toHaveBeenCalledExactlyOnceWith();
    offCard();
    expect(first.close).not.toHaveBeenCalled();
    const payload = {conversationId:"test", message:{id:123}};
    first.dispatchEvent(new MessageEvent("message.new", {data:JSON.stringify(payload)}));
    expect(menu.current.onMessageNew).toHaveBeenCalledWith(payload);
    expect(card.current.onMessageNew).not.toHaveBeenCalled();
    first.readyState = Stream.CLOSED;
    first.onerror?.();
    vi.runAllTimers();
    expect(Stream.instances).toHaveLength(2);
    const second = Stream.instances[1]!;
    second.onopen?.();
    expect(board.current.onReconnect).toHaveBeenCalledOnce();
    expect(menu.current.onReconnect).toHaveBeenCalledOnce();
    expect(card.current.onReconnect).not.toHaveBeenCalled();
    offBoard();
    expect(second.close).not.toHaveBeenCalled();
    offMenu();
    expect(second.close).toHaveBeenCalledOnce();
  } finally {
    offMenu();
    offBoard();
    offCard();
  }
});
