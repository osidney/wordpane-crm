import { describe, expect, it } from "vitest";
import { sanitizeTaskRichText } from "@/server/tasks/rich-text";

describe("task rich text", () => {
  it("keeps editor formatting and removes unsafe markup and invalid links", () => {
    const html = '<h3>Plano</h3><ol start="2"><li><u><strong>Revisar</strong></u></li></ol>'
      + '<p><a href="https://example.test/" target="_self">Referência</a>'
      + '<img src="https://example.test/image" onload="void 0"><a href="ftp://example.test/">Outro</a></p>';
    expect(sanitizeTaskRichText(html)).toBe(
      '<h3>Plano</h3><ol start="2"><li><u><strong>Revisar</strong></u></li></ol>'
      + '<p><a href="https://example.test/" target="_blank" rel="noopener noreferrer">Referência</a>Outro</p>',
    );
  });

  it("keeps empty HTML optional for plain-text clients", () => {
    expect(sanitizeTaskRichText(undefined)).toBeNull();
  });
});
