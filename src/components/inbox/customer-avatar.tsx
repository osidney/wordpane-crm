"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ContactAvatar } from "@/components/avatar";
import { PhotoCache } from "./photo-cache";

const Photos = createContext<PhotoCache | null>(null);

export function InboxPhotos({ children }: { children: ReactNode }) {
  const [cache] = useState(() => new PhotoCache());
  return <Photos.Provider value={cache}>{children}</Photos.Provider>;
}

export function CustomerAvatar({ name, seed, size, channel }: React.ComponentProps<typeof ContactAvatar> & { channel?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const shared = useContext(Photos);
  const [cache] = useState(() => shared ?? new PhotoCache());
  const [photo, setPhoto] = useState<{ id: string; url: string | null } | null>(null);
  const enabled = !channel || channel === "instagram" || channel === "whatsapp";
  useEffect(() => {
    if (!root.current || !enabled) return;
    let visible = false;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      const token = ++generation;
      clearTimeout(timer);
      if (!visible || document.hidden) return;
      const entry = await cache.load(seed, channel);
      if (generation !== token) return;
      setPhoto({ id: seed, url: entry.url });
      timer = setTimeout(refresh, Math.max(1000, entry.expires - Date.now()));
    }
    const observer = new IntersectionObserver(entries => {
      visible = entries.at(-1)?.isIntersecting ?? false;
      void refresh();
    });
    observer.observe(root.current);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      ++generation;
      observer.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      clearTimeout(timer);
    };
  }, [cache, seed, enabled, channel]);
  const url = photo?.id === seed ? photo.url : cache.peek(seed)?.url;
  return <span ref={root} className="inline-flex shrink-0"><ContactAvatar name={name} seed={seed} size={size} src={enabled ? url : null} /></span>;
}
