"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Image, ImageUp, Trash2 } from "lucide-react";
import type { Branding } from "@/lib/branding";
import {
  FAVICON_MIMES,
  MAX_FAVICON_BYTES,
} from "@/lib/favicon";
import { Button } from "@/components/ui/button";
import { CustomizationHeading } from "./customization-heading";
import styles from "./customization.module.css";

export function FaviconCard({ branding }: { branding: Branding }) {
  return (
    <section className={styles.panel}>
      <CustomizationHeading icon={Image} title="Imagens da marca"
        description="Os arquivos são aplicados assim que o envio termina." />
      <div className={styles.body}>
        <BrandUpload asset="logo" branding={branding} />
        <BrandUpload asset="favicon" branding={branding} />
        <p className={styles.hint}>PNG, SVG, ICO, JPEG ou WebP de até {MAX_FAVICON_BYTES / 1024} KB por arquivo.</p>
      </div>
    </section>
  );
}

function BrandUpload({ branding, asset }: { branding: Branding; asset: "logo" | "favicon" }) {
  const horizontal = asset === "logo";
  const endpoint = horizontal ? "/api/settings/branding/favicon?asset=logo" : "/api/settings/branding/favicon";
  const label = horizontal ? "logo" : "ícone";
  const actual = branding[asset];
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function subir(file: File) {
    setError(null);
    if (file.size > MAX_FAVICON_BYTES) {
      setError(
        `A imagem pode ter no máximo ${Math.round(MAX_FAVICON_BYTES / 1024)} KB.`
      );
      return;
    }
    setSubiendo(true);
    const res = await fetch(endpoint, {
      method: "PUT",
      headers: { "content-type": file.type || "application/octet-stream" },
      body: file,
    }).catch(() => null);
    setSubiendo(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "Não foi possível enviar a imagem");
      return;
    }
    router.refresh(); // el layout raíz vuelve a emitir el <link rel="icon">
  }

  async function quitar() {
    setError(null);
    setSubiendo(true);
    const res = await fetch(endpoint, {
      method: "DELETE",
    }).catch(() => null);
    setSubiendo(false);
    if (!res?.ok) {
      setError("Não foi possível remover a imagem");
      return;
    }
    router.refresh();
  }

  return (
    <div className="grid gap-2 border-b pb-4">
        <h3 className="text-sm font-semibold">{horizontal ? "Logo horizontal" : "Ícone da empresa"}</h3>
        <p className={styles.hint}>{horizontal
          ? "Menu aberto e login. Use uma imagem que funcione em fundos claros e escuros. Sem arquivo, o CRM combina o ícone e o nome ou usa a marca padrão."
          : "Menu recolhido e aba do navegador. Prefira uma imagem quadrada com fundo transparente."}</p>
        <input
          aria-label={horizontal ? "Logo horizontal" : "Ícone da empresa"}
          ref={input}
          type="file"
          accept={FAVICON_MIMES.join(",")}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            // Se limpia el valor para que subir el MISMO archivo dos veces
            // vuelva a disparar el evento.
            e.target.value = "";
            if (f) void subir(f);
          }}
        />

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={subiendo}
            onClick={() => input.current?.click()}
          >
            <ImageUp className="h-4 w-4" />
            {subiendo ? "Enviando…" : (actual ? "Alterar " : "Enviar ") + label}
          </Button>
          {actual && (
            <Button aria-label={`Remover ${label}`} variant="ghost" disabled={subiendo} onClick={() => void quitar()}>
              <Trash2 className="h-4 w-4" /> Remover
            </Button>
          )}
        </div>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
