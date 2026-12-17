import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

export async function proxy(request: NextRequest) {
  // Hanya memeriksa keberadaan cookie secara optimistik, BUKAN keabsahan sesi.
  // Pengamanan sebenarnya ditegakkan di DAL (lib/dal.ts), Server Action, dan Route Handler.
  if (!getSessionCookie(request)) {
    const urlMasuk = new URL("/masuk", request.url);
    urlMasuk.searchParams.set("dari", request.nextUrl.pathname);
    return NextResponse.redirect(urlMasuk);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dasbor/:path*", "/admin/:path*", "/katalog/tambah"],
};
