import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async redirects() {
    return [
      { source: "/cart", destination: "/newcart", permanent: false },
      { source: "/checkout", destination: "/newcheckout", permanent: false },
      {
        source: "/checkout/payment-processing",
        destination: "/newcheckout/payment-processing",
        permanent: false,
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "stealdeals-public-assets.s3.ap-southeast-1.amazonaws.com",
        port: "",
        pathname: "/surprise-bags/**",
        search: "",
      },
    ],
  },
};

export default nextConfig;
