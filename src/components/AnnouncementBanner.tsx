"use client";

import React, { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { usePathname } from "next/navigation";

export default function AnnouncementBanner() {
  const pathname = usePathname();
  const [bannerText, setBannerText] = useState("");
  const [isEnabled, setIsEnabled] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const s = data?.settings;
        if (!s) return;
        const enabled = s.announcement_banner_enabled !== "false";
        const text = (s.announcement_banner || s.announcement_banner_text || "").trim();
        setIsEnabled(enabled && Boolean(text));
        setBannerText(text);
      })
      .catch(() => { });
  }, []);

    if (pathname.startsWith("/admin") || !isEnabled || !bannerText) {
      return null;
    }

    return (
      <div className="relative z-30 bg-gradient-to-r from-blue-900/90 via-indigo-900/90 to-blue-900/90 border-b border-blue-500/20 py-1.5 sm:py-2 px-3 sm:px-4 text-center text-[11px] sm:text-xs font-medium text-cyan-200 flex items-center justify-center gap-1.5 sm:gap-2 overflow-hidden shadow-inner leading-snug">
        <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0 animate-pulse" />
        <span className="line-clamp-2 sm:line-clamp-none">{bannerText}</span>
      </div>
    );
  }
