"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { X, Trash2, Plus, Minus, ArrowRight, Tag, ShoppingBag, ShieldCheck } from "lucide-react";
import { useCart } from "@/context/CartContext";

export default function CartDrawer() {
  const {
    items,
    itemCount,
    subtotal,
    promoDiscount,
    total,
    appliedPromo,
    updateQuantity,
    removeItem,
    clearCart,
    applyPromo,
    removePromo,
    isCartOpen,
    setIsCartOpen,
  } = useCart();

  const [promoInput, setPromoInput] = useState("");
  const [promoError, setPromoError] = useState("");
  const [promoSuccess, setPromoSuccess] = useState("");
  const [isApplying, setIsApplying] = useState(false);

  useEffect(() => {
    if (isCartOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isCartOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isCartOpen) {
        setIsCartOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCartOpen, setIsCartOpen]);

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoError("");
    setPromoSuccess("");
    if (!promoInput.trim()) return;

    setIsApplying(true);
    const res = await applyPromo(promoInput);
    setIsApplying(false);

    if (res.success) {
      setPromoSuccess(res.message);
      setPromoInput("");
    } else {
      setPromoError(res.message);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 overflow-hidden transition-[visibility] duration-300 ${
        isCartOpen ? "pointer-events-auto visible" : "pointer-events-none invisible"
      }`}
      aria-hidden={!isCartOpen}
    >
      <div
        onClick={() => setIsCartOpen(false)}
        className={`absolute inset-0 bg-black/75 backdrop-blur-xs transition-opacity duration-300 ease-out ${
          isCartOpen ? "opacity-100" : "opacity-0"
        }`}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-0 sm:pl-10">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Shopping Cart"
          className={`w-screen max-w-full sm:max-w-md bg-[#0c0c0f] border-l border-white/[0.1] text-white flex flex-col shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] transform-gpu ${
            isCartOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          {/* Header */}
          <div className="p-5 border-b border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#16161a] border border-white/[0.08] text-zinc-200 flex items-center justify-center">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-semibold text-base text-white">Your Cart</h2>
                <span className="text-xs text-zinc-400 block tabular-nums">
                  {itemCount} {itemCount === 1 ? "item" : "items"}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsCartOpen(false)}
              className="min-w-[40px] min-h-[40px] rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors active:scale-[0.96] cursor-pointer flex items-center justify-center"
              aria-label="Close Cart"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Items */}
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4">
                <div className="w-14 h-14 rounded-xl bg-[#141418] border border-white/[0.08] flex items-center justify-center text-zinc-500">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-white">Your cart is empty</h3>
                  <p className="text-xs text-zinc-400 max-w-xs leading-relaxed">
                    Browse our catalog of Windows, Microsoft Office, and professional software licenses.
                  </p>
                </div>
                <Link
                  href="/products"
                  onClick={() => setIsCartOpen(false)}
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold btn-ink"
                >
                  Browse Catalog
                </Link>
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={`${item.productId}_${item.configurationId || "default"}`}
                  className="p-3.5 rounded-xl bg-[#111114] border border-white/[0.08] flex gap-3.5 relative group hover:border-white/[0.15] transition-colors duration-150"
                >
                  <Link
                    href={`/products/${item.slug}`}
                    onClick={() => setIsCartOpen(false)}
                    className="relative w-16 h-16 sm:w-18 sm:h-18 rounded-lg overflow-hidden bg-[#16161a] border border-white/[0.06] shrink-0 flex items-center justify-center p-1.5"
                  >
                    <Image
                      src={item.image}
                      alt={item.title}
                      fill
                      sizes="72px"
                      className="object-contain p-1.5"
                    />
                  </Link>

                  <div className="flex-1 flex flex-col justify-between min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/products/${item.slug}`}
                          onClick={() => setIsCartOpen(false)}
                          className="font-semibold text-xs sm:text-sm text-white hover:text-zinc-200 transition-colors line-clamp-1 block"
                        >
                          {item.title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {item.platform && (
                            <span className="text-[11px] text-zinc-400">
                              {item.platform}
                            </span>
                          )}
                          {item.configurationName && (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-white/[0.06] text-zinc-200 border border-white/[0.08]">
                              {item.configurationName}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId, item.configurationId)}
                        className="text-zinc-500 hover:text-red-400 p-1.5 -mr-1 -mt-1 rounded-md hover:bg-white/[0.05] transition-colors cursor-pointer"
                        aria-label={`Remove ${item.title} from cart`}
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between mt-3">
                      <span className="font-semibold text-xs sm:text-sm text-white font-mono tabular-nums">
                        {(item.salePrice * item.quantity).toLocaleString()}{" "}
                        <span className="text-[10px] text-zinc-400 font-sans">EGP</span>
                      </span>

                      <div className="flex items-center gap-1 bg-[#18181b] border border-white/[0.08] rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.quantity - 1, item.configurationId)}
                          className="w-8 h-8 flex items-center justify-center text-zinc-300 hover:text-white rounded-md hover:bg-white/[0.08] transition-colors cursor-pointer"
                          aria-label={`Decrease quantity for ${item.title}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-xs font-mono font-semibold tabular-nums text-white select-none">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.productId, item.quantity + 1, item.configurationId)}
                          className="w-8 h-8 flex items-center justify-center text-zinc-300 hover:text-white rounded-md hover:bg-white/[0.08] transition-colors cursor-pointer"
                          aria-label={`Increase quantity for ${item.title}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Summary Footer */}
          {items.length > 0 && (
            <div className="p-5 border-t border-white/[0.08] bg-[#09090b] space-y-4">
              <form onSubmit={handleApplyPromo} className="space-y-1.5">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      aria-label="Promo code"
                      placeholder="Promo code"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      className="w-full glass-input pl-9 pr-3 py-2 rounded-lg text-xs font-mono uppercase placeholder:normal-case placeholder:font-sans placeholder:text-zinc-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isApplying || !promoInput.trim()}
                    className="px-3.5 py-2 rounded-lg btn-secondary text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {isApplying ? "..." : "Apply"}
                  </button>
                </div>

                {appliedPromo && (
                  <div className="flex items-center justify-between text-xs px-2.5 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-400">
                    <span className="tabular-nums">
                      Applied <strong>{appliedPromo.code}</strong> (-{promoDiscount.toLocaleString()} EGP)
                    </span>
                    <button
                      type="button"
                      onClick={removePromo}
                      className="text-zinc-400 hover:text-red-400 underline text-[11px] ml-2 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                )}
                {promoError && <p className="text-[11px] text-red-400 px-1">{promoError}</p>}
                {promoSuccess && <p className="text-[11px] text-emerald-400 px-1">{promoSuccess}</p>}
              </form>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-400">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums text-zinc-200">{subtotal.toLocaleString()} EGP</span>
                </div>
                {promoDiscount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Promo discount</span>
                    <span className="font-mono tabular-nums">-{promoDiscount.toLocaleString()} EGP</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline text-sm font-semibold text-white pt-2.5 border-t border-white/[0.08]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums text-white text-lg">
                    {total.toLocaleString()} <span className="text-xs text-zinc-400 font-sans">EGP</span>
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 pt-1 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
                <Link
                  href="/checkout"
                  onClick={() => setIsCartOpen(false)}
                  className="group w-full min-h-[44px] rounded-lg font-semibold text-sm btn-ink flex items-center justify-center gap-2"
                >
                  <span>Proceed to Checkout</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                </Link>

                <div className="flex items-center justify-between pt-0.5">
                  <Link
                    href="/cart"
                    onClick={() => setIsCartOpen(false)}
                    className="text-xs text-zinc-400 hover:text-white underline underline-offset-4"
                  >
                    View full cart
                  </Link>
                  <button
                    type="button"
                    onClick={clearCart}
                    className="text-xs text-zinc-500 hover:text-red-400 transition-colors cursor-pointer"
                  >
                    Clear cart
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
                <ShieldCheck className="w-3.5 h-3.5 text-zinc-400" />
                <span>Verified digital fulfillment via InstaPay &amp; Wallet</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
