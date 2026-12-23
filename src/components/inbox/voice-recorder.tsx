"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Check, Headphones, SendHorizontal, Square, Trash2 } from "lucide-react";
import actions from "./reply-actions.module.css";
import { cn } from "@/lib/utils";
import { AudioPlayer, formatoTiempo } from "./audio-player";

/**
 * 044 — Grabar una nota de voz en el compositor, como en WhatsApp.
 *
 * Graba con `MediaRecorder` en lo que dé el navegador: Ogg/Opus (Firefox),
 * WebM/Opus (Chrome, Edge) o MP4/AAC (Safari). El servidor pasa el WebM a Ogg
 * sin recodificar (`src/lib/audio/webm-ogg.ts`), que es lo único que WhatsApp
 * muestra como nota de voz; el MP4 sale como audio normal.
 */

const FORMATOS = [
  { mime: "audio/ogg;codecs=opus", ext: "ogg" },
  { mime: "audio/webm;codecs=opus", ext: "webm" },
  { mime: "audio/mp4", ext: "m4a" },
] as const;

/** Tope de una nota: 15 min a 24 kbps son ~2.7 MB, lejos de los 16 MB de Meta. */
const MAX_SEGUNDOS = 15 * 60;
const NIVELES = 32;

export type NotaGrabada = { archivo: File; segundos: number };

function elegirFormato() {
  if (typeof MediaRecorder === "undefined") return null;
  return FORMATOS.find((f) => MediaRecorder.isTypeSupported(f.mime)) ?? null;
}

function motivoDelError(err: unknown): string {
  const nombre = err instanceof DOMException ? err.name : "";
  if (nombre === "NotAllowedError" || nombre === "SecurityError") {
    return "Autorize o uso do microfone no navegador para gravar mensagens de voz.";
  }
  if (nombre === "NotFoundError" || nombre === "OverconstrainedError") {
    return "Nenhum microfone encontrado neste dispositivo.";
  }
  if (nombre === "NotReadableError") {
    return "Outro aplicativo está usando o microfone. Feche-o e tente novamente.";
  }
  return "Não foi possível iniciar a gravação. Tente novamente.";
}

export function VoiceRecorder({
  onSend,
  onCancel,
  onError,
  sendLabel,
}: {
  /** Devuelve el error a enseñar, o null si salió. */
  onSend: (nota: NotaGrabada) => Promise<string | null>;
  sendLabel?: string;
  onCancel: () => void;
  /** No se pudo grabar: se cierra la grabadora y el compositor dice por qué. */
  onError: (mensaje: string) => void;
}) {
  const [fase, setFase] = useState<"pidiendo" | "grabando" | "lista" | "enviando">("pidiendo");
  const [segundos, setSegundos] = useState(0);
  const [niveles, setNiveles] = useState<number[]>(() => Array(NIVELES).fill(0));
  const [nota, setNota] = useState<NotaGrabada | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recorder = useRef<MediaRecorder | null>(null);
  const flujo = useRef<MediaStream | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const partes = useRef<Blob[]>([]);
  const inicio = useRef(0);
  const alTerminar = useRef<((n: NotaGrabada) => void) | null>(null);
  const descartada = useRef(false);

  function soltarMicrofono() {
    flujo.current?.getTracks().forEach((t) => t.stop());
    flujo.current = null;
    void ctx.current?.close().catch(() => {});
    ctx.current = null;
  }

  useEffect(() => {
    let vivo = true;
    let cuadro = 0;
    let reloj: ReturnType<typeof setInterval> | undefined;
    // En desarrollo React monta dos veces: la segunda grabación vale.
    descartada.current = false;

    (async () => {
      const formato = elegirFormato();
      if (!navigator.mediaDevices?.getUserMedia || !formato) {
        onError(
          window.isSecureContext
            ? "Este navegador não permite gravar áudio. Experimente uma versão atual do Chrome, Edge, Firefox ou Safari."
            : "Abra o CRM usando HTTPS para gravar mensagens de voz."
        );
        return;
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        });
      } catch (err) {
        if (vivo) onError(motivoDelError(err));
        return;
      }
      if (!vivo) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      flujo.current = stream;

      // El nivel del micrófono, para que se vea que está oyendo.
      try {
        const ac = new AudioContext();
        ctx.current = ac;
        const analizador = ac.createAnalyser();
        analizador.fftSize = 512;
        ac.createMediaStreamSource(stream).connect(analizador);
        const datos = new Uint8Array(analizador.fftSize);
        let ultimo = 0;
        const paso = (t: number) => {
          if (t - ultimo > 90) {
            ultimo = t;
            analizador.getByteTimeDomainData(datos);
            let suma = 0;
            for (const v of datos) suma += ((v - 128) / 128) ** 2;
            const rms = Math.min(1, Math.sqrt(suma / datos.length) * 4);
            setNiveles((n) => [...n.slice(1), rms]);
          }
          cuadro = requestAnimationFrame(paso);
        };
        cuadro = requestAnimationFrame(paso);
      } catch {
        // Sin medidor se graba igual.
      }

      const rec = new MediaRecorder(stream, {
        mimeType: formato.mime,
        audioBitsPerSecond: 24000,
      });
      recorder.current = rec;
      partes.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) partes.current.push(e.data);
      };
      rec.onstop = () => {
        cancelAnimationFrame(cuadro);
        if (reloj) clearInterval(reloj);
        const dur = Math.max(1, Math.round((performance.now() - inicio.current) / 1000));
        const tipo = rec.mimeType || formato.mime;
        const archivo = new File(partes.current, `nota-de-voz.${formato.ext}`, { type: tipo });
        soltarMicrofono();
        if (descartada.current) return;
        const n = { archivo, segundos: dur };
        const siguiente = alTerminar.current;
        alTerminar.current = null;
        if (siguiente) siguiente(n);
        else {
          setNota(n);
          setVista(URL.createObjectURL(archivo));
          setFase("lista");
        }
      };
      rec.start(250);
      inicio.current = performance.now();
      setFase("grabando");
      reloj = setInterval(() => {
        const s = Math.floor((performance.now() - inicio.current) / 1000);
        setSegundos(s);
        if (s >= MAX_SEGUNDOS && rec.state === "recording") rec.stop();
      }, 250);
    })();

    return () => {
      vivo = false;
      cancelAnimationFrame(cuadro);
      if (reloj) clearInterval(reloj);
      descartada.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      soltarMicrofono();
    };
    // Se graba una vez al abrir; los callbacks no reinician la grabación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      if (vista) URL.revokeObjectURL(vista);
    },
    [vista]
  );

  function detener(): Promise<NotaGrabada> {
    return new Promise((ok) => {
      if (nota) return ok(nota);
      alTerminar.current = ok;
      if (recorder.current?.state === "recording") recorder.current.stop();
    });
  }

  async function enviar() {
    if (fase === "enviando" || fase === "pidiendo") return;
    const grabada = await detener();
    setNota(grabada);
    setFase("enviando");
    setError(null);
    const err = await onSend(grabada);
    if (err) {
      // Lo grabado no se pierde: queda para escucharlo o reintentar.
      setError(err);
      setVista((v) => v ?? URL.createObjectURL(grabada.archivo));
      setFase("lista");
    }
  }

  function descartar() {
    descartada.current = true;
    if (recorder.current?.state === "recording") recorder.current.stop();
    soltarMicrofono();
    onCancel();
  }

  const recording = fase === "grabando";
  const ready = fase === "lista";
  return (
    <div data-voice-recorder={fase} className={actions.recorder}>
      <div className={cn(actions.caption,recording && actions.active)} role="status">
        {ready ? <Headphones size={17} aria-hidden /> : <AudioLines size={17} aria-hidden />}
        {ready ? "Ouça antes de enviar" : recording ? "Gravando áudio" :
          fase === "pidiendo" ? "Solicitando acesso ao microfone…" :
          sendLabel ? "Preparando áudio…" : "Enviando áudio…"}
      </div>
      <div className={actions.record}>
        <button
          type="button"
          onClick={descartar}
          disabled={fase === "enviando"}
          aria-label="Descartar mensagem de voz"
          title="Descartar"
          className={actions.trash}
        >
          <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.7} />
        </button>

        {fase === "lista" || (fase === "enviando" && vista) ? (
          <AudioPlayer src={vista!} className={actions.preview} />
        ) : (
          <div className={cn(actions.live,recording && actions.active)}>
            {recording && <span className="size-2 shrink-0 rounded-full bg-danger motion-safe:animate-pulse" />}
            <span className="shrink-0 tabular-nums">{formatoTiempo(segundos).padStart(5,"0")}</span>
            <div aria-hidden className="flex h-7 min-w-0 flex-1 items-center justify-evenly gap-px overflow-hidden">
              {niveles.map((n, i) => (
                <span
                  key={i}
                  className="min-w-0 max-w-1 flex-1 rounded-full bg-current opacity-75"
                  style={{ height: `${Math.max(10, Math.round(n * 100))}%` }}
                />
              ))}
            </div>
            {fase === "grabando" && (
              <button
                type="button"
                onClick={() => recorder.current?.state === "recording" && recorder.current.stop()}
                aria-label="Parar e ouvir"
                title="Parar e ouvir antes de enviar"
                className={actions.stop}
              >
                <Square className="h-4 w-4" fill="currentColor" strokeWidth={0} />
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => void enviar()}
          disabled={fase === "pidiendo" || fase === "enviando"}
          aria-label={sendLabel ?? "Enviar mensagem de voz"}
          title={sendLabel ?? "Enviar áudio"}
          className={actions.primary}
        >
          <span>{sendLabel ?? "Enviar áudio"}</span>
          {sendLabel ? <Check size={16} aria-hidden /> : <SendHorizontal size={16} strokeWidth={1.85} aria-hidden />}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
