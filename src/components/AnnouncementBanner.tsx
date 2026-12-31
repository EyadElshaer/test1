"use client";

import React, { useEffect, useState } from "react";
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
      .catch(() => {});
  }, []);

  if (pathname.startsWith("/admin") || !isEnabled || !bannerText) {
    return null;
  }

  return (
    <div className="relative z-30 bg-[#111114] border-b border-white/[0.08] py-2 px-4 text-center text-xs font-medium text-zinc-300 flex items-center justify-center gap-2 leading-snug">
      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" aria-hidden="true" />
      <span className="line-clamp-2 sm:line-clamp-none">{bannerText}</span>
    </div>
  );
}
