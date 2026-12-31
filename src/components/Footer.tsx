"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ShieldCheck, Mail, Phone, Lock, Package } from "lucide-react";

export default function Footer() {
  const pathname = usePathname();
  const [settings, setSettings] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => {});
  }, []);

  if (pathname.startsWith("/admin")) {
    return null;
  }

  const storeName = settings.store_name || "PremiKeys";
  const contactEmail = settings.contact_email || "support@premikeys.com";
  const contactPhone = settings.contact_whatsapp || settings.contact_phone || "";
  const operatingHours =
    settings.working_hours ||
    settings.support_hours ||
    "Daily 10:00 AM – 11:00 PM (Cairo Time). After-hours orders are verified the next morning.";

  return (
    <footer className="w-full bg-[#070709] border-t border-white/[0.08] text-zinc-400 text-sm mt-24">
      {/* Hairline Trust Ledger */}
      <div className="border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
            <div className="py-7 md:pr-8 flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-zinc-200 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="font-semibold text-white text-sm">Genuine Publisher Licenses</h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Authentic activation keys verified for direct activation on Windows, Office, and security suites.
                </p>
              </div>
            </div>

            <div className="py-7 md:px-8 flex items-start gap-3.5">
              <Lock className="w-5 h-5 text-zinc-200 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="font-semibold text-white text-sm">Manual Transfer Verification</h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Pay via InstaPay, Vodafone Cash, or Bank Wire. Every transfer is reviewed before key release.
                </p>
              </div>
            </div>

            <div className="py-7 md:pl-8 flex items-start gap-3.5">
              <Package className="w-5 h-5 text-zinc-200 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="font-semibold text-white text-sm">Direct Order Portal</h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Check verification status and retrieve released keys anytime with your order number.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Navigation */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand */}
          <div className="space-y-4">
            <Link href="/" className="inline-block" title={`${storeName} Home`}>
              <div className="relative h-10 w-24">
                <Image
                  src="/images/premikeys-logo.png"
                  alt={storeName}
                  fill
                  sizes="96px"
                  className="object-contain object-left"
                />
              </div>
            </Link>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-xs">
              {settings.footer_text ||
                "Digital software storefront for genuine Windows keys, Microsoft Office suites, and verified licenses."}
            </p>
            <div className="inline-flex items-center gap-2 text-[11px] font-medium text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              <span>All storefront systems operational</span>
            </div>
          </div>

          {/* Catalog & Account */}
          <div>
            <h3 className="text-xs font-semibold text-white mb-4">
              Storefront
            </h3>
            <ul className="space-y-2.5 text-xs text-zinc-400">
              <li>
                <Link href="/products" className="hover:text-white transition-colors">
                  All Digital Products
                </Link>
              </li>
              <li>
                <Link href="/account/orders" className="hover:text-white transition-colors">
                  My Orders &amp; Keys
                </Link>
              </li>
              <li>
                <Link href="/my-orders" className="hover:text-white transition-colors">
                  Track Order by Code
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white transition-colors">
                  Sign In / Register
                </Link>
              </li>
              <li>
                <Link href="/faq" className="hover:text-white transition-colors">
                  Frequently Asked Questions
                </Link>
              </li>
            </ul>
          </div>

          {/* Policies */}
          <div>
            <h3 className="text-xs font-semibold text-white mb-4">
              Policies
            </h3>
            <ul className="space-y-2.5 text-xs text-zinc-400">
              <li>
                <Link href="/refund-policy" className="hover:text-white transition-colors">
                  Refund &amp; Return Policy
                </Link>
              </li>
              <li>
                <Link href="/terms-of-service" className="hover:text-white transition-colors">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/privacy-policy" className="hover:text-white transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/cookie-policy" className="hover:text-white transition-colors">
                  Cookie Policy
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-white transition-colors">
                  Contact Support
                </Link>
              </li>
            </ul>
          </div>

          {/* Support */}
          <div>
            <h3 className="text-xs font-semibold text-white mb-4">
              Support
            </h3>
            <ul className="space-y-3 text-xs text-zinc-400">
              <li className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <a href={`mailto:${contactEmail}`} className="hover:text-white transition-colors">
                  {contactEmail}
                </a>
              </li>
              {contactPhone && (
                <li className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span className="text-zinc-300 font-mono tabular-nums">{contactPhone}</span>
                </li>
              )}
              <li className="text-[11px] text-zinc-500 pt-1 leading-relaxed">
                {operatingHours}
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom Legal & Attribution Bar */}
      <div className="border-t border-white/[0.08] py-7 px-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-xs text-zinc-500 text-center sm:text-left">
            <p className="text-zinc-400 font-medium">
              © {new Date().getFullYear()} {storeName}. All rights reserved.
            </p>
            <span className="hidden sm:inline text-white/15">•</span>
            <p className="text-[11px] text-zinc-500">
              Trademarks belong to their respective owners.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="text-xs font-medium text-zinc-500">Created by</span>
            <div className="relative h-7 w-24 opacity-85 hover:opacity-100 transition-opacity">
              <Image
                src="/images/nexifing-logo-white.png"
                alt="Nexifing"
                fill
                sizes="96px"
                className="object-contain object-right"
              />
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
