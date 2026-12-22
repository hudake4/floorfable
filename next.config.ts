import type { NextConfig } from "next";

const PAGE_POLICY = {
  key: "Content-Security-Policy",
  value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
};
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  headers: () => [
    { source: "/:path*", headers: SECURITY_HEADERS },
    { source: "/((?!api/).*)", headers: [PAGE_POLICY] },
  ],
};

export default config;
