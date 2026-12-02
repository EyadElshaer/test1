import { cache } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { extractConfigurations } from "@/lib/configurations";
import { safeJsonLd } from "@/lib/sanitizer";
import ProductDetailClient from "@/app/products/[slug]/ProductDetailClient";
import ProductCard from "@/components/ProductCard";

    const getProductBySlug = cache(async (slug: string) => {
      return prisma.product.findUnique({
        where: { slug },
        include: {
          category: true,
          images: { orderBy: { displayOrder: "asc" } },
          attributeValues: true,
        },
      });
    });

    export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
      const { slug } = await params;
      const product = await getProductBySlug(slug);

      if(!product || !product.isPublished || product.isArchived) {
        return { title: "Product Not Found" };
}

return {
  title: product.title,
  description:
    product.shortDescription || `Buy genuine ${product.title} digital activation key from PremiKeys.`,
  alternates: {
    canonical: `/products/${product.slug}`,
  },
  openGraph: {
    title: `${product.title} | PremiKeys`,
    description:
      product.shortDescription || `Genuine digital activation key for ${product.title}.`,
    url: `/products/${product.slug}`,
    images: product.images[0] ? [{ url: product.images[0].url, alt: product.title }] : [],
  },
};
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product || !product.isPublished || product.isArchived) {
    notFound();
  }

  // Related products
  const related = await prisma.product.findMany({
    where: {
      categoryId: product.categoryId,
      id: { not: product.id },
      isPublished: true,
      isArchived: false,
    },
    take: 4,
    include: {
      category: { select: { name: true, slug: true } },
      images: { orderBy: { displayOrder: "asc" } },
      attributeValues: true,
    },
  });

  const configs = extractConfigurations(product);
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://premikeys.com").replace(/\/$/, "");
  const productUrl = `${siteUrl}/products/${product.slug}`;
  const firstImage = product.images[0]?.url
    ? (product.images[0].url.startsWith("http") ? product.images[0].url : `${siteUrl}${product.images[0].url}`)
    : `${siteUrl}/images/premikeys-logo.png`;

  const offerPrices = configs.length > 0 ? configs.map((c) => c.salePrice) : [product.salePrice];
  const minPrice = Math.min(...offerPrices);

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.shortDescription || product.description.slice(0, 200),
    image: [firstImage],
    sku: product.id,
    brand: product.platform ? { "@type": "Brand", name: product.platform } : { "@type": "Brand", name: "PremiKeys" },
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "EGP",
      price: minPrice,
      availability:
        product.availability === "OUT_OF_STOCK"
          ? "https://schema.org/OutOfStock"
          : "https://schema.org/InStock",
    },
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
      { "@type": "ListItem", position: 2, name: "Products", item: `${siteUrl}/products` },
      {
        "@type": "ListItem",
        position: 3,
        name: product.category.name,
        item: `${siteUrl}/products?category=${product.category.slug}`,
      },
      { "@type": "ListItem", position: 4, name: product.title, item: productUrl },
    ],
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10 pb-28 sm:pb-12 space-y-12 sm:space-y-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd) }}
      />

      {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="text-xs text-slate-400 flex items-center gap-2">
          <Link href="/" className="hover:text-white">
            Home
          </Link>
          <span>/</span>
          <Link href="/products" className="hover:text-white">
            Products
          </Link>
          <span>/</span>
          <Link
            href={`/products?category=${product.category.slug}`}
            className="hover:text-white text-slate-300"
          >
            {product.category.name}
          </Link>
          <span>/</span>
          <span className="text-cyan-400 truncate max-w-xs">{product.title}</span>
        </nav>

        {/* Interactive Client Product Details (Gallery, Quantity, Add to Cart, Buy Now) */}
        <ProductDetailClient product={product} />

        {/* Related Products */}
        {related.length > 0 && (
          <div className="space-y-6 pt-10 border-t border-white/10">
            <div>
              <span className="text-xs font-bold text-cyan-400 uppercase tracking-widest">
                Similar Activations
              </span>
              <h2 className="text-2xl font-bold text-white mt-1">Related Products</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {(related as any[]).map((item: any) => (
                <ProductCard
                  key={item.id}
                  id={item.id}
                  title={item.title}
                  slug={item.slug}
                  shortDescription={item.shortDescription}
                  salePrice={item.salePrice}
                  originalPrice={item.originalPrice}
                  discountPercent={item.discountPercent}
                  platform={item.platform}
                  productType={item.productType}
                  availability={item.availability}
                  category={item.category}
                  images={item.images}
                  attributeValues={item.attributeValues}
                  configurations={extractConfigurations(item)}
                />
              ))}
            </div>
          </div>
        )}
    </div>
  );
}
