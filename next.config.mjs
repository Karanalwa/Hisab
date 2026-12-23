/** @type {import('next').NextConfig} */

// Warn loudly (but don't break the build) when Supabase env is missing —
// e.g. a fresh clone or a preview deploy without env vars. The middleware
// returns a plain 500 for app routes in that state.
for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) {
  if (!process.env[key]) {
    console.warn(
      `[hisab] WARNING: ${key} is not set. The app will not be able to reach Supabase. ` +
        "Copy .env.example to .env.local and fill it in (or set it in your host's env settings)."
    );
  }
}

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // SAMEORIGIN (not DENY) so the public invoice can still be framed by the shop's own site.
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(self)",
  },
];

const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // ESLint config (.eslintrc.json) is shipped; lint runs in CI / `npm run lint`.
  // Keep builds unblocked by lint so a lint nit never stops a hotfix deploy.
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
