import { NextResponse } from "next/server";
import { findCountryByCode } from "@/lib/countryCodes";
import { getClientIp } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const h = req.headers;

    // Detect country code from reverse proxies (Vercel, Cloudflare, AWS, etc.)
    const headerCountry =
      h.get("x-vercel-ip-country") ||
      h.get("cf-ipcountry") ||
      h.get("x-country-code") ||
      "";

    // Validate client IP extraction via trusted helper without exposing raw IP publicly
    getClientIp(req);

    let detectedCode = headerCountry.trim().toUpperCase();

    // Default to Egypt if local development or header not present
    if (!detectedCode || detectedCode === "XX" || detectedCode === "T1") {
      detectedCode = "EG";
    }

    const matchedCountry = findCountryByCode(detectedCode);

    return NextResponse.json({
      success: true,
      countryCode: matchedCountry.code,
      countryName: matchedCountry.name,
      dialCode: matchedCountry.dialCode,
      flag: matchedCountry.flag,
    });
  } catch (error) {
    console.error("Geo detection error:", error);
    return NextResponse.json({
      success: false,
      countryCode: "EG",
      countryName: "Egypt",
      dialCode: "+20",
      flag: "🇪🇬",
    });
  }
}
