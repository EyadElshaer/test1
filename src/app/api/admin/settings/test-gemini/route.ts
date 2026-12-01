import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getGeminiApiKey } from "@/lib/geminiReceiptVerifier";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin("settings");
    if (!auth.authorized) return auth.response;

    const ip = getClientIp(req);
    const rateCheck = checkRateLimit(`test_gemini_${auth.admin.id}_${ip}`, 5, 5 * 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many Gemini API test requests. Please wait ${rateCheck.retryAfterSec} seconds.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawCandidate = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const keyToTest =
      rawCandidate && !rawCandidate.includes("••••")
        ? rawCandidate
        : (await getGeminiApiKey()).apiKey;

    if (!keyToTest) {
      return NextResponse.json(
        {
          error:
            "No Gemini API key provided. Please paste your key from Google AI Studio (aistudio.google.com).",
        },
        { status: 400 }
      );
    }

    // Active Gemini Flash models
    const verifiedModels = [
      "gemini-2.5-flash",
      "gemini-2.0-flash",
      "gemini-3-flash-preview",
    ];

    let lastError = "";

    for (const model of verifiedModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        const testRes = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": keyToTest,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: "Hello! Answer with 'READY'." }] }],
          }),
          signal: AbortSignal.timeout(10000),
        });

        if (testRes.ok) {
          const data = await testRes.json();
          const reply = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "READY";
          return NextResponse.json({
            success: true,
            message: `Google Gemini connected successfully! (Active Model: ${model})`,
            model,
            reply,
          });
        } else {
          const errText = await testRes.text();
          try {
            const j = JSON.parse(errText);
            lastError = j.error?.message || "API error";
          } catch {
            lastError = `HTTP ${testRes.status}`;
          }
        }
      } catch (fetchErr: unknown) {
        lastError = (fetchErr as { message?: string })?.message || "Connection timeout";
      }
    }

    return NextResponse.json(
      { error: `Connection failed: ${lastError || "Could not reach Gemini service."}` },
      { status: 400 }
    );
  } catch (error) {
    console.error("Gemini test failed:", error);
    return NextResponse.json(
      { error: "Failed to reach Google Gemini API." },
      { status: 500 }
    );
  }
}
