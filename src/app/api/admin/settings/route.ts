import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { sanitizeString, sanitizeSafeUrl } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";
import { invalidateGeminiConfigCache } from "@/lib/geminiReceiptVerifier";

const ALLOWED_SETTING_KEYS = new Set([
  "store_name",
  "store_tagline",
  "site_url",
  "currency",
  "contact_email",
  "contact_whatsapp",
  "contact_phone",
  "working_hours",
  "support_hours",
  "announcement_banner",
  "announcement_banner_enabled",
  "announcement_banner_text",
  "announcement_banner_link",
  "hero_heading",
  "hero_subheading",
  "footer_text",
  "status_desc_pending",
  "status_desc_approved",
  "status_desc_done",
  "status_desc_rejected",
  "checkout_instructions_note",
  "refund_policy_summary",
  "faq_intro_text",
  "support_note",
  "social_facebook",
  "social_instagram",
  "social_twitter",
  "social_discord",
  "social_telegram",
  "telegram_enabled",
  "telegram_bot_token",
  "telegram_chat_id",
  "gemini_verification_enabled",
  "gemini_api_key",
  "google_sheets_enabled",
  "google_sheets_webhook_url",
  "recaptcha_enabled",
  "recaptcha_site_key",
  "recaptcha_secret_key",
]);

const SENSITIVE_SECRET_KEYS = new Set([
  "gemini_api_key",
  "telegram_bot_token",
  "recaptcha_secret_key",
  "google_sheets_webhook_url",
]);

function maskSecretValue(val: string): string {
  if (!val || val.length <= 6) return val ? "••••••••" : "";
  return `••••••••${val.slice(-4)}`;
}

export async function GET() {
  try {
    const auth = await requireAdmin("settings");
    if (!auth.authorized) return auth.response;

    const settings = await prisma.storeSetting.findMany();
    const settingsMap: Record<string, string> = {};
    for (const s of settings) {
      if (SENSITIVE_SECRET_KEYS.has(s.key) && s.value) {
        settingsMap[s.key] = maskSecretValue(s.value);
      } else {
        settingsMap[s.key] = s.value;
      }
    }

    return NextResponse.json({ success: true, settings: settingsMap });
  } catch (error) {
    console.error("Failed to load settings:", error);
    return NextResponse.json({ error: "Failed to load store settings." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin("settings");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid settings payload." }, { status: 400 });
    }

    const settingsPayload =
      body.settings && typeof body.settings === "object" && !Array.isArray(body.settings)
        ? body.settings
        : body;

    const updates: Array<{ key: string; cleanVal: string }> = [];

    for (const [key, value] of Object.entries(settingsPayload)) {
      if (typeof key !== "string" || typeof value !== "string") continue;
      if (!ALLOWED_SETTING_KEYS.has(key)) continue;

      // Do not overwrite sensitive secrets if the client returned the masked placeholder
      if (SENSITIVE_SECRET_KEYS.has(key) && value.includes("••••")) {
        continue;
      }

          const trimmed = value.trim();

          // Validate URL fields before writing anything
          if (key === "google_sheets_webhook_url" && trimmed) {
            if (!trimmed.startsWith("https://script.google.com/macros/s/")) {
              return NextResponse.json(
                {
                  error:
                    "Invalid Google Sheets Webhook URL. Must begin with https://script.google.com/macros/s/",
                },
                { status: 400 }
              );
            }
          }

          if (key === "site_url" && trimmed) {
            const safeSite = sanitizeSafeUrl(trimmed, { allowedProtocols: ["https:", "http:"] });
            if (!safeSite) {
              return NextResponse.json(
                { error: "Invalid site URL. Must start with https:// or http://." },
                { status: 400 }
              );
            }
          }

          const cleanVal = SENSITIVE_SECRET_KEYS.has(key)
              ? trimmed.slice(0, 500)
              : sanitizeString(value, 2000);

          updates.push({ key, cleanVal });
        }

        if (updates.length > 0) {
          await prisma.$transaction(
            updates.map(({ key, cleanVal }) =>
              prisma.storeSetting.upsert({
                where: { key },
                update: { value: cleanVal },
                create: { key, value: cleanVal },
              })
            )
          );
        }

        invalidateGeminiConfigCache();

        await logAdminAudit(
          admin.id,
          "SETTINGS_UPDATED",
          `Store configuration settings updated (${updates.length} key(s))`,
          getClientIp(req)
        );

        return NextResponse.json({ success: true, message: "Settings saved successfully." });
      } catch (error) {
        console.error("Failed to save settings:", error);
        return NextResponse.json({ error: "Failed to update settings." }, { status: 500 });
      }
    }
