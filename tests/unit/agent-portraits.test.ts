import { it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, existsSync } from "node:fs";
import { templates } from "@/lib/agent-catalog";
import { Portrait } from "@/components/agent/portrait";

function portrait(template: string, photo?: string, hidePortrait = false) {
  return renderToStaticMarkup(
    createElement(Portrait, {
      className: "size-10",
      policy: { ...templates[0]!.agent.policy!, template, photo, hidePortrait },
    }),
  );
}

it("associa os modelos a retratos locais distintos, incluindo especializações", () => {
  const images = templates.map(({ slug }) => {
    const html = portrait(slug);
    const path = html.match(/url\((\/agent-portraits\/[a-z]+\.webp)\)/)?.[1];
    expect(path, slug).toBeTruthy();
    expect(existsSync("public" + path)).toBe(true);
    const file = readFileSync("public" + path);
    expect(file.readUInt16LE(26) & 0x3fff).toBeGreaterThanOrEqual(400);
    return file.toString("base64");
  });
  expect(new Set(images).size).toBe(109);
  const commercial = templates.filter((t) => t.slug.endsWith("comercial"));
  expect(new Set(commercial.map((t) => portrait(t.slug))).size).toBe(9);
  expect(portrait("atlascomercial")).not.toBe(portrait("atlas"));
  expect(portrait("lia")).toContain("url(/agent-portraits/lia.webp)");
  expect(portrait("atlas")).toContain("url(/agent-portraits/atlas.webp)");
});

it("preserva a escolha de trocar ou ocultar a foto padrão", () => {
  expect(portrait("atlas", undefined, true)).toBe("");
  expect(portrait("atlas", "/minha-foto.jpg")).toContain(
    "url(/minha-foto.jpg)",
  );
  expect(portrait("atlas", "/minha-foto.jpg")).not.toContain("agent-portraits");
});
