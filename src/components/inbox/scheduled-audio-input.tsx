"use client";

import { useEffect, useState } from "react";
import { Mic, Paperclip, Trash2 } from "lucide-react";
import { scheduledAudioMaxBytes, scheduledAudioTypes } from "@/lib/audio/scheduled";
import { Button } from "@/components/ui/button";
import { AudioPlayer } from "./audio-player";
import { VoiceRecorder } from "./voice-recorder";

export type AudioDraft = { file: File; voice: boolean };

export function ScheduledAudioInput({ audio, onChange, onError, disabled }: {
  audio: AudioDraft | null;
  onChange: (audio: AudioDraft | null) => void;
  onError: (error: string) => void;
  disabled: boolean;
}) {
  const [recording, setRecording] = useState(false);
  const [preview, setPreview] = useState<string>();
  const file = audio?.file;
  useEffect(() => {
    if (!file) {
      setPreview(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (recording) return <VoiceRecorder
    sendLabel="Usar esta gravação"
    onCancel={() => setRecording(false)}
    onError={message => { setRecording(false); onError(message); }}
    onSend={async ({ archivo }) => {
      if (!archivo.size) return "A gravação está vazia. Grave novamente.";
      if (archivo.size > scheduledAudioMaxBytes) return "O áudio pode ter até 16 MB.";
      onChange({ file: archivo, voice: true });
      setRecording(false);
      return null;
    }}
  />;

  return <div className="space-y-3">
    {file ? <div className="min-w-0 rounded-xl border bg-muted px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 break-all font-medium">{file.name}</p>
        <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange(null)}>
          <Trash2 size={15} aria-hidden /> Remover
        </Button>
      </div>
      {preview && <AudioPlayer src={preview} className="my-1 w-full" />}
    </div> : <div className="flex flex-wrap gap-2.5">
      <Button type="button" variant="outline" disabled={disabled} onClick={() => { onError(""); setRecording(true); }}>
        <Mic size={16} aria-hidden /> Gravar áudio
      </Button>
      <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-border-strong px-4 font-semibold hover:bg-secondary focus-within:ring-2 focus-within:ring-brand-soft has-[:disabled]:pointer-events-none has-[:disabled]:opacity-50">
        <input className="sr-only" type="file" disabled={disabled} accept={scheduledAudioTypes} onChange={event => {
          const uploaded = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!uploaded) return;
          if (!uploaded.size) return onError("Este arquivo está vazio.");
          if (uploaded.size > scheduledAudioMaxBytes) return onError("O áudio pode ter até 16 MB.");
          onChange({ file: uploaded, voice: false });
        }} />
        <Paperclip size={16} aria-hidden /> Anexar áudio
      </label>
    </div>}
    <p className="text-xs text-text-3">Até 16 MB. No WhatsApp oficial, o áudio requer uma janela de atendimento aberta na hora do envio.</p>
  </div>;
}
