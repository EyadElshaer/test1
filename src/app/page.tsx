import Link from "next/link";
import prisma from "@/lib/prisma";
import { safeJsonLd } from "@/lib/sanitizer";
import ProductCard from "@/components/ProductCard";
import {
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Receipt,
  CreditCard,
  MonitorCheck,
} from "lucide-react";

// Ensure page always fetches the latest live products from PostgreSQL without stale cache
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function HomePage() {
  let allProducts: Awaited<ReturnType<typeof prisma.product.findMany<{
    include: {
      category: { select: { name: true; slug: true } };
      images: true;
      attributeValues: true;
    };
  }>>> = [];
  let settingsRecords: Array<{ key: string; value: string }> = [];

  try {
    const dbTimeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Database query timed out")), 5000)
    );
    [allProducts, settingsRecords] = await Promise.race([
      Promise.all([
        prisma.product.findMany({
          where: {
            isPublished: true,
            isArchived: false,
          },
          orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
          include: {
            category: { select: { name: true, slug: true } },
            images: { orderBy: { displayOrder: "asc" } },
            attributeValues: true,
          },
        }),
        prisma.storeSetting.findMany({
          where: {
            key: {
              in: ["hero_heading", "hero_subheading", "store_name", "contact_email"],
            },
          },
          select: { key: true, value: true },
        }),
      ]),
      dbTimeout,
    ]);
  } catch (err) {
    console.error("Failed to load homepage catalog from database:", err);
  }

  const featuredProducts = allProducts.filter((p) => p.isFeatured);
  const regularProducts = allProducts.filter((p) => !p.isFeatured);
  const displayCatalogProducts =
    featuredProducts.length > 0 && regularProducts.length > 0
      ? regularProducts
      : allProducts;

  const settings: Record<string, string> = {};
  for (const s of settingsRecords) {
    settings[s.key] = s.value;
  }

  const customHeading = settings.hero_heading;
  const customSubheading = settings.hero_subheading;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://premikeys.com").replace(/\/$/, "");

  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: settings.store_name || "PremiKeys",
    url: siteUrl,
    logo: `${siteUrl}/images/premikeys-logo.png`,
    email: settings.contact_email || "support@premikeys.com",
  };
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: settings.store_name || "PremiKeys",
    url: siteUrl,
    potentialAction: {
      "@type": "SearchAction",
      target: `${siteUrl}/products?search={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  const fulfillmentSteps = [
    {
      icon: MonitorCheck,
      title: "Select your software edition",
      description:
        "Choose Windows 11, Microsoft Office, or security software and pick the exact edition or device count you need.",
    },
    {
      icon: CreditCard,
      title: "Transfer the exact order total",
      description:
        "Send payment through InstaPay, Vodafone Cash, or Bank Wire using the verified destination details at checkout.",
    },
    {
      icon: Receipt,
      title: "Upload your transfer receipt",
      description:
        "Attach a clear screenshot of your transfer confirmation. No forced account creation is required to place an order.",
    },
    {
      icon: KeyRound,
      title: "Receive your verified license key",
      description:
        "Our team confirms the transfer and unlocks your genuine activation key directly inside your order tracking portal.",
    },
  ];

  return (
    <div className="space-y-24 sm:space-y-28 pb-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(organizationJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(websiteJsonLd) }}
      />

      {/* HERO SECTION - Asymmetric Editorial Split */}
      <section className="relative overflow-hidden border-b border-white/[0.08]">
        <div className="absolute inset-0 hero-grid-bg pointer-events-none" aria-hidden="true" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 lg:py-28 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left Editorial Column */}
            <div className="lg:col-span-7 space-y-7">
              <h1 className="animate-rise text-4xl sm:text-5xl lg:text-[3.75rem] font-bold text-white tracking-[-0.035em] leading-[1.06]">
                {customHeading ? (
                  customHeading
                ) : (
                  <>
                    Genuine software licenses,{" "}
                    <span className="text-zinc-400">verified and delivered.</span>
                  </>
                )}
              </h1>

              <p
                className="animate-rise text-base sm:text-lg text-zinc-400 max-w-xl leading-relaxed"
                style={{ animationDelay: "60ms" }}
              >
                {customSubheading ||
                  "Official activation keys for Windows 11, Microsoft Office, and professional software. Pay via InstaPay, Vodafone Cash, or Bank Wire with verified manual fulfillment and real-time order tracking."}
              </p>

              <div
                className="animate-rise flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1"
                style={{ animationDelay: "110ms" }}
              >
                <Link
                  href="/products"
                  className="group min-h-[48px] px-7 rounded-lg font-semibold text-sm btn-ink inline-flex items-center justify-center gap-2"
                >
                  <span>Browse Catalog</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                </Link>

                <Link
                  href="/my-orders"
                  className="min-h-[48px] px-7 rounded-lg font-medium text-sm btn-secondary inline-flex items-center justify-center gap-2"
                >
                  <span>Track an Order</span>
                </Link>
              </div>

              {/* Clean Hairline Fact Strip */}
              <div
                className="animate-rise pt-6 border-t border-white/[0.08] flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs text-zinc-400"
                style={{ animationDelay: "160ms" }}
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden="true" />
                  <span>Direct publisher activation</span>
                </span>
                <span className="hidden sm:inline text-white/15" aria-hidden="true">|</span>
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>InstaPay &amp; Wallet verified</span>
                </span>
                <span className="hidden sm:inline text-white/15" aria-hidden="true">|</span>
                <span className="inline-flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-zinc-300 shrink-0" aria-hidden="true" />
                  <span>Zero hidden fees</span>
                </span>
              </div>
            </div>

            {/* Right Column - Live Fulfillment Preview Surface */}
            <div className="lg:col-span-5 animate-rise" style={{ animationDelay: "120ms" }}>
              <div className="rounded-2xl bg-[#111114] border border-white/[0.1] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] overflow-hidden">
                {/* Panel Header */}
                <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#141418] flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                    <span className="text-xs font-mono font-medium text-zinc-300">
                      Order Fulfillment Portal
                    </span>
                  </div>
                  <span className="status-badge-done px-2.5 py-0.5 rounded-md text-[11px] font-semibold">
                    Verified
                  </span>
                </div>

                {/* Order Summary Content */}
                <div className="p-5 sm:p-6 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-zinc-500 font-medium">Licensed Software</p>
                      <p className="text-base font-semibold text-white mt-0.5">
                        Windows 11 Pro Retail
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Global Activation · 1 PC Lifetime
                      </p>
                    </div>
                    <span className="text-xs font-mono text-zinc-400 bg-white/[0.04] border border-white/[0.08] px-2.5 py-1 rounded-md shrink-0">
                      #PK-8492
                    </span>
                  </div>

                  {/* Key Release Box */}
                  <div className="rounded-xl bg-[#09090b] border border-white/[0.08] p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400 font-medium">Released Activation Key</span>
                      <span className="text-emerald-400 font-medium">Ready to activate</span>
                    </div>
                    <div className="font-mono text-sm sm:text-[15px] tracking-wider text-white select-all py-1">
                      W269N-WFGWX-YVC9B-4J6C9-•••••
                    </div>
                  </div>

                  {/* Verification Metadata */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="rounded-lg bg-[#16161a] border border-white/[0.06] px-3.5 py-2.5">
                      <p className="text-[11px] text-zinc-500">Payment Method</p>
                      <p className="text-xs font-medium text-zinc-200 mt-0.5">InstaPay Transfer</p>
                    </div>
                    <div className="rounded-lg bg-[#16161a] border border-white/[0.06] px-3.5 py-2.5">
                      <p className="text-[11px] text-zinc-500">Fulfillment</p>
                      <p className="text-xs font-medium text-zinc-200 mt-0.5">Portal + Email Guide</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURED PRODUCTS */}
      {featuredProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div className="space-y-1.5">
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-[-0.025em]">
                Featured Licenses
              </h2>
              <p className="text-sm text-zinc-400">
                Most requested operating systems, office suites, and professional keys.
              </p>
            </div>
            <Link
              href="/products"
              className="group inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
            >
              <span>View all products</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {featuredProducts.map((product) => (
              <ProductCard
                key={product.id}
                id={product.id}
                title={product.title}
                slug={product.slug}
                shortDescription={product.shortDescription}
                salePrice={product.salePrice}
                originalPrice={product.originalPrice}
                discountPercent={product.discountPercent}
                platform={product.platform}
                productType={product.productType}
                availability={product.availability}
                category={product.category}
                images={product.images}
                attributeValues={product.attributeValues}
              />
            ))}
          </div>
        </section>
      )}

      {/* SOFTWARE CATALOG */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-[-0.025em]">
              Software Catalog
            </h2>
            <p className="text-sm text-zinc-400">
              All currently available digital keys and software subscriptions.
            </p>
          </div>
          <Link
            href="/products"
            className="group inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
          >
            <span>Browse full catalog</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
        </div>

        {displayCatalogProducts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {displayCatalogProducts.map((product) => (
              <ProductCard
                key={product.id}
                id={product.id}
                title={product.title}
                slug={product.slug}
                shortDescription={product.shortDescription}
                salePrice={product.salePrice}
                originalPrice={product.originalPrice}
                discountPercent={product.discountPercent}
                platform={product.platform}
                productType={product.productType}
                availability={product.availability}
                category={product.category}
                images={product.images}
                attributeValues={product.attributeValues}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-12 text-center space-y-4">
            <p className="text-zinc-400 text-sm">No products available right now.</p>
            <Link
              href="/products"
              className="btn-secondary px-5 py-2.5 rounded-lg text-xs font-semibold inline-block"
            >
              Browse Catalog
            </Link>
          </div>
        )}
      </section>

      {/* HOW VERIFICATION WORKS - Architectural Split Ledger */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="border-t border-white/[0.08] pt-16 sm:pt-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-[-0.025em] leading-tight">
              How manual payment verification works
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed max-w-md">
              We support local Egyptian payment transfers including InstaPay, Vodafone Cash, and Bank Wire. Every transfer receipt is checked by our team before releasing your license key.
            </p>
            <div className="pt-2">
              <Link
                href="/my-orders"
                className="group inline-flex items-center gap-2 text-sm font-medium text-white hover:text-zinc-300 transition-colors"
              >
                <span>Check an existing order</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {fulfillmentSteps.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="py-6 flex items-start gap-4 sm:gap-5"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#111114] border border-white/[0.1] flex items-center justify-center text-zinc-200 shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-white">
                      {step.title}
                    </h3>
                    <p className="text-sm text-zinc-400 leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* CLOSING CTA BAND */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-[#111114] border border-white/[0.08] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-[-0.025em]">
              Ready to activate genuine software?
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Explore verified Windows 11, Microsoft Office, and security keys with direct transfer confirmation and activation support.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <Link
              href="/products"
              className="group min-h-[46px] px-6 rounded-lg font-semibold text-sm btn-ink inline-flex items-center justify-center gap-2"
            >
              <span>Explore Catalog</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/faq"
              className="min-h-[46px] px-6 rounded-lg font-medium text-sm btn-secondary inline-flex items-center justify-center"
            >
              Read FAQ
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
