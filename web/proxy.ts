// Every page is sent with a Content-Security-Policy: the site loads nothing from anyone else, and talks only to itself
// and one public testnet node. Scripts need this request's nonce.
import {NextResponse, type NextRequest} from "next/server";
import {DEFAULT_RPC_URL} from "@/lib/deployment";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const node = new URL(process.env.NEXT_PUBLIC_RPC_URL || DEFAULT_RPC_URL).origin;
  const csp = [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the proof be computed in the browser.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "worker-src 'self' blob: data:",
    `connect-src 'self' data: blob: ${node}${dev ? " ws:" : ""}`,
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const response = NextResponse.next({request: {headers}});
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  matcher: [{source: "/((?!api|_next/static|_next/image|zk/|lists/|icon.svg|causes.json).*)"}],
};
