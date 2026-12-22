import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { SocialThread } from "@/components/inbox/social-thread";
import { Thread } from "@/components/inbox/zernio-inbox";
import { chatSurface } from "@/components/inbox/chat-layout";
import type { InboxEmail } from "@/lib/zernio-inbox";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/server/marketing/inbox-social", () => ({}));
vi.mock("@/components/inbox/message-thread", () => ({
  MessageThread: () => null,
}));

const thread = { id: "example", name: "Teste", preview: "Olá", proof: "local" };
function checkSurface(html: string) {
  expect(html).toContain(`class="${chatSurface}"`);
  expect(html).not.toContain("data-fundo-conversa=");
  expect(html).not.toContain("bg-gradient-to-br");
}

it.each(["comments", "mentions", "reviews"] as const)(
  "herda a aparência da caixa em %s",
  (section) => {
    const row: InboxEmail = {
      ...thread,
      key: "local",
      account: { platform: "instagram", name: "Exemplo", accountId: "1" },
      social: {
        section,
        source: "local",
        history: [],
        demo: true,
        writable: true,
        item: { id: "1", author: "Teste", text: "Olá", at: "" },
      },
    };
    checkSurface(
      renderToStaticMarkup(
        createElement(SocialThread, {
          row,
          back: vi.fn(),
          box: {
            rows: [row],
            notice: "",
            refresh: vi.fn(),
            drafts: { current: new Map() },
          },
        }),
      ),
    );
  },
);

it.each(["linkedin", "threads", "telegram"] as const)(
  "herda a aparência da caixa nos directs de %s",
  (channel) => {
    checkSurface(
      renderToStaticMarkup(
        createElement(Thread, {
          accountId: "1",
          channel,
          thread,
          refreshList: vi.fn(),
        }),
      ),
    );
  },
);
