/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The shared packages ship raw TypeScript rather than a build step, so Next has
  // to compile them the same way it compiles app code.
  transpilePackages: ['@volatility/core', '@volatility/theme'],
};

export default nextConfig;
