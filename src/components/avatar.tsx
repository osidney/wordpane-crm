"use client";

import { useEffect, useState } from "react";
import { avatarColor, cn, initials } from "@/lib/utils";

export function PhotoOverlay({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!failed || failed !== src) return;
    const timer = setTimeout(() => setFailed(null), 600000);
    return () => clearTimeout(timer);
  }, [failed, src]);
  if (!src || src === failed) return null;
  // Regular img supports temporary provider URLs and the user's local thumbnail.
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="" src={src} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(src)}
    className="absolute inset-0 h-full w-full rounded-full object-cover" />;
}

/** Avatar de contacto: iniciales sobre color estable (FR-006). */
export function ContactAvatar({
  name,
  seed,
  src,
  size = "md",
}: {
  name: string;
  /** Semilla del color (id o teléfono): estable para el mismo contacto. */
  seed: string;
  src?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const sizes = {
    sm: "h-7 w-7 text-[10px]",
    md: "h-9 w-9 text-xs",
    lg: "h-12 w-12 text-sm",
  } as const;
  return (
    <div
      className={cn(
        "relative overflow-hidden flex shrink-0 items-center justify-center rounded-full font-semibold text-white",
        sizes[size],
        avatarColor(seed)
      )}
      aria-hidden
    >
      {initials(name)}<PhotoOverlay src={src} />
    </div>
  );
}
