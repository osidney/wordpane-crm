/**
 * 042 — Qué imagen acepta el compositor cuando llega del portapapeles (y, 043,
 * de un arrastre): una sola, JPEG/PNG/WebP, hasta 5 MB. Son los límites de
 * imagen de la Cloud API, los mismos que `MEDIA_LIMITS.image` del servidor
 * (una prueba los ata); aquí se adelantan para no subir algo que se va a
 * rechazar ni pisar el adjunto que ya estaba.
 */
export const IMAGEN_ADJUNTA = {
  maxBytes: 5 * 1024 * 1024,
  mimes: /^image\/(jpeg|png|webp)$/,
} as const;

export const PDF_MAX_BYTES = 100 * 1024 * 1024;

/** El portapapeles sigue siendo solo para imágenes. Soltar admite también PDF. */
export function validarAdjunto(
  files: readonly File[],
  origen: "paste" | "drop"
): { ok: true; file: File } | { ok: false; error: string } {
  const drop = origen === "drop";
  if (files.length !== 1) {
    return { ok: false, error: drop ? "Arraste um arquivo por vez." : "Cole uma imagem por vez." };
  }
  const file = files[0]!;
  // Alguns navegadores não identificam o tipo de arquivos arrastados do sistema.
  const generic = !file.type || file.type === "application/octet-stream";
  if (drop && (file.type === "application/pdf" || (generic && /\.pdf$/i.test(file.name)))) {
    if (!file.size) return { ok: false, error: "O PDF está vazio." };
    if (file.size > PDF_MAX_BYTES) return { ok: false, error: "O PDF passa do limite de 100 MB." };
    return {
      ok: true,
      file: generic ? new File([file], file.name, { type: "application/pdf", lastModified: file.lastModified }) : file,
    };
  }
  if (!IMAGEN_ADJUNTA.mimes.test(file.type)) {
    return { ok: false, error: drop ? "Arraste um PDF ou uma imagem JPEG, PNG ou WebP." : "Cole uma imagem JPEG, PNG ou WebP." };
  }
  if (file.size > IMAGEN_ADJUNTA.maxBytes) {
    return { ok: false, error: "A imagem passa do limite de 5 MB do WhatsApp." };
  }
  return { ok: true, file };
}
