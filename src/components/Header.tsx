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

  // Close account dropdown when clicking outside & close menus on Escape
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

  // Close menus on page navigation
  useEffect(() => {
    setMobileMenuOpen(false);
    setAccountMenuOpen(false);
  }, [pathname]);

  // If in admin dashboard, we do not show the storefront customer header
  if (pathname.startsWith("/admin")) {
    return null;
  }

  // Header navigation links
  const navLinks = [
    { name: "Browse Products", href: "/products" },
    { name: "Contact Us", href: "/contact" },
    { name: "FAQ", href: "/faq" },
  ];

  const isActive = (href: string) => {
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-md bg-[#030712]/85 border-b border-white/10 shadow-[0_1px_0_rgba(255,255,255,0.04)] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Transparent Logo (Acts as Home Button) */}
          <Link href="/" className="flex items-center group py-2" title="PremiKeys Home">
            <div className="relative h-12 w-28 sm:h-14 sm:w-32 transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-105">
              <Image
                src="/images/premikeys-logo.png"
                alt="PremiKeys"
                fill
                sizes="(max-width: 640px) 112px, 128px"
                priority
                className="object-contain"
              />
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1 lg:gap-2">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition-[color,background-color,border-color,box-shadow] duration-200 ${
                  isActive(link.href)
                    ? "text-cyan-300 bg-blue-500/15 border border-blue-500/30 shadow-[0_0_15px_rgba(0,102,255,0.2)]"
                    : "text-slate-300 hover:text-white hover:bg-white/5 border border-transparent"
                }`}
              >
                {link.name}
              </Link>
            ))}
          </nav>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-3">
            {/* Quick Catalog Button */}
            <Link
              href="/products"
              className="hidden lg:flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold uppercase tracking-wider text-white btn-primary"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Shop Keys</span>
            </Link>

            {/* Shopping Cart Button */}
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative p-2 sm:p-2.5 rounded-xl bg-slate-900/90 border border-white/10 hover:border-cyan-400/50 hover:bg-slate-800 text-slate-200 hover:text-white transition-[background-color,border-color,color,transform] duration-200 shadow-inner group active:scale-[0.96] cursor-pointer"
              aria-label={`View Shopping Cart${itemCount > 0 ? ` (${itemCount} items)` : ""}`}
            >
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 group-hover:scale-110 transition-transform duration-200 text-cyan-400" />
              {itemCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-gradient-to-r from-red-600 to-rose-500 text-white text-[10px] sm:text-[11px] font-bold tabular-nums h-4 sm:h-5 min-w-[16px] sm:min-w-[20px] px-1 rounded-full flex items-center justify-center shadow-md shadow-red-500/40 animate-pulse">
                  {itemCount}
                </span>
              )}
            </button>

            {/* User Account / Sign In at Top Right */}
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
                      className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-blue-600/10 border border-blue-500/30 hover:border-cyan-400/60 hover:bg-blue-600/20 text-slate-200 hover:text-white transition-[background-color,border-color,color,transform] duration-200 active:scale-[0.97] shadow-inner group text-xs font-semibold cursor-pointer"
                      aria-label="Open Account Menu"
                    >
                      {user.avatar ? (
                        <img
                          src={user.avatar}
                          alt={user.name || "User"}
                          className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg object-cover border border-white/20 shadow-sm shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-gradient-to-tr from-blue-600 to-cyan-400 flex items-center justify-center text-white font-bold text-[10px] sm:text-[11px] uppercase shadow-sm">
                          {user.name ? user.name.charAt(0) : "U"}
                        </div>
                      )}
                      <span className="hidden sm:inline-block max-w-[100px] truncate text-cyan-200 group-hover:text-white">
                        {user.name.split(" ")[0]}
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 hidden sm:block ${
                          accountMenuOpen ? "rotate-180 text-cyan-400" : ""
                        }`}
                      />
                    </button>

                    {/* Account Dropdown Menu - Origin-aware popover */}
                    {accountMenuOpen && (
                      <div
                        id="account-dropdown-menu"
                        role="menu"
                        className="absolute right-0 mt-2 w-64 rounded-2xl bg-[#070d1d]/95 backdrop-blur-xl border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_20px_40px_-15px_rgba(0,0,0,0.75)] p-2 z-50 origin-top-right animate-popover space-y-1"
                      >
                        {/* User Identity Header */}
                        <div className="px-3 py-2.5 border-b border-white/10 mb-1 flex items-center gap-2.5">
                          {user.avatar ? (
                            <img
                              src={user.avatar}
                              alt={user.name || "User"}
                              className="w-8 h-8 rounded-xl object-cover border border-white/20 shadow-sm shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-cyan-400 flex items-center justify-center text-white font-bold text-xs uppercase shadow-sm shrink-0">
                              {user.name ? user.name.charAt(0) : "U"}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white truncate">{user.name}</p>
                            <p className="text-[11px] text-slate-400 truncate font-mono mt-0.5">
                              {user.email || user.phone}
                            </p>
                          </div>
                        </div>

                        {/* Dropdown Links */}
                        <Link
                          href="/account/orders"
                          role="menuitem"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
                        >
                          <Package className="w-4 h-4 text-cyan-400" />
                          <span>My Orders &amp; Keys</span>
                        </Link>

                        <Link
                          href="/account"
                          role="menuitem"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
                        >
                          <User className="w-4 h-4 text-slate-400" />
                          <span>Account Settings</span>
                        </Link>

                        <div className="border-t border-white/10 my-1 pt-1">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              logout();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors text-left cursor-pointer"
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
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-900/90 border border-white/10 hover:border-cyan-400/50 hover:bg-slate-800 text-slate-200 hover:text-white transition-[background-color,border-color,color,transform] duration-200 active:scale-[0.97] shadow-inner group"
                    title="Sign In"
                  >
                    <User className="w-4 h-4 text-cyan-400 group-hover:scale-110 transition-transform duration-200" />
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
              className="md:hidden p-2.5 rounded-xl bg-slate-900 border border-white/10 text-slate-300 hover:text-white active:scale-[0.95] transition-[background-color,border-color,color,transform] duration-200 cursor-pointer"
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
        className={`md:hidden border-t border-white/10 bg-[#070d1d]/95 backdrop-blur-xl px-4 pt-3 pb-6 space-y-2 transition-[opacity,transform] duration-250 ease-[cubic-bezier(0.23,1,0.32,1)] origin-top ${
          mobileMenuOpen
            ? "block opacity-100 scale-y-100"
            : "hidden opacity-0 scale-y-95 pointer-events-none"
        }`}
      >
        {user ? (
          <div className="p-3 rounded-xl bg-white/5 border border-white/10 mb-2 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white">{user.name}</p>
                <p className="text-[11px] text-slate-400 font-mono">{user.email || user.phone}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="text-[11px] text-rose-400 hover:underline flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
            <div className="pt-2 border-t border-white/5 grid grid-cols-2 gap-2">
              <Link
                href="/account/orders"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-blue-600/20 text-cyan-300 border border-blue-500/30 text-xs font-semibold"
              >
                <Package className="w-3.5 h-3.5" />
                <span>My Orders</span>
              </Link>
              <Link
                href="/account"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-white/5 text-slate-200 border border-white/10 text-xs font-semibold"
              >
                <User className="w-3.5 h-3.5" />
                <span>Profile</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="pb-2">
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-cyan-300 bg-blue-600/20 border border-blue-500/30"
            >
              <User className="w-4 h-4" />
              <span>Sign In or Register</span>
            </Link>
          </div>
        )}

        {navLinks.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={() => setMobileMenuOpen(false)}
            className={`block px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
              isActive(link.href)
                ? "bg-blue-600/20 text-cyan-300 border border-blue-500/30"
                : "text-slate-300 hover:bg-white/5 hover:text-white"
            }`}
          >
            {link.name}
          </Link>
        ))}

        <div className="pt-2">
          <Link
            href="/products"
            onClick={() => setMobileMenuOpen(false)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white btn-primary"
          >
            <Search className="w-4 h-4" />
            <span>Browse All Products</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
