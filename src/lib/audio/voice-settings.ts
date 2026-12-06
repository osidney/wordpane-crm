import { z } from "zod";

export const voiceModes = {
  off: "Desativado",
  incoming: "Quando a última mensagem do cliente for um áudio",
  always: "Em todas as respostas da IA no WhatsApp",
} as const;

const elevenId = z.string().trim().regex(/^[\w-]{1,100}$/, "Selecione um modelo e uma voz.");
export const voiceSelection = z.object({
  model: elevenId,
  voiceId: elevenId,
  apiKey: z.string().trim().max(512).optional(),
});

export const voiceSettingsInput = voiceSelection.extend({
  mode: z.enum(["off", "incoming", "always"]),
  output: z.enum(["audio", "both"]),
  introduction: z.enum(["off", "first", "always"]),
  introduceOnText: z.boolean(),
});

export type VoiceSettings = Omit<z.infer<typeof voiceSettingsInput>, "apiKey">;
export const voiceDefaults: VoiceSettings = {
  mode: "off", output: "both", introduction: "first", introduceOnText: false,
  model: "eleven_flash_v2_5", voiceId: "",
};
