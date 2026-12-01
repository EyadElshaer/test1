import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { testGoogleSheetsWebhook } from "@/lib/googleSheets";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin("settings");
    if (!auth.authorized) return auth.response;

    const ip = getClientIp(req);
    const rate = checkRateLimit(`gs_test_${auth.admin.id}_${ip}`, 10, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Please try again in ${rate.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }
    const webhookUrl = typeof body?.webhookUrl === "string" ? body.webhookUrl : undefined;

    const result = await testGoogleSheetsWebhook(webhookUrl);

    if (!result.success) {
      return NextResponse.json({ error: result.error || "Connection test failed." }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Connected to Google Sheets successfully!",
    });
  } catch (error) {
    console.error("Google Sheets test route error:", error);
    return NextResponse.json({ error: "Failed to test Google Sheets connection." }, { status: 500 });
  }
}
