import { describe, expect, it } from "vitest";
import { linkThreadReplies } from "@/server/mailbox/thread-timeline";

describe("reply links in the visible mailbox history", () => {
  it("uses the closest visible reference and keeps internal headers out of the response", () => {
    expect(linkThreadReplies([
      { id: "first", internetId: "<first@example.test>", refs: [] },
      { id: "second", internetId: "<second@example.test>", refs: ["<first@example.test>"] },
      {
        id: "third",
        internetId: "<third@example.test>",
        refs: ["<first@example.test>", "<second@example.test>", "<hidden@example.test>", "<third@example.test>"],
      },
      { id: "draft", internetId: null, refs: ["<hidden@example.test>"] },
    ])).toEqual([
      { id: "first", replyToId: null },
      { id: "second", replyToId: "first" },
      { id: "third", replyToId: "second" },
      { id: "draft", replyToId: null },
    ]);
  });
});
