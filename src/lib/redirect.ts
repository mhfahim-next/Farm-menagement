import { NextResponse } from "next/server";
import { sitePath } from "@/lib/safe-path";

/**
 * A redirect from a route handler to a path on this site, sent as a relative
 * Location ("/login?error=link"), so the browser stays on the address it used.
 *
 * Behind a host's proxy (cPanel / Passenger, Nginx) the Node server only knows
 * its own address, so request.url and nextUrl.origin are http://0.0.0.0:3000 and
 * an absolute URL built from them sends people there. (Redirects from
 * src/proxy.ts don't need this: Next.js already makes those relative.)
 * Cookies set with next/headers cookies() are still sent with it.
 */
export function redirectTo(path: string, status: 302 | 303 | 307 = 307) {
  if (!sitePath(path)) throw new Error(`Not a path on this site: ${path}`);
  return new NextResponse(null, { status, headers: { Location: path } });
}
