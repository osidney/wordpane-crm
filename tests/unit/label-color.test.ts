import { expect, it } from "vitest";
import { colors, labelColor, hexPattern } from "@/lib/contact-labels";

it("mantém as cores antigas e restaura a predefinição ao retirar a cor personalizada", () => {
  colors.forEach((expected, color) => {
    expect(labelColor({ color })).toBe(expected);
    expect(labelColor({ color, hex: null })).toBe(expected);
    expect(labelColor({ color, hex: "#eBA106" })).toBe("#eBA106");
  });
});

it.each(["", "#abc", "abc123", "#12345z", "red", "#fff00000", "url(x)"])(
  "rejeita %j e preserva a cor de reserva",
  (hex) => {
    expect(hexPattern.test(hex)).toBe(false);
    expect(labelColor({ color: 2, hex })).toBe(colors[2]);
  },
);
