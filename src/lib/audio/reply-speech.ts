import type { VoiceSettings } from "./voice-settings";

const link = /(?:https?:\/\/|www\.)\S+/giu;
const writtenDetails = /(?:R\$|\d+[.,]\d{2}\b|\b(?:código|senha|pin|boleto)\b|https?:\/\/|www\.|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|```|\b(?:pix copia e cola|linha digitável)\b)/iu;

function spokenText(input: string) {
  return input.replace(link, " ").replace(/[*_~`#]/g, "").replace(/\s+/g, " ").trim();
}

export function firstName(name?: string) {
  const candidate = name?.trim().split(/\s+/)[0];
  return candidate && /^\p{Lu}?\p{L}[\p{L}\p{M}'’-]{0,27}$/u.test(candidate) ? candidate : "";
}

export function planSpokenReply(input: {
  settings: VoiceSettings; incomingAudio: boolean; spokeBefore: boolean;
  agent: string; name?: string; text: string; speechText?: string;
}) {
  const { settings, incomingAudio, spokeBefore } = input;
  const introduce = settings.introduction === "always" || (settings.introduction === "first" && !spokeBefore);
  if (settings.mode === "off" || settings.mode==="label" || (settings.mode === "incoming" && !incomingAudio &&
      !(settings.introduceOnText && !spokeBefore && introduce))) return null;

  const needsWrittenCopy = settings.output === "both" || writtenDetails.test(input.text);
  const candidate = spokenText(needsWrittenCopy && input.speechText ? input.speechText : input.text);
  if (!candidate) return null;

  const sentences = Array.from(new Intl.Segmenter("pt-BR", { granularity: "sentence" }).segment(candidate), s => s.segment.trim());
  const short = needsWrittenCopy && candidate.length > 300;
  let voice = candidate;
  if (short) {
    voice = "";
    for (const sentence of sentences) {
      if (voice.length + sentence.length > 280) break;
      voice = [voice, sentence].filter(Boolean).join(" ");
    }
  }
  if (!voice && !introduce) return null;
  const name = firstName(input.name);
  const agent = spokenText(input.agent).slice(0, 100) || "assistente virtual";
  const identity = agent.startsWith("assistente virtual ") ? "o " + agent : agent + ", assistente virtual";
  const greeting = introduce ? `Olá${name ? ", " + name : ""}! Sou ${identity}.` : "";
  const body = introduce ? voice.replace(/^(?:olá|oi)(?:,?\s+[^!?.]{1,28})?[!?.]\s*/iu, "") : voice;
  const ending = needsWrittenCopy && !/\b(?:por escrito|por texto|em texto)\b/iu.test(body.slice(-150))
    ? "Vou enviar os detalhes por escrito." : "";
  const speech = [greeting, body, ending].filter(Boolean).join(" ");
  if (!speech || speech.length > 3500) return null;
  return { speech, sendWritten: needsWrittenCopy };
}
