export const stageColors = [
  ["Verde", "#059669"], ["Azul", "#2563eb"], ["Turquesa", "#0891b2"],
  ["Violeta", "#7c3aed"], ["Rosa", "#db2777"], ["Laranja", "#ea580c"],
  ["Dourado", "#ca8a04"], ["Vermelho", "#dc2626"], ["Cinza", "#64748b"],
] as const;

export const stageEmojis = ["📥", "👋", "💬", "📞", "📅", "🎯", "🔎", "📄", "🤝", "⏳", "🚀", "💰", "🏆", "❌"];

export type StageAppearance = { color: string | null; emoji: string | null };
export const defaultAppearance: StageAppearance = { color: null, emoji: null };

export function isStageEmoji(value: string) {
  return value.length <= 32 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(value)
    && Array.from(new Intl.Segmenter("pt-BR").segment(value)).length === 1;
}
