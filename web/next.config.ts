import type {NextConfig} from "next";

const config: NextConfig = {
  poweredByHeader: false,
  turbopack: {root: process.cwd()},
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        {key: "Referrer-Policy", value: "no-referrer"},
        {key: "X-Content-Type-Options", value: "nosniff"},
      ],
    }];
  },
};

export default config;
