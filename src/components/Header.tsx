"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  ShoppingBag,
  Menu,
  X,
  Search,
  User,
  ChevronDown,
  LogOut,
  Package,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";

export default function Header() {
  const pathname = usePathname();
  const { itemCount, setIsCartOpen } = useCart();
  const { user, logout, loading: authLoading } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setAccountMenuOpen(false);
  }, [pathname]);

  if (pathname.startsWith("/admin")) {
    return null;
  }

  const navLinks = [
    { name: "Catalog", href: "/products" },
    { name: "Track Order", href: "/my-orders" },
    { name: "Support", href: "/contact" },
    { name: "FAQ", href: "/faq" },
  ];

  const isActive = (href: string) => pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-[#09090b]/85 border-b border-white/[0.08]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[68px]">
          {/* Brand Logo */}
          <Link href="/" className="flex items-center group py-1.5 shrink-0" title="PremiKeys Home">
            <div className="relative h-10 w-24 sm:h-11 sm:w-28 transition-opacity duration-200 group-hover:opacity-90">
              <Image
                src="/images/premikeys-logo.png"
                alt="PremiKeys"
                fill
                sizes="(max-width: 640px) 96px, 112px"
                priority
                className="object-contain object-left"
              />
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive(link.href) ? "page" : undefined}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium transition-colors duration-150 ${
                  isActive(link.href)
                    ? "text-white bg-white/[0.08]"
                    : "text-zinc-400 hover:text-white hover:bg-white/[0.04]"
                }`}
              >
                {link.name}
              </Link>
            ))}
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2">
            {/* Quick Catalog Action */}
            <Link
              href="/products"
              className="hidden lg:inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold btn-ink"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Browse Keys</span>
            </Link>

            {/* Cart Button */}
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative min-w-[44px] min-h-[44px] px-2.5 rounded-lg bg-[#111114] border border-white/[0.1] hover:border-white/[0.22] hover:bg-[#18181b] text-zinc-300 hover:text-white transition-colors duration-150 active:scale-[0.97] cursor-pointer flex items-center justify-center"
              aria-label={`View Shopping Cart${itemCount > 0 ? ` (${itemCount} items)` : ""}`}
            >
              <ShoppingBag className="w-[18px] h-[18px]" />
              {itemCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-blue-600 text-white text-[10px] font-bold tabular-nums h-5 min-w-[20px] px-1 rounded-full flex items-center justify-center border-2 border-[#09090b]">
                  {itemCount}
                </span>
              )}
            </button>

            {/* Account / Sign In */}
            {!authLoading && (
              <div className="relative" ref={accountMenuRef}>
                {user ? (
                  <div>
                    <button
                      type="button"
                      onClick={() => setAccountMenuOpen(!accountMenuOpen)}
                      aria-expanded={accountMenuOpen}
                      aria-haspopup="menu"
                      aria-controls="account-dropdown-menu"
                      className="flex items-center gap-2 min-h-[44px] px-2.5 sm:px-3 rounded-lg bg-[#111114] border border-white/[0.1] hover:border-white/[0.22] hover:bg-[#18181b] text-zinc-200 hover:text-white transition-colors duration-150 active:scale-[0.98] text-xs font-medium cursor-pointer"
                      aria-label="Open Account Menu"
                    >
                      {user.avatar ? (
                        <img
                          src={user.avatar}
                          alt={user.name || "User"}
                          className="w-6 h-6 rounded-md object-cover border border-white/15 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-md bg-zinc-800 border border-white/15 flex items-center justify-center text-white font-semibold text-[11px] uppercase">
                          {user.name ? user.name.charAt(0) : "U"}
                        </div>
                      )}
                      <span className="hidden sm:inline-block max-w-[96px] truncate">
                        {user.name.split(" ")[0]}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-150 hidden sm:block ${
                          accountMenuOpen ? "rotate-180 text-white" : ""
                        }`}
                      />
                    </button>

                    {accountMenuOpen && (
                      <div
                        id="account-dropdown-menu"
                        role="menu"
                        className="absolute right-0 mt-2 w-64 rounded-xl bg-[#111114] border border-white/[0.12] shadow-[0_24px_48px_-16px_rgba(0,0,0,0.85)] p-1.5 z-50 origin-top-right animate-popover space-y-1"
                      >
                        <div className="px-3 py-2.5 border-b border-white/[0.08] mb-1 flex items-center gap-2.5">
                          {user.avatar ? (
                            <img
                              src={user.avatar}
                              alt={user.name || "User"}
                              className="w-8 h-8 rounded-lg object-cover border border-white/15 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-white/15 flex items-center justify-center text-white font-semibold text-xs uppercase shrink-0">
                              {user.name ? user.name.charAt(0) : "U"}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">{user.name}</p>
                            <p className="text-[11px] text-zinc-400 truncate font-mono mt-0.5">
                              {user.email || user.phone}
                            </p>
                          </div>
                        </div>

                        <Link
                          href="/account/orders"
                          role="menuitem"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/[0.06] transition-colors"
                        >
                          <Package className="w-4 h-4 text-zinc-400" />
                          <span>My Orders &amp; Keys</span>
                        </Link>

                        <Link
                          href="/account"
                          role="menuitem"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/[0.06] transition-colors"
                        >
                          <User className="w-4 h-4 text-zinc-400" />
                          <span>Account Settings</span>
                        </Link>

                        <div className="border-t border-white/[0.08] my-1 pt-1">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              logout();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors text-left cursor-pointer"
                          >
                            <LogOut className="w-4 h-4" />
                            <span>Sign Out</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <Link
                    href="/login"
                    className="flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-lg text-xs font-medium bg-[#111114] border border-white/[0.1] hover:border-white/[0.22] hover:bg-[#18181b] text-zinc-200 hover:text-white transition-colors duration-150 active:scale-[0.98]"
                    title="Sign In"
                  >
                    <User className="w-4 h-4 text-zinc-400" />
                    <span>Sign In</span>
                  </Link>
                )}
              </div>
            )}

            {/* Mobile Menu Toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="md:hidden min-w-[44px] min-h-[44px] p-2.5 rounded-lg bg-[#111114] border border-white/[0.1] text-zinc-300 hover:text-white active:scale-[0.96] transition-colors duration-150 cursor-pointer flex items-center justify-center"
              aria-label="Toggle Navigation Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      <div
        id="mobile-nav-drawer"
        aria-hidden={!mobileMenuOpen}
        className={`md:hidden border-t border-white/[0.08] bg-[#0c0c0f] px-4 pt-3 pb-6 space-y-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] origin-top ${
          mobileMenuOpen
            ? "block opacity-100 scale-y-100"
            : "hidden opacity-0 scale-y-95 pointer-events-none"
        }`}
      >
        {user ? (
          <div className="p-3.5 rounded-xl bg-[#141418] border border-white/[0.08] mb-2 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{user.name}</p>
                <p className="text-[11px] text-zinc-400 font-mono truncate">{user.email || user.phone}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 shrink-0 py-1 px-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
            <div className="pt-2 border-t border-white/[0.08] grid grid-cols-2 gap-2">
              <Link
                href="/account/orders"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-white/[0.06] text-white border border-white/[0.1] text-xs font-medium"
              >
                <Package className="w-3.5 h-3.5" />
                <span>My Orders</span>
              </Link>
              <Link
                href="/account"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-white/[0.03] text-zinc-300 border border-white/[0.08] text-xs font-medium"
              >
                <User className="w-3.5 h-3.5" />
                <span>Profile</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="pb-1">
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg text-xs font-semibold text-zinc-200 bg-[#141418] border border-white/[0.1]"
            >
              <User className="w-4 h-4 text-zinc-400" />
              <span>Sign In or Register</span>
            </Link>
          </div>
        )}

        <div className="space-y-1">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center min-h-[44px] px-3.5 rounded-lg text-sm font-medium transition-colors ${
                isActive(link.href)
                  ? "bg-white/[0.08] text-white"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              {link.name}
            </Link>
          ))}
        </div>

        <div className="pt-2">
          <Link
            href="/products"
            onClick={() => setMobileMenuOpen(false)}
            className="w-full flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg text-sm font-semibold btn-ink"
          >
            <Search className="w-4 h-4" />
            <span>Browse All Products</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
