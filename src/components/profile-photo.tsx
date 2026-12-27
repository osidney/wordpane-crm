"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { ContactAvatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { CalendarDays, Camera, Mail, ShieldCheck } from "lucide-react";
import styles from "./profile.module.css";

async function thumbnail(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw new Error("Escolha uma imagem JPG, PNG ou WebP de até 8 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível abrir a imagem.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 160, 160);
    const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 160, 160);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    bitmap.close();
  }
}

export type ProfileIdentity = { name: string; photo: string; custom: boolean; role: string; since: string; email: string };

export function ProfilePhoto({ name, photo, custom, role, since, email }: ProfileIdentity) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const router = useRouter();
  async function change(file: File | null) {
    setBusy(true);
    try {
      const image = file ? await thumbnail(file) : null;
      const result = await authClient.updateUser({ image });
      if (result.error) throw new Error("Não foi possível salvar a foto.");
      router.refresh();
      setNotice(file ? "Foto atualizada." : "Gravatar ativado.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Não foi possível ler a imagem.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <section className={styles.identity} aria-label="Foto do perfil e identificação">
      <div className={styles.portrait}>
        <ContactAvatar name={name} seed={name} src={photo} size="lg" />
      </div>
      <div className="min-w-0">
        <div className={styles.headline}>
          <h2>{name}</h2>
          <span><ShieldCheck size={15} aria-hidden />{role}</span>
        </div>
        <div className={styles.info}>
          <span><Mail size={15} aria-hidden />{email}</span>
          <span><CalendarDays size={15} aria-hidden />No CRM desde {since}</span>
        </div>
      </div>
      <div className={styles.photoActions}>
        <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="Selecionar foto" onChange={e => { const file = e.target.files?.[0]; if (file) void change(file); }} />
        <Button disabled={busy} onClick={() => input.current?.click()} title="JPG, PNG ou WebP de até 8 MB">
          <Camera size={17} aria-hidden />{busy ? "Salvando…" : "Alterar foto"}
        </Button>
        {custom && <Button variant="outline" disabled={busy} onClick={() => void change(null)}
          title="Voltar a usar a foto vinculada ao seu e-mail">Usar Gravatar</Button>}
      </div>
      <p role="status" className="col-span-full text-sm empty:hidden">{notice}</p>
    </section>
  );
}
