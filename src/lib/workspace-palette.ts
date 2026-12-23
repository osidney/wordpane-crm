import { z } from "zod";
const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((t) => t.toLowerCase());
export const paletteSchema = z
  .object({
    menu: hex,
    advisor: hex,
    selection: hex.optional(),
    text: hex.optional(),
    icon: hex.optional(),
    incoming: hex.optional(),
    outgoing: hex.optional(),
  })
  .strict();
export type Palette = z.infer<typeof paletteSchema>;
export const palettePresets = [
  ["WordPane", "#00d164", "#0b302b", "#008456"],
  ["Oceano", "#1458ba", "#102544", "#1a59aa"],
  ["Terracota", "#aa4326", "#3a221c", "#ab492d"],
  ["Ametista", "#6a45b3", "#271e40", "#7244b6"],
  ["Petróleo", "#166072", "#112f39", "#126679"],
] as const;
export const defaultPalette: Palette = {
  menu: palettePresets[0][2],
  advisor: palettePresets[0][3],
};
export const updatePaletteSchema = z
  .object({ accent: hex, palette: paletteSchema.nullable() })
  .strict();
