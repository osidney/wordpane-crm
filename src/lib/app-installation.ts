/** Never put credentials, parameters, fragments or a login token into a discovery QR. */
export function installationOrigin(base: string): string | null {
  try {
    const url = new URL(base);
    return url.protocol === "https:" && !url.username && !url.password && url.hostname !== "localhost"
      && url.hostname !== "[::1]" && !url.hostname.startsWith("127.") ? url.origin : null;
  } catch {
    return null;
  }
}

export function deviceName(agent: string | null): string {
  const ua = agent ?? "";
  const native = /^WordPane CRM \/ (android|ios|macos|windows)$/i.exec(ua)?.[1]?.toLowerCase();
  if (native) {
    const platform: Record<string, string> = { android: "Android", ios: "iOS", macos: "macOS", windows: "Windows" };
    return "WordPane CRM · " + platform[native];
  }
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|Android|Windows|Macintosh|Linux/i.exec(ua)?.[0];
  const browser = /Edg(A|iOS)?\//.test(ua) ? "Edge"
    : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /Chrome|CriOS/.test(ua) ? "Chrome"
    : /Safari/.test(ua) ? "Safari" : null;
  return [browser, os === "Macintosh" ? "macOS" : os].filter(Boolean).join(" · ") || "Dispositivo";
}
