import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

const PUBLIC_SETTING_KEYS = [
  "store_name",
  "store_tagline",
  "contact_email",
  "contact_whatsapp",
  "contact_phone",
  "working_hours",
  "support_hours",
  "announcement_banner",
  "announcement_banner_enabled",
  "announcement_banner_text",
  "announcement_banner_link",
  "footer_text",
  "hero_heading",
  "hero_subheading",
  "currency",
  "site_url",
  "theme_color",
  "social_facebook",
  "social_instagram",
  "social_twitter",
  "social_discord",
  "social_telegram",
  "faq_intro_text",
  "support_note",
] as const;

export async function GET() {
  try {
    // Strict DB-level Allowlist: never load private API keys or secrets into memory on a public route
    const settings = await prisma.storeSetting.findMany({
      where: {
        key: { in: [...PUBLIC_SETTING_KEYS] },
      },
      select: { key: true, value: true },
    });
    const settingsMap: Record<string, string> = {};

    for (const s of settings) {
      settingsMap[s.key] = s.value;
    }

    return NextResponse.json(
      { success: true, settings: settingsMap },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    console.error("Failed to load public settings:", error);
    return NextResponse.json({ error: "Failed to load store settings." }, { status: 500 });
  }
}
