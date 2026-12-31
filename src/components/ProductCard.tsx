"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ShoppingCart, ArrowRight, Check } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { extractConfigurations, ProductConfiguration } from "@/lib/configurations";

export interface ProductCardProps {
  id: string;
  title: string;
  slug: string;
  shortDescription?: string | null;
  salePrice: number;
  originalPrice: number;
  discountPercent: number;
  platform?: string | null;
  productType?: string | null;
  availability: string;
  category?: { name: string; slug: string } | null;
  images: { url: string; altText?: string | null }[];
  attributeValues?: { attributeKey: string; value: string }[];
  configurations?: ProductConfiguration[];
}

export default function ProductCard({
  id,
  title,
  slug,
  shortDescription,
  salePrice,
  originalPrice,
  discountPercent,
  platform,
  productType,
  availability,
  category,
  images,
  attributeValues,
  configurations: propConfigs,
}: ProductCardProps) {
  const { addItem } = useCart();
  const [justAdded, setJustAdded] = useState(false);

  const availableConfigs: ProductConfiguration[] =
    propConfigs && propConfigs.length > 0
      ? propConfigs
      : extractConfigurations({ attributeValues });

  const hasMultipleConfigs = availableConfigs.length > 1;
  const [selectedConfigIdx, setSelectedConfigIdx] = useState(0);

  const activeConfig: ProductConfiguration | null =
    availableConfigs.length > 0
      ? availableConfigs[selectedConfigIdx] || availableConfigs[0]
      : null;

  const currentSalePrice = activeConfig ? activeConfig.salePrice : salePrice;
  const currentOriginalPrice = activeConfig ? activeConfig.originalPrice : originalPrice;
  const currentDiscountPercent = activeConfig ? activeConfig.discountPercent : discountPercent;

  const isConfigOutOfStock =
    activeConfig?.isAvailable === false ||
    (activeConfig?.stockQuantity !== undefined && activeConfig.stockQuantity <= 0);
  const isOutOfStock = isConfigOutOfStock || availability === "OUT_OF_STOCK";

  const primaryImage =
    images && images.length > 0 && images[0]?.url
      ? images[0].url
      : "/images/premikeys-logo.png";

  const handleAddToCart = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (isOutOfStock) return;

    addItem(
      {
        productId: id,
        title: title,
        slug: slug,
        image: primaryImage,
        originalPrice: currentOriginalPrice,
        salePrice: currentSalePrice,
        discountPercent: currentDiscountPercent,
        platform: platform || undefined,
        productType: productType || undefined,
        configurationId: activeConfig?.id,
        configurationName: activeConfig ? activeConfig.name : undefined,
      },
      1
    );

    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1400);
  };

  return (
    <article className="glass-card rounded-xl overflow-hidden flex flex-col group relative gpu-layer">
      {/* Studio Image Stage */}
      <Link
        href={`/products/${slug}`}
        aria-label={`View ${title}`}
        className="relative aspect-[4/3] w-full overflow-hidden bg-[#151519] flex items-center justify-center cursor-pointer block border-b border-white/[0.06]"
      >
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(circle at 50% 45%, rgba(255,255,255,0.055) 0%, rgba(21,21,25,0) 72%)",
          }}
          aria-hidden="true"
        />

        <div className="relative w-full h-full p-5 flex items-center justify-center">
          <Image
            src={primaryImage}
            alt={title}
            fill
            className="object-contain p-4 group-hover:scale-[1.03] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] select-none"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            loading="lazy"
            unoptimized={primaryImage.startsWith("data:")}
          />
        </div>

        {/* Clean Top Badges */}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 z-10 pointer-events-none">
          {currentDiscountPercent > 0 && (
            <span className="badge-discount text-[11px] px-2 py-0.5 rounded-md tabular-nums">
              -{currentDiscountPercent}%
            </span>
          )}
          {platform && (
            <span className="badge-platform text-[11px] px-2 py-0.5 rounded-md font-medium backdrop-blur-sm">
              {platform}
            </span>
          )}
        </div>
      </Link>

      {/* Card Body */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          {category && (
            <p className="text-[11px] font-medium text-zinc-500">
              {category.name}
            </p>
          )}
          <Link href={`/products/${slug}`} className="block">
            <h3 className="font-semibold text-[15px] text-white group-hover:text-zinc-200 transition-colors duration-150 line-clamp-1 tracking-[-0.01em]">
              {title}
            </h3>
          </Link>
          {shortDescription && (
            <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
              {shortDescription}
            </p>
          )}
        </div>

        {/* Edition / Configuration Selector */}
        {hasMultipleConfigs && (
          <div className="pt-3 border-t border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-500 font-medium">Edition</span>
              {activeConfig && (
                <span className="text-zinc-300 font-medium truncate max-w-[140px]">
                  {activeConfig.name}
                </span>
              )}
            </div>

            {availableConfigs.length <= 4 ? (
              <div className="flex flex-wrap gap-1.5">
                {availableConfigs.map((cfg, idx) => {
                  const isSelected = selectedConfigIdx === idx;
                  return (
                    <button
                      key={cfg.id || idx}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedConfigIdx(idx);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 active:scale-[0.97] border cursor-pointer select-none ${
                        isSelected
                          ? "bg-white text-zinc-950 border-white"
                          : "bg-white/[0.03] text-zinc-400 border-white/[0.08] hover:border-white/[0.2] hover:text-white"
                      }`}
                      title={`${cfg.name} - ${cfg.salePrice.toLocaleString()} EGP`}
                    >
                      {cfg.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <select
                aria-label={`Select edition for ${title}`}
                value={selectedConfigIdx}
                onChange={(e) => setSelectedConfigIdx(Number(e.target.value))}
                onClick={(e) => e.stopPropagation()}
                className="w-full glass-input px-2.5 py-1.5 rounded-lg text-xs font-medium text-white"
              >
                {availableConfigs.map((cfg, idx) => (
                  <option key={cfg.id || idx} value={idx} className="bg-[#111114] text-white">
                    {cfg.name} — {cfg.salePrice.toLocaleString()} EGP
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Pricing & Actions */}
        <div className="pt-3 border-t border-white/[0.06] space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-lg font-bold text-white tracking-tight tabular-nums font-mono">
                {currentSalePrice.toLocaleString()}{" "}
                <span className="text-[11px] text-zinc-400 font-sans font-medium">EGP</span>
              </span>
              {currentDiscountPercent > 0 && (
                <span className="text-xs text-zinc-500 line-through tabular-nums font-mono">
                  {currentOriginalPrice.toLocaleString()}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-medium shrink-0">
              {isOutOfStock ? (
                <span className="text-red-400 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400" aria-hidden="true" />
                  Out of stock
                </span>
              ) : (
                <span className="text-emerald-400 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  In stock
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isOutOfStock ? (
              <button
                type="button"
                disabled
                className="w-full min-h-[40px] flex items-center justify-center rounded-lg text-xs font-medium bg-white/[0.04] text-zinc-500 border border-white/[0.06] cursor-not-allowed"
              >
                Out of Stock
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleAddToCart}
                  className={`flex-1 min-h-[40px] flex items-center justify-center gap-2 px-3 rounded-lg text-xs font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                    justAdded
                      ? "bg-emerald-600 text-white border border-emerald-500"
                      : "btn-ink"
                  }`}
                  title={
                    activeConfig
                      ? `Add "${activeConfig.name}" to Cart`
                      : "Add to Cart"
                  }
                >
                  {justAdded ? (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Added to Cart</span>
                    </>
                  ) : (
                    <>
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>Add to Cart</span>
                    </>
                  )}
                </button>

                <Link
                  href={`/products/${slug}`}
                  aria-label={`View details for ${title}`}
                  className="min-w-[40px] min-h-[40px] rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.08] hover:border-white/[0.2] text-zinc-400 hover:text-white transition-colors duration-150 active:scale-[0.97] flex items-center justify-center shrink-0"
                  title="View full specifications and activation guide"
                >
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
