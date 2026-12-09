import { NextResponse, type NextRequest } from "next/server";
import { browserSessionWriteAllowed, strictBrowserAuthEnabled } from "@/lib/auth/browser-boundary";

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (
    strictBrowserAuthEnabled() &&
    (path === "/portal" || path.startsWith("/portal/")) &&
    !browserSessionWriteAllowed(request, process.env.APP_BASE_URL)
  ) {
    return new NextResponse("A solicitação deve partir do portal deste CRM.", { status: 403 });
  }
  const headers = new Headers(request.headers);
  headers.set("x-crm-page", path);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!api/|_next/|.*\\..*).*)"],
};
