import { z } from "zod";

export const voiceModes = {
  off: "Desativado",
  incoming: "Quando a última mensagem do cliente for um áudio",
  label: "Somente contatos com a etiqueta selecionada",
  always: "Em todas as respostas da IA no WhatsApp",
} as const;

const elevenId = z.string().trim().regex(/^[\w-]{1,100}$/, "Selecione um modelo e uma voz.");
export const voiceSelection = z.object({
  provider:z.enum(["elevenlabs","google","openai","openrouter"]).optional(),
  connection:z.uuid().optional(),
  speed:z.number().min(.7).max(1.2).optional(),
  rate:z.number().min(0).max(100000).optional(),
  style:z.string().trim().max(200).optional(),
  model:z.string().trim().regex(/^[a-zA-Z0-9_][\w./:-]{0,140}$/),
  voiceId: elevenId,
  apiKey: z.string().trim().max(512).optional(),
});

export const voiceSettingsInput = voiceSelection.extend({
  mode: z.enum(["off", "incoming", "always","label"]),
  labelId:z.uuid().optional(),
  manual:z.boolean().optional(),
  output: z.enum(["audio", "both"]),
  introduction: z.enum(["off", "first", "always"]),
  introduceOnText: z.boolean(),
});

export type VoiceSettings = Omit<z.infer<typeof voiceSettingsInput>, "apiKey">;
export const voiceDefaults: VoiceSettings = {
  mode: "off", output: "both", introduction: "first", introduceOnText: false,
  model: "eleven_flash_v2_5", voiceId: "",
};
