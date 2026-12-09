import type { BetterAuthOptions } from "better-auth";

export function strictBrowserAuthEnabled(): boolean {
  return process.env.CRM_STRICT_BROWSER_AUTH === "true";
}

export function hostOnlyCookieAttributes(appBaseUrl: string) {
  if (new URL(appBaseUrl).protocol !== "https:") {
    throw new Error("CRM_STRICT_BROWSER_AUTH exige APP_BASE_URL com HTTPS.");
  }
  return { secure: true, httpOnly: true, path: "/" } as const;
}

export function hostOnlyAuthCookies(appBaseUrl: string): BetterAuthOptions["advanced"] {
  return {
    // Better Auth acrescenta __Secure- ao nome quando esta opção está ativa.
    useSecureCookies: false,
    cookiePrefix: "__Host-wordpane",
    crossSubDomainCookies: { enabled: false },
    defaultCookieAttributes: hostOnlyCookieAttributes(appBaseUrl),
  };
}

export function browserSessionWriteAllowed(request: Request, appBaseUrl: string | undefined): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
  if (!appBaseUrl) return false;
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite !== null && fetchSite !== "same-origin") return false;

  try {
    const canonical = new URL(appBaseUrl);
    if (canonical.protocol !== "https:") return false;
    const origin = request.headers.get("origin");
    if (origin !== null) return origin === canonical.origin;
    const referer = request.headers.get("referer");
    return referer ? new URL(referer).origin === canonical.origin : false;
  } catch {
    return false;
  }
}
