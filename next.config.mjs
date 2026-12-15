/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.NODE_ENV === "development" &&
  process.env.PRIVY_TEST_DOUBLE === "1"
    ? {
        devIndicators: false,
        turbopack: {
          resolveAlias: {
            "@privy-io/react-auth": "./tests/privy.tsx",
            "@privy-io/react-auth/solana": "./tests/privy.tsx",
          },
        },
      }
    : {}),
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;
