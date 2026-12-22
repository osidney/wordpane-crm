import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { authorize, exchange, checkConfig, provider } from "./providers";

export async function oauth(
  req: NextRequest,
  platform: string,
  callback: boolean,
) {
  const origin = new URL(getEnv().APP_BASE_URL).origin;
  const redirect = (url: string) =>
    NextResponse.redirect(new URL(url, origin), {
      status: 303,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  const error = (code: string) => redirect("/marketing?adsError=" + code);
  if (platform !== "google" && platform !== "meta") return error("setup");
  const p = provider(platform);
  const session = await getSessionOrNull();
  if (
    !session ||
    session.role !== "owner" ||
    !canUseModule(session, "marketing", true)
  )
    return error("access");
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return error("simulator");
  try {
    checkConfig(p);
  } catch {
    return error("setup");
  }
  const db = getSql(),
    org = session.organizationId,
    user = session.userId;
  if (
    !(
      await db`select 1 from settings_module where organization_id=${org} and module='marketing'`
    ).length
  )
    return error("access");
  const path = "/api/marketing/" + p + "/callback",
    url = origin + path,
    cookie = "marketing-" + p;
  if (!callback) {
    const site = req.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none")
      return error("access");
    const state = randomUUID();
    await db`insert into marketing_authorization(organization_id,provider,state,owner_id,expires_at) values(${org},${p},${state},${user},now()+interval '10 minutes') on conflict (organization_id,provider) do update set state=excluded.state,owner_id=excluded.owner_id,credentials=null,expires_at=excluded.expires_at`;
    const response = redirect(authorize(p, state, url));
    response.cookies.set(cookie, state, {
      path,
      secure: origin.startsWith("https:"),
      sameSite: "lax",
      httpOnly: true,
      maxAge: 600,
    });
    return response;
  }
  const state = req.nextUrl.searchParams.get("state"),
    code = req.nextUrl.searchParams.get("code");
  if (!state || state !== req.cookies.get(cookie)?.value || !code)
    return error("auth");
  const nonce = randomUUID();
  const [claim] =
    await db`update marketing_authorization set state=${nonce} where organization_id=${org} and provider=${p} and owner_id=${user} and state=${state} and expires_at>now() returning organization_id`;
  if (!claim) return error("auth");
  try {
    const creds = encryptSecret(JSON.stringify(await exchange(p, code, url)));
    const [ok] =
      await db`update marketing_authorization set credentials=${JSON.stringify(creds)}::text::jsonb,state=null,expires_at=now()+interval '15 minutes' where organization_id=${org} and provider=${p} and owner_id=${user} and state=${nonce} and expires_at>now() returning organization_id`;
    if (!ok) return error("auth");
    const response = redirect("/marketing?provider=" + p);
    response.cookies.set(cookie, "", { path, maxAge: 0 });
    return response;
  } catch {
    return error("auth");
  }
}
