"use client";

import { useEffect, useRef, useState } from "react";
import { ContactAvatar } from "@/components/avatar";

export function CustomerAvatar({ name, seed, size, channel }: React.ComponentProps<typeof ContactAvatar> & { channel?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const [photo, setPhoto] = useState<{ id: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!root.current || (channel && channel !== "instagram" && channel !== "whatsapp")) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const res = await fetch("/api/contacts/" + encodeURIComponent(seed) + "/photo", { signal: controller.signal });
        if (res.ok) {
          const { url } = await res.json();
          if (!controller.signal.aborted) setPhoto({ id: seed, url });
        }
      } catch { /* Keep the current photo while the network recovers. */ }
      if (!controller.signal.aborted) timer = setTimeout(load, 600000);
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer.disconnect(); void load(); }
    });
    observer.observe(root.current);
    return () => { observer.disconnect(); controller.abort(); clearTimeout(timer); };
  }, [seed, channel]);
  return <span ref={root} className="inline-flex shrink-0"><ContactAvatar name={name} seed={seed} size={size} src={photo?.id === seed ? photo.url : null} /></span>;
}
