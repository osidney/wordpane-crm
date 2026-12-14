import { sonidoActivado } from "@/components/avisos-de-mensajes";
import type { Alerts } from "@/lib/settings-center";
export function playAlert(prefs: Alerts) {
  if (!sonidoActivado() || prefs.tone === "Sem som" || !prefs.volume) return;
  try {
    const ctx = new AudioContext(),
      tone = ctx.createOscillator(),
      gain = ctx.createGain();
    tone.frequency.value = prefs.tone === "Suave" ? 610 : 860;
    gain.gain.value = 0.0006 * prefs.volume;
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24);
    tone.connect(gain).connect(ctx.destination);
    tone.onended = () => {
      void ctx.close();
    };
    tone.start();
    tone.stop(ctx.currentTime + 0.25);
  } catch {
    /* Áudio indisponível neste navegador. */
  }
}
