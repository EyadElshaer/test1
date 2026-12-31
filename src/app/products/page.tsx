"use client";

import React, { useEffect, useState, useTransition, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import ProductCard from "@/components/ProductCard";
import {
  Search,
  RotateCcw,
  X,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

interface PublicCategory {
  id: string;
  name: string;
  slug: string;
  _count?: { products: number };
}

function ProductsCatalogContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const currentSearch = searchParams.get("search") || "";
  const currentCategory = searchParams.get("category") || "ALL";
  const currentSort = searchParams.get("sort") || "featured";
  const currentPage = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);

  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [searchInput, setSearchInput] = useState(currentSearch);

  useEffect(() => {
    setSearchInput(currentSearch);
  }, [currentSearch]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/categories", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.categories)) {
          setCategories(data.categories);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const loadProducts = useCallback(
    (signal?: AbortSignal) => {
      setIsLoading(true);
      setFetchError("");
      const query = new URLSearchParams(searchParams.toString());
      fetch(`/api/products?${query.toString()}`, { signal })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((data) => {
          if (data.success) {
            setProducts(data.products || []);
            setTotalCount(data.pagination?.total || 0);
            setTotalPages(Math.max(1, data.pagination?.totalPages || 1));
          } else {
            setFetchError(data.error || "Unable to load products.");
          }
        })
        .catch((err) => {
          if (err?.name === "AbortError") return;
          console.error("Error loading products:", err);
          setFetchError("Could not connect to catalog service. Please retry.");
        })
        .finally(() => {
          if (!signal?.aborted) setIsLoading(false);
        });
    },
    [searchParams]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadProducts(controller.signal);
    return () => controller.abort();
  }, [loadProducts]);

  const updateQuery = (key: string, value: string | null, resetPage = true) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === null || value === "" || value === "ALL") {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    if (resetPage) {
      params.delete("page");
    }
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/products?${qs}` : "/products");
    });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateQuery("search", searchInput.trim());
  };

  const resetSearch = () => {
    setSearchInput("");
    router.push("/products");
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 border-b border-white/[0.08] pb-7">
        <div className="space-y-1.5">
          <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-[-0.03em]">
            Software Catalog
          </h1>
          <p className="text-sm text-zinc-400 max-w-xl">
            Genuine Windows 11 keys, Microsoft Office suites, and digital licenses with verified manual transfer fulfillment.
          </p>
        </div>

        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="flex gap-2 max-w-md w-full" role="search">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search digital products"
              placeholder="Search Windows, Office, software..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full glass-input pl-10 pr-9 py-2.5 rounded-lg text-sm placeholder:text-zinc-500"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => {
                  setSearchInput("");
                  updateQuery("search", null);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="px-5 py-2.5 rounded-lg text-xs font-semibold btn-ink shrink-0 cursor-pointer"
          >
            Search
          </button>
        </form>
      </div>

      {/* Category Filter Pills */}
      {categories.length > 0 && (
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
          role="navigation"
          aria-label="Product categories"
        >
          <button
            type="button"
            onClick={() => updateQuery("category", "ALL")}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors shrink-0 cursor-pointer ${
              currentCategory === "ALL"
                ? "bg-white text-zinc-950 border-white"
                : "bg-[#111114] border-white/[0.08] text-zinc-400 hover:text-white hover:border-white/[0.18]"
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => {
            const isActive = currentCategory === cat.slug || currentCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => updateQuery("category", cat.slug)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors shrink-0 cursor-pointer ${
                  isActive
                    ? "bg-white text-zinc-950 border-white"
                    : "bg-[#111114] border-white/[0.08] text-zinc-400 hover:text-white hover:border-white/[0.18]"
                }`}
              >
                {cat.name}
                {typeof cat._count?.products === "number" ? ` (${cat._count.products})` : ""}
              </button>
            );
          })}
        </div>
      )}

      {/* Control Bar */}
      <div className="flex items-center justify-between gap-4 bg-[#111114] px-4 py-3 rounded-xl border border-white/[0.08]">
        <span className="text-xs text-zinc-400 tabular-nums">
          Showing <strong className="text-white font-semibold">{products.length}</strong> of{" "}
          <strong className="text-white font-semibold">{totalCount}</strong> products
        </span>

        <div className="flex items-center gap-2">
          <label htmlFor="catalog-sort" className="text-xs text-zinc-400 hidden sm:inline">
            Sort by:
          </label>
          <select
            id="catalog-sort"
            aria-label="Sort products"
            value={currentSort}
            onChange={(e) => updateQuery("sort", e.target.value)}
            className="glass-input px-3 py-2 rounded-lg text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <option value="featured" className="bg-[#111114]">Featured</option>
            <option value="newest" className="bg-[#111114]">Newest Added</option>
            <option value="price-asc" className="bg-[#111114]">Price: Low to High</option>
            <option value="price-desc" className="bg-[#111114]">Price: High to Low</option>
            <option value="name" className="bg-[#111114]">Alphabetical (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Products Grid */}
      <div>
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {[...Array(8)].map((_, i) => (
              <div
                key={i}
                className="rounded-xl bg-[#111114] border border-white/[0.08] p-4 space-y-4 skeleton-shimmer h-80 gpu-layer"
              >
                <div className="h-44 bg-white/[0.04] rounded-lg" />
                <div className="h-4 bg-white/[0.04] rounded w-3/4" />
                <div className="h-4 bg-white/[0.04] rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : fetchError ? (
          <div className="p-10 text-center rounded-xl bg-[#111114] border border-red-500/20 space-y-4">
            <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 mx-auto flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Failed to load catalog</h2>
              <p className="text-xs text-zinc-400 mt-1">{fetchError}</p>
            </div>
            <button
              type="button"
              onClick={() => loadProducts()}
              className="px-5 py-2.5 rounded-lg btn-secondary text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="p-12 text-center rounded-xl bg-[#111114] border border-white/[0.08] space-y-4">
            <div className="w-14 h-14 rounded-xl bg-[#18181b] border border-white/[0.08] text-zinc-400 mx-auto flex items-center justify-center">
              <Search className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">No products found</h2>
              <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
                Try clearing your filters or adjusting your search terms.
              </p>
            </div>
            <button
              type="button"
              onClick={resetSearch}
              className="px-5 py-2.5 rounded-lg btn-secondary text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {products.map((product) => (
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
                  configurations={product.configurations}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <nav aria-label="Catalog pagination" className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={currentPage <= 1 || isPending}
                  onClick={() => updateQuery("page", String(Math.max(1, currentPage - 1)), false)}
                  className="px-3.5 py-2 rounded-lg btn-secondary text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                <span className="px-3 py-1.5 text-xs text-zinc-400 font-mono tabular-nums">
                  Page <strong className="text-white">{currentPage}</strong> of{" "}
                  <strong className="text-white">{totalPages}</strong>
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages || isPending}
                  onClick={() => updateQuery("page", String(Math.min(totalPages, currentPage + 1)), false)}
                  className="px-3.5 py-2 rounded-lg btn-secondary text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>
              </nav>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 py-16 text-center text-zinc-400 text-sm">
          Loading catalog...
        </div>
      }
    >
      <ProductsCatalogContent />
    </Suspense>
  );
}
