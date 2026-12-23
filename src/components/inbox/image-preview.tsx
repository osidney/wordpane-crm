"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, X } from "lucide-react";
import { useModalDialog } from "@/components/ui/crm-dialog";

type Picture = { src: string; alt: string; allowTab?: boolean };

function Viewer({ src, alt, allowTab, close }: Picture & { close: () => void }) {
  const dialog = useModalDialog();
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="Visualizar imagem"
      className="m-auto overflow-hidden rounded-2xl bg-slate-950 text-white shadow-xl backdrop:bg-black/70"
      style={{ width: "94vw", maxWidth: "1440px", height: "90dvh", maxHeight: "94dvh" }}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        event.stopPropagation();
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-white/15 px-4 py-2 text-sm">
          <span className="min-w-0 flex-1 truncate">{alt}</span>
          {allowTab && (
            <a href={src} target="_blank" rel="noreferrer noopener" className="inline-flex shrink-0 items-center gap-2 rounded-lg p-2 hover:bg-white/10">
              <ExternalLink size={16} /> Abrir em nova aba
            </a>
          )}
          <button type="button" data-dialog-autofocus aria-label="Fechar imagem" className="rounded-lg p-2 hover:bg-white/10" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="min-h-0 w-full flex-1 object-contain" />
      </div>
    </dialog>,
    document.body,
  );
}

export function ImagePreview({ className, preview, ...picture }: Picture & { className: string; preview?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" title="Ver imagem completa" aria-label={"Ampliar imagem · " + picture.alt}
        className="block max-w-full shrink-0 cursor-zoom-in rounded-md" onClick={event => {
          event.stopPropagation();
          setOpen(true);
        }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview ?? picture.src} decoding="async" onError={event => { if (preview && event.currentTarget.getAttribute("src") === preview) event.currentTarget.src = picture.src; }} alt={picture.alt} className={className} loading="lazy" />
      </button>
      {open && <Viewer {...picture} close={() => setOpen(false)} />}
    </>
  );
}
