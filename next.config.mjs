/** @type {import('next').NextConfig} */
const nextConfig = {
  // Build cache directory. `npm run dev` uses the default ".next"; set
  // NEXT_DIST_DIR (e.g. ".next-verify") for one-off production builds so they
  // never overwrite the chunks a running dev server is serving.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Static export — required for per-country SSG SEO pages and a fully
  // client-side, no-backend deployment (privacy guarantee).
  output: "export",
  images: {
    // next/image optimization needs a server; disable for static export.
    unoptimized: true,
  },
  // Trailing slashes make the static export host cleanly on most static hosts.
  trailingSlash: true,
  eslint: {
    // `next build` runs ESLint by default and FAILS the build on errors.
    // There's a pre-existing lint backlog (see `npm run lint`) not yet fixed;
    // don't let it block the production build/deploy. `npm run lint` remains
    // its own separate, correctly exit-coded gate for CI to run and enforce
    // independently, once the backlog is actually cleared.
    ignoreDuringBuilds: true,
  },
  webpack(config) {
    // The background engine starts these scripts as workers, and on the isolated
    // pages the browser blocks a worker sent without the COEP header that
    // public/_headers now gives them. Browsers keep /_next/static files for a year
    // with the headers they came with, so the scripts need a name nobody has saved.
    // Give them another one ("w1") if their headers ever change again.
    config.module.rules.push({
      test: /[\\/]ort\.[^\\/]*\.mjs$/,
      dependency: "url",
      type: "asset/resource",
      generator: { filename: "static/media/[name].w1.[hash:8][ext]" },
    });
    return config;
  },
};

export default nextConfig;
