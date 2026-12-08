import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, verifyAdminSessionToken } from "@/lib/admin-session";

/**
 * Admin middleware: gate /admin/* pages behind the signed admin session cookie.
 *
 * The cookie is set by /api/admin/login after PIN validation. API routes
 * under /api/admin/* do their OWN auth check via `requireAdmin()` so they
 * can also accept an X-Admin-Pin header for tools like curl or Postman.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Only gate /admin/* pages — not the /admin/login page itself.
  if (!pathname.startsWith("/admin") || pathname.startsWith("/admin/login")) {
    return NextResponse.next();
  }

  const hasSession = await verifyAdminSessionToken(
    request.cookies.get(ADMIN_COOKIE)?.value,
  );
  if (hasSession) {
    // /admin has no page of its own: send it to the dashboard.
    if (pathname === "/admin" || pathname === "/admin/") {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/dashboard";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = "/admin/login";
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/admin/:path*"],
};
