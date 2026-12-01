"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";

export interface CartItem {
  productId: string;
  title: string;
  slug: string;
  image: string;
  originalPrice: number;
  salePrice: number;
  discountPercent: number;
  platform?: string;
  productType?: string;
  quantity: number;
  configurationId?: string;
  configurationName?: string;
}

export interface AppliedPromo {
  code: string;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: number;
  maxDiscount?: number | null;
  minOrderAmount?: number | null;
  description?: string;
  discountAmount: number;
}

interface CartContextType {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  promoDiscount: number;
  total: number;
  appliedPromo: AppliedPromo | null;
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number, openDrawer?: boolean) => void;
  removeItem: (productId: string, configurationId?: string) => void;
  updateQuantity: (productId: string, quantity: number, configurationId?: string) => void;
  clearCart: () => void;
  applyPromo: (code: string) => Promise<{ success: boolean; message: string; discount?: number }>;
  removePromo: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = "premikeys_cart_v1";
const PROMO_STORAGE_KEY = "premikeys_promo_v1";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const syncedUserIdRef = useRef<string | null>(null);

  // Load local cart & promo on mount
  useEffect(() => {
    try {
      const savedItems = localStorage.getItem(CART_STORAGE_KEY);
      if (savedItems) {
        const parsed = JSON.parse(savedItems);
        if (Array.isArray(parsed)) setItems(parsed);
      }
      const savedPromo = localStorage.getItem(PROMO_STORAGE_KEY);
      if (savedPromo) {
        setAppliedPromo(JSON.parse(savedPromo));
      }
    } catch (e) {
      console.error("Failed to load cart from storage", e);
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // Sync with database cart ONLY when user is authenticated (eliminates guest 401 calls and syncs on login)
  useEffect(() => {
    if (!isLoaded || authLoading) return;
    if (!user) {
      syncedUserIdRef.current = null;
      return;
    }
    if (syncedUserIdRef.current === user.id) return;
    syncedUserIdRef.current = user.id;

    fetch("/api/user/cart")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
            if (!data?.authenticated) return;
            setItems((currentItems) => {
              if (currentItems.length === 0 && Array.isArray(data.cart) && data.cart.length > 0) {
                try {
                  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(data.cart));
                } catch { }
                return data.cart;
              }
              if (currentItems.length > 0) {
                fetch("/api/user/cart", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ items: currentItems }),
                }).catch(() => { });
              }
          return currentItems;
          });
  })
    .catch(() => { });
  }, [isLoaded, authLoading, user]);

// Save to localStorage on change and sync to server when signed in
useEffect(() => {
  if (!isLoaded) return;
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch (e) {
    console.error("Failed to save cart to storage", e);
  }

  if (!user) return;

  const timer = setTimeout(() => {
    fetch("/api/user/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    }).catch(() => { });
  }, 500);

  return () => clearTimeout(timer);
  }, [items, isLoaded, user]);

useEffect(() => {
  if (!isLoaded) return;
  try {
    if (appliedPromo) {
      localStorage.setItem(PROMO_STORAGE_KEY, JSON.stringify(appliedPromo));
    } else {
      localStorage.removeItem(PROMO_STORAGE_KEY);
    }
  } catch (e) {
    console.error("Failed to save promo to storage", e);
  }
}, [appliedPromo, isLoaded]);

const itemCount = items.reduce((acc, item) => acc + item.quantity, 0);
const subtotal = items.reduce((acc, item) => acc + item.salePrice * item.quantity, 0);

// Re-validate applied promo against server whenever cart items change
const appliedPromoCode = appliedPromo?.code;
useEffect(() => {
  if (!isLoaded || !appliedPromoCode || items.length === 0) return;

  const timer = setTimeout(() => {
    fetch("/api/promo/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: appliedPromoCode,
        subtotal,
        items: items.map((i) => ({ productId: i.productId, price: i.salePrice, quantity: i.quantity })),
      }),
    })
      .then((res) => res.json().then((d) => ({ ok: res.ok, data: d })))
      .then(({ ok, data }) => {
        if (!ok || !data?.valid) {
          setAppliedPromo(null);
          return;
        }
        setAppliedPromo((prev) =>
          prev && prev.code === data.promo.code
            ? {
              ...prev,
              discountAmount: data.discountAmount,
              maxDiscount: data.promo.maxDiscount ?? null,
              minOrderAmount: data.promo.minOrderAmount ?? null,
            }
            : prev
        );
      })
      .catch(() => { });
  }, 350);

  return () => clearTimeout(timer);
}, [isLoaded, appliedPromoCode, subtotal, items]);

// Compute instant UI discount respecting minOrderAmount & maxDiscount (authoritatively validated on server)
let promoDiscount = 0;
if (appliedPromo && items.length > 0) {
    if (appliedPromo.minOrderAmount && subtotal < appliedPromo.minOrderAmount) {
      promoDiscount = 0;
    } else if (appliedPromo.discountType === "PERCENTAGE") {
      promoDiscount = Math.round((subtotal * appliedPromo.discountValue) / 100);
      if (appliedPromo.maxDiscount && promoDiscount > appliedPromo.maxDiscount) {
        promoDiscount = appliedPromo.maxDiscount;
      }
    } else {
      promoDiscount = Math.min(appliedPromo.discountValue, subtotal);
    }
    if (typeof appliedPromo.discountAmount === "number" && appliedPromo.discountAmount >= 0) {
      promoDiscount = Math.min(promoDiscount, subtotal);
    }
  }
  const total = Math.max(0, subtotal - promoDiscount);

    const addItem = (item: Omit<CartItem, "quantity">, quantity = 1, openDrawer = true) => {
      const safeQty = Math.min(50, Math.max(1, Math.floor(Number(quantity) || 1)));
      setItems((prev) => {
        const configKey = item.configurationId || "";
        const existing = prev.find(
          (i) => i.productId === item.productId && (i.configurationId || "") === configKey
        );
        if (existing) {
          return prev.map((i) =>
            i.productId === item.productId && (i.configurationId || "") === configKey
                ? { ...i, quantity: Math.min(50, i.quantity + safeQty) }
                : i
        );
        }
        return [...prev, { ...item, quantity: safeQty }];
      });
      if (openDrawer) {
        setIsCartOpen(true);
      }
    };

    const removeItem = (productId: string, configurationId?: string) => {
      const targetConfig = configurationId || "";
      setItems((prev) =>
      prev.filter(
          (i) => !(i.productId === productId && (i.configurationId || "") === targetConfig)
        )
      );
    };

    const updateQuantity = (productId: string, quantity: number, configurationId?: string) => {
      if (quantity <= 0) {
        removeItem(productId, configurationId);
        return;
      }
      const clampedQty = Math.min(50, Math.max(1, Math.floor(quantity)));
      const targetConfig = configurationId || "";
      setItems((prev) =>
        prev.map((i) => {
          const matches =
          i.productId === productId && (i.configurationId || "") === targetConfig;
          return matches ? { ...i, quantity: clampedQty } : i;
        })
      );
    };

    const clearCart = () => {
      setItems([]);
      setAppliedPromo(null);
      try {
        localStorage.removeItem(CART_STORAGE_KEY);
        localStorage.removeItem(PROMO_STORAGE_KEY);
      } catch {
        // ignore
      }
      if (user) {
        fetch("/api/user/cart", { method: "DELETE" }).catch(() => { });
      }
    };

    const applyPromo = async (code: string) => {
      if (!code.trim()) {
        return { success: false, message: "Please enter a promo code." };
      }
      try {
        const res = await fetch("/api/promo/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: code.trim(),
            subtotal,
            items: items.map((i) => ({ productId: i.productId, price: i.salePrice, quantity: i.quantity })),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.valid) {
          return { success: false, message: data.message || "Invalid or expired promo code." };
        }

        setAppliedPromo({
          code: data.promo.code,
          discountType: data.promo.discountType,
          discountValue: data.promo.discountValue,
          maxDiscount: data.promo.maxDiscount ?? null,
          minOrderAmount: data.promo.minOrderAmount ?? null,
          description: data.promo.description,
          discountAmount: data.discountAmount,
        });

        return {
          success: true,
          message: `Promo code '${data.promo.code}' applied successfully!`,
          discount: data.discountAmount,
        };
      } catch {
        return { success: false, message: "Network error validating promo code." };
      }
    };

    const removePromo = () => {
      setAppliedPromo(null);
    };

    return (
      <CartContext.Provider
        value={{
          items,
          itemCount,
          subtotal,
          promoDiscount,
          total,
          appliedPromo,
          addItem,
          removeItem,
          updateQuantity,
          clearCart,
          applyPromo,
          removePromo,
          isCartOpen,
          setIsCartOpen,
        }}
      >
        {children}
      </CartContext.Provider>
    );
  }

  export function useCart() {
    const context = useContext(CartContext);
    if (!context) {
      throw new Error("useCart must be used within a CartProvider");
    }
    return context;
  }
