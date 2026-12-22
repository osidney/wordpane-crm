"use client";
import { useRef, useState, useActionState } from "react";
import { Camera, X, Upload } from "lucide-react";
import { updatePicture } from "./account-actions";
import { Feedback } from "@/components/customer-portal/forms";
import css from "./account.module.css";
export function AvatarImage({
  src,
  initials,
  size,
}: {
  src: string | null;
  initials: string;
  size: number;
}) {
  const [failed, setFailed] = useState("");
  return (
    <span
      className={css.avatar}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {src && failed !== src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          alt=""
          onError={() => setFailed(src)}
        />
      ) : (
        initials
      )}
    </span>
  );
}

export function PhotoEditor({
  custom,
  whatsapp,
}: {
  custom: boolean;
  whatsapp: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, submit, pending] = useActionState(updatePicture, {});
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  function reset() {
    setPreview("");
    setError("");
  }
  return (
    <>
      <button
        type="button"
        className={css.edit}
        onClick={() => ref.current?.showModal()}
      >
        <Camera size={17} />
        Alterar foto
      </button>
      <dialog
        className={css.dialog}
        ref={ref}
        aria-labelledby="portal-photo-title"
        onClose={reset}
      >
        <div className={css.row}>
          <h2 id="portal-photo-title">Foto do perfil</h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={() => ref.current?.close()}
          >
            <X />
          </button>
        </div>
        <p>
          {whatsapp ? "A foto do WhatsApp é usada quando disponível. " : ""}Uma
          foto personalizada aparece apenas no seu acesso ao portal.
        </p>
        <form onSubmit={reset} action={submit} className={css.form}>
          {preview && <AvatarImage src={preview} initials="" size={96} />}
          <label className={css.edit}>
            <Upload size={16} />
            Escolher foto
            <input
              type="file"
              name="photo"
              required
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                reset();
                if (!f) return;
                if (
                  !["image/jpeg", "image/png", "image/webp"].includes(f.type)
                ) {
                  e.target.value = "";
                  setError("Escolha JPG, PNG ou WebP.");
                  return;
                }
                if (f.size > 819200) {
                  e.target.value = "";
                  setError(
                    "O arquivo excede 800 KB. Escolha uma imagem menor.",
                  );
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => setPreview(String(reader.result));
                reader.readAsDataURL(f);
              }}
            />
          </label>
          <small>JPG, PNG ou WebP de até 800 KB.</small>
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            !preview && <Feedback state={state} />
          )}
          <button className="portal-button" disabled={pending || !preview}>
            Salvar foto
          </button>
        </form>
        {custom && (
          <form onSubmit={reset} action={submit}>
            <input type="hidden" name="remove" value="1" />
            <button className={css.edit} disabled={pending}>
              {whatsapp
                ? "Voltar à foto do WhatsApp"
                : "Remover foto personalizada"}
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
