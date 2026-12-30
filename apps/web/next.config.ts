import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  transpilePackages: ["@fab-dashboard/scheduling"],
  // The site lived under /beta until v1.0, and its links are in bookmarks and
  // messages. Temporary on purpose: a browser keeps a permanent redirect after
  // the server stops sending it. The account login is the one page that did not
  // keep its name, because /login is the shared password's.
  //
  // `/beta` HAS A LINE OF ITS OWN although `:path*` matches it too. With nothing
  // to put in the pattern the server sends an empty Location, measured on
  // `next start`, and a browser goes nowhere on one. The config tester
  // normalizes that away, so moved-address.test.ts cannot see it.
  async redirects() {
    return [
      { source: "/beta", destination: "/", permanent: false },
      { source: "/beta/login", destination: "/signin", permanent: false },
      { source: "/beta/:path*", destination: "/:path*", permanent: false },
    ];
  },
  // The address of a shared flow is the link itself. Its page says no-referrer
  // too, but a browser asks for the fonts, styles and scripts before it reads
  // that, and those requests carried the address.
  async headers() {
    return [{ source: "/share/:path+", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }];
  },
  experimental: {
    // Proxy (this Next.js version's renamed Middleware) buffers the entire
    // request body in memory to allow re-reading it in both proxy.ts and the
    // route handler, capped at 10MB by default — larger GDS uploads were
    // silently truncated mid-multipart-boundary, corrupting the form data.
    // Match nginx's client_max_body_size (1G) so this isn't the tighter cap,
    // and MAX_LAYOUT_BYTES so a file over the cap is refused by the handler
    // with a 413 rather than arriving truncated.
    //
    // It is not larger than that because of the buffering above: the whole body
    // sits in the server's heap for the length of the request, and a 509 MB
    // layout through this path measured 3.49 GiB peak RSS.
    proxyClientMaxBodySize: "1gb",
  },
};

export default nextConfig;
