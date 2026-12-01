"use client";

import React, { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";

interface GoogleSignInButtonProps {
  redirectUrl?: string;
  text?: string;
  className?: string;
  disabled?: boolean;
}

export function GoogleSignInButton({
  redirectUrl = "/account/orders",
  text = "Continue with Google",
  className = "",
  disabled = false,
}: GoogleSignInButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [isConfigured, setIsConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let isMounted = true;
    fetch("/api/auth/google/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted) {
          setIsConfigured(Boolean(data?.configured));
        }
      })
      .catch(() => {
        if (isMounted) setIsConfigured(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Hide Google OAuth button gracefully if not configured server-side (avoid exposing internal setup hints to visitors)
  if (isConfigured === false) {
    return null;
  }

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (disabled || isLoading || isConfigured === null) return;

    setIsLoading(true);
    const targetUrl = `/api/auth/google?redirect=${encodeURIComponent(redirectUrl)}`;
    window.location.href = targetUrl;
  };

  return (
        <button
          type="button"
          onClick={handleClick}
          disabled={disabled || isLoading || isConfigured === null}
          className={`w-full relative group py-3 px-4 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] active:scale-[0.985] text-white font-medium text-xs shadow-md transition-all duration-200 flex items-center justify-center gap-3 select-none backdrop-blur-md overflow-hidden ${disabled || isConfigured === null ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
            } ${className}`}
          aria-label={text}
        >
          {/* Subtle hover gradient glow */}
          <div className="absolute inset-0 bg-gradient-to-r from-blue-500/10 via-cyan-500/10 to-indigo-500/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

      {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
            <span className="text-slate-200">Connecting to Google...</span>
          </>
        ) : (
          <>
            {/* Official Google 'G' Logo SVG */}
            <svg
              className="w-4 h-4 shrink-0 transition-transform group-hover:scale-110 duration-200"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                fill="#EA4335"
              />
            </svg>
            <span className="font-semibold tracking-wide text-slate-100 group-hover:text-white">
              {text}
            </span>
          </>
        )}
    </button >
  );
}
