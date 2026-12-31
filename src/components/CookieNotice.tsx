"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cookie, X } from "lucide-react";

export default function CookieNotice() {
  const pathname = usePathname();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    try {
      const consent = localStorage.getItem("premikeys_cookie_consent");
      if (!consent) {
        const timer = setTimeout(() => setIsVisible(true), 1200);
        return () => clearTimeout(timer);
      }
    } catch {
      // Storage access blocked
    }
  }, []);

  const handleAccept = () => {
    try {
      localStorage.setItem("premikeys_cookie_consent", "accepted");
    } catch {}
    setIsVisible(false);
  };

  const handleDismiss = () => {
    try {
      localStorage.setItem("premikeys_cookie_consent", "dismissed");
    } catch {}
    setIsVisible(false);
  };

  if (!isVisible || pathname.startsWith("/admin")) return null;

  return (
    <div
      role="region"
      aria-label="Cookie consent banner"
      className="fixed bottom-20 sm:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-sm z-50 animate-fadeIn pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="rounded-xl p-4 border border-white/[0.12] bg-[#111114]/95 backdrop-blur-md shadow-[0_20px_48px_-16px_rgba(0,0,0,0.85)] relative">
        <button
          type="button"
          onClick={handleDismiss}
          className="absolute top-2.5 right-2.5 p-1.5 text-zinc-500 hover:text-white rounded-md hover:bg-white/[0.06] transition-colors cursor-pointer"
          aria-label="Dismiss cookie notice"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3 pr-6">
          <div className="p-2 rounded-lg bg-[#18181b] border border-white/[0.08] text-zinc-300 shrink-0 mt-0.5">
            <Cookie className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-white">Essential Cookies</h3>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              We use essential cookies to keep you signed in, preserve your cart, and display your purchased keys. No ad trackers.
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
          <Link
            href="/cookie-policy"
            className="text-xs text-zinc-400 hover:text-white underline underline-offset-4 transition-colors"
          >
            Cookie Policy
          </Link>
          <button
            type="button"
            onClick={handleAccept}
            className="px-4 py-2 rounded-lg text-xs font-semibold btn-ink cursor-pointer"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
