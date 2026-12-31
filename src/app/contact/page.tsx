"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  MessageSquare,
  Phone,
  Mail,
  Clock,
  ShieldCheck,
  Send,
  ExternalLink,
  Package,
} from "lucide-react";

export default function ContactPage() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [selectedTopic, setSelectedTopic] = useState("general");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => {});
  }, []);

  const rawPhone = settings.contact_whatsapp || settings.contact_phone || "";
  const cleanPhone = rawPhone.replace(/\D/g, "");
  const contactEmail = settings.contact_email || "support@premikeys.com";
  const storeName = settings.store_name || "PremiKeys";
  const telegramUrl = /^https?:\/\//i.test(settings.social_telegram || "")
    ? settings.social_telegram
    : "https://t.me/premikeys";
  const facebookUrl = /^https?:\/\//i.test(settings.social_facebook || "")
    ? settings.social_facebook
    : "";
  const discordUrl = /^https?:\/\//i.test(settings.social_discord || "")
    ? settings.social_discord
    : "";

  const getWhatsAppMessage = (topic: string) => {
    switch (topic) {
      case "activation":
        return `Hello ${storeName} Support! I need help activating a software license key I purchased.`;
      case "order_status":
        return `Hello ${storeName} Support! I would like to check the status of my order payment verification.`;
      case "pre_sale":
        return `Hello ${storeName} Support! I have a question about a product license before placing an order.`;
      default:
        return `Hello ${storeName} Support! I need assistance with an order or product key.`;
    }
  };

  const whatsappHref = `https://wa.me/${cleanPhone || "201000000000"}?text=${encodeURIComponent(
    getWhatsAppMessage(selectedTopic)
  )}`;

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 2500);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className="py-14 pb-20 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-12">
      {/* Header */}
      <div className="space-y-3 border-b border-white/[0.08] pb-8 max-w-2xl">
        <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-[-0.03em]">
          Contact Support
        </h1>
        <p className="text-zinc-400 text-sm sm:text-base leading-relaxed">
          Get help choosing a license, verifying a manual transfer, or activating Windows and Office. Direct support is available daily from 10:00 AM to 11:00 PM (Cairo Time).
        </p>
      </div>

      {/* Primary WhatsApp Direct Support Panel */}
      <div className="rounded-2xl p-6 sm:p-10 border border-white/[0.1] bg-[#111114]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-white tracking-[-0.02em]">
                Direct WhatsApp Support
              </h2>
              <p className="text-zinc-400 text-sm leading-relaxed">
                Select your topic below to open WhatsApp with a pre-filled message for our support team.
              </p>
            </div>

            {/* Topic Selector */}
            <div className="space-y-2">
              <span className="text-xs text-zinc-500 font-medium block">
                Inquiry topic
              </span>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "general", label: "General Support" },
                  { id: "activation", label: "Activation Help" },
                  { id: "order_status", label: "Order Status" },
                  { id: "pre_sale", label: "Pre-sale Question" },
                ].map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setSelectedTopic(topic.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      selectedTopic === topic.id
                        ? "bg-white text-zinc-950 border-white"
                        : "bg-[#18181b] text-zinc-300 border-white/[0.08] hover:border-white/[0.18] hover:text-white"
                    }`}
                  >
                    {topic.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] px-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2.5 transition-colors active:scale-[0.98]"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Open WhatsApp Chat</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>

              {rawPhone && (
                <button
                  type="button"
                  onClick={() => handleCopy(rawPhone, "phone")}
                  className="min-h-[46px] px-4 rounded-lg btn-secondary text-xs font-mono font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                  title="Copy phone number"
                >
                  <Phone className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{rawPhone}</span>
                  {copied === "phone" && (
                    <span className="text-[11px] text-emerald-400 font-sans ml-1">
                      Copied
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Support Hours & Guarantee */}
          <div className="lg:col-span-5 rounded-xl bg-[#0c0c0f] border border-white/[0.08] p-5 space-y-4">
            <h3 className="text-xs font-semibold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-zinc-400" />
              <span>Hours &amp; Guarantee</span>
            </h3>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                <span className="text-zinc-400">Daily Hours</span>
                <span className="font-medium text-white font-mono tabular-nums">10:00 AM – 11:00 PM</span>
              </div>
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                <span className="text-zinc-400">Time Zone</span>
                <span className="font-medium text-white">Cairo / GMT+2</span>
              </div>
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                <span className="text-zinc-400">Payment Verification</span>
                <span className="font-medium text-emerald-400">Active during hours</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">License Guarantee</span>
                <span className="font-medium text-zinc-200">100% Genuine</span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs text-zinc-400 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-zinc-300 shrink-0" />
              <span>Every license includes step-by-step activation instructions.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Other Channels */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-200">
              <Mail className="w-4 h-4" />
            </div>
            <h3 className="font-semibold text-white text-base">Email Support</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              For invoice requests, formal correspondence, or bulk licensing inquiries.
            </p>
          </div>
          <a
            href={`mailto:${contactEmail}`}
            className="w-full min-h-[40px] px-4 rounded-lg btn-secondary text-xs font-medium flex items-center justify-center gap-2"
          >
            <span className="truncate">{contactEmail}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>

        <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-200">
              <Send className="w-4 h-4" />
            </div>
            <h3 className="font-semibold text-white text-base">Telegram Channel</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Follow official product drops, catalog updates, and service announcements.
            </p>
          </div>
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[40px] px-4 rounded-lg btn-secondary text-xs font-medium flex items-center justify-center gap-2"
          >
            <span>Open Telegram</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>

        <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-200">
              <Package className="w-4 h-4" />
            </div>
            <h3 className="font-semibold text-white text-base">Order Tracking</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Check your payment verification progress or retrieve released keys anytime.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/my-orders"
              className="flex-1 min-h-[40px] px-4 rounded-lg btn-ink text-xs font-semibold flex items-center justify-center"
            >
              Track Order
            </Link>
            <Link
              href="/faq"
              className="min-h-[40px] px-4 rounded-lg btn-secondary text-xs font-medium flex items-center justify-center"
            >
              FAQ
            </Link>
          </div>
        </div>
      </div>

      {/* Additional Social Links */}
      {(facebookUrl || discordUrl) && (
        <div className="rounded-xl bg-[#111114] border border-white/[0.08] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Community Channels</h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Connect with PremiKeys across our social channels.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {facebookUrl && (
              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg btn-secondary text-xs font-medium"
              >
                Facebook
              </a>
            )}
            {discordUrl && (
              <a
                href={discordUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg btn-secondary text-xs font-medium"
              >
                Discord
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
