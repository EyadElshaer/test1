import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://premikeys.com").replace(/\/$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/products", "/faq", "/contact", "/privacy-policy", "/terms-of-service", "/refund-policy", "/cookie-policy"],
        disallow: [
          "/admin",
          "/admin/",
          "/api/",
          "/account",
          "/account/",
          "/checkout",
          "/cart",
          "/login",
          "/register",
          "/my-orders",
          "/order-confirmation/",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
