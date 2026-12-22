type Video = { provider: string; src: string; kind: "iframe" | "video" };
export function academyVideo(value: string): Video | null {
  let u: URL;
  try {
    u = new URL(value.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port)
    return null;
  const host = u.hostname.replace(/^www\./, ""),
    path = u.pathname.replace(/\/$/, ""),
    params = u.searchParams;
  const frame = (provider: string, src: string): Video => ({
    provider,
    src,
    kind: "iframe",
  });
  if (
    [
      "youtube.com",
      "m.youtube.com",
      "youtu.be",
      "youtube-nocookie.com",
    ].includes(host)
  ) {
    const id =
      host === "youtu.be"
        ? path.slice(1)
        : path === "/watch"
          ? params.get("v")
          : path.match(/^\/(?:embed|shorts|live)\/([\w-]+)$/)?.[1];
    return id && /^[\w-]{11}$/.test(id)
      ? frame(
          "YouTube",
          "https://www.youtube-nocookie.com/embed/" +
            id +
            "?enablejsapi=1&playsinline=1",
        )
      : null;
  }
  if (["vimeo.com", "player.vimeo.com"].includes(host)) {
    const m = path.match(/^\/(?:video\/)?(\d+)(?:\/([a-zA-Z0-9]+))?$/);
    const hash = params.get("h") ?? m?.[2];
    return m && (!hash || /^[a-zA-Z0-9]+$/.test(hash))
      ? frame(
          "Vimeo",
          "https://player.vimeo.com/video/" +
            m[1] +
            "?" +
            (hash ? "h=" + hash + "&" : "") +
            "dnt=1",
        )
      : null;
  }
  if (
    [
      "iframe.mediadelivery.net",
      "player.mediadelivery.net",
      "video.bunnycdn.com",
    ].includes(host)
  ) {
    const m = path.match(
      /^\/(?:embed|play)\/(\d+)\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i,
    );
    if (!m) return null;
    const q = new URLSearchParams({
      autoplay: "false",
      preload: "false",
      responsive: "true",
    });
    for (const k of ["token", "expires"])
      if (params.has(k)) q.set(k, params.get(k)!);
    return frame(
      "Bunny Stream",
      "https://" +
        (host === "iframe.mediadelivery.net"
          ? host
          : "player.mediadelivery.net") +
        "/embed/" +
        m[1] +
        "/" +
        m[2] +
        "?" +
        q,
    );
  }
  if (
    /^(?:customer-[a-z0-9-]+\.cloudflarestream\.com|iframe\.videodelivery\.net)$/.test(
      host,
    )
  ) {
    const id = path.match(/^\/([a-f0-9]{32})(?:\/iframe)?$/i)?.[1];
    if (id)
      return frame(
        "Cloudflare Stream",
        u.origin + "/" + id + (host.startsWith("customer-") ? "/iframe" : ""),
      );
  }
  return /\.mp4$/i.test(u.pathname)
    ? { provider: "MP4", src: u.href, kind: "video" }
    : null;
}
