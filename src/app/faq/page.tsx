"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown, Search, Mail } from "lucide-react";

interface FaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export default function FaqPage() {
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [contactEmail, setContactEmail] = useState("support@premikeys.com");

  useEffect(() => {
    Promise.all([
      fetch("/api/faq").then((res) => res.json()),
      fetch("/api/settings").then((res) => res.json()).catch(() => null),
    ])
      .then(([faqData, settingsData]) => {
        if (faqData?.faqs) {
          setFaqs(faqData.faqs);
          const initialOpen: Record<string, boolean> = {};
          faqData.faqs.slice(0, 2).forEach((f: FaqItem) => {
            initialOpen[f.id] = true;
          });
          setOpenItems(initialOpen);
        }
        if (settingsData?.settings?.contact_email) {
          setContactEmail(settingsData.settings.contact_email);
        }
      })
      .catch((err) => console.error("FAQ fetch error:", err))
      .finally(() => setLoading(false));
  }, []);

  const toggleItem = (id: string) => {
    setOpenItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const categories = ["ALL", ...Array.from(new Set(faqs.map((f) => f.category)))];

  const filteredFaqs = faqs.filter((f) => {
    const matchesCategory = selectedCategory === "ALL" || f.category === selectedCategory;
    const matchesSearch =
      f.question.toLowerCase().includes(search.toLowerCase()) ||
      f.answer.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
      {/* Header */}
      <div className="space-y-4 border-b border-white/[0.08] pb-8">
        <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-[-0.03em]">
          Frequently Asked Questions
        </h1>
        <p className="text-zinc-400 text-sm sm:text-base max-w-2xl leading-relaxed">
          Answers about Windows and Office licensing, manual transfer verification, order tracking, and refund eligibility.
        </p>

        {/* Search Bar */}
        <div className="max-w-md pt-2">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search help topics"
              placeholder="Search help topics..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full glass-input pl-10 pr-4 py-2.5 rounded-lg text-sm placeholder:text-zinc-500"
            />
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      {categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? "bg-white text-zinc-950 border-white"
                  : "bg-[#111114] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/[0.18]"
              }`}
            >
              {cat === "ALL" ? "All Topics" : cat}
            </button>
          ))}
        </div>
      )}

      {/* Accordion List */}
      <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
        {loading ? (
          <div className="text-center py-12 text-zinc-500 text-sm">Loading FAQs...</div>
        ) : filteredFaqs.length === 0 ? (
          <div className="text-center py-12 text-zinc-400 text-sm">
            No matching questions found.
          </div>
        ) : (
          filteredFaqs.map((faq) => {
            const isOpen = Boolean(openItems[faq.id]);
            return (
              <div key={faq.id} className="py-1">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleItem(faq.id)}
                  className="w-full py-5 text-left flex items-center justify-between gap-4 group cursor-pointer"
                >
                  <span className="font-semibold text-sm sm:text-base text-white group-hover:text-zinc-200 transition-colors">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-400 group-hover:text-white shrink-0 transition-transform duration-200 ${
                      isOpen ? "rotate-180 text-white" : ""
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="pb-5 pr-8 text-sm text-zinc-400 leading-relaxed whitespace-pre-line">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Support Callout */}
      <div className="p-6 sm:p-8 rounded-2xl bg-[#111114] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1">
          <h2 className="font-semibold text-white text-base">Still need help?</h2>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-md">
            Our support team is available during operating hours for order verification and activation assistance.
          </p>
        </div>
        <a
          href={`mailto:${contactEmail}`}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-lg btn-ink text-xs font-semibold shrink-0"
        >
          <Mail className="w-4 h-4" />
          <span>Email Support</span>
        </a>
      </div>
    </div>
  );
}
