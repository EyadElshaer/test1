import prisma from "@/lib/prisma";

export interface RecaptchaVerifyResult {
  success: boolean;
  error?: string;
  hostname?: string;
}

export async function getRecaptchaConfig(): Promise<{ siteKey: string; enabled: boolean }> {
  let siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY?.trim() || "";
  let explicitlyDisabled = false;
  try {
      const dbSettings = await prisma.storeSetting.findMany({
        where: { key: { in: ["recaptcha_site_key", "recaptcha_enabled"] } },
      });
    const map: Record<string, string> = {};
    for (const s of dbSettings) {
      map[s.key] = s.value;
    }
  if (map.recaptcha_enabled === "false") {
    explicitlyDisabled = true;
  }
  if (map.recaptcha_site_key?.trim()) {
    siteKey = map.recaptcha_site_key.trim();
  }
} catch {
  // Fallback to environment configuration if DB lookup fails
}

if (explicitlyDisabled) {
  return { siteKey: "", enabled: false };
}

return { siteKey, enabled: Boolean(siteKey) };
}

/**
 * Retrieve Google reCAPTCHA secret key from environment or database Store Settings.
 */
export async function getRecaptchaSecretKey(): Promise<string> {
  let secretKey = process.env.RECAPTCHA_SECRET_KEY?.trim() || "";

  try {
    const dbSetting = await prisma.storeSetting.findUnique({
      where: { key: "recaptcha_secret_key" },
    });
    if (dbSetting?.value?.trim()) {
      secretKey = dbSetting.value.trim();
    }
  } catch {
    // Fallback to environment variable
  }

  return secretKey;
}

/**
 * Verify Google reCAPTCHA token with Google official siteverify endpoint.
 */
export async function verifyGoogleRecaptcha(
  token: string | null | undefined,
  remoteIp?: string
): Promise<RecaptchaVerifyResult> {
  const { enabled } = await getRecaptchaConfig();
  if (!enabled) {
    return { success: true };
  }

  const secret = await getRecaptchaSecretKey();
  if (!secret) {
    // If reCAPTCHA secret is not configured in environment or database, skip external check
    return { success: true };
  }

  if (!token || typeof token !== "string" || !token.trim()) {
    return {
      success: false,
      error: "Please complete the Google reCAPTCHA 'I'm not a robot' checkbox.",
    };
  }

  try {
    const verifyUrl = "https://www.google.com/recaptcha/api/siteverify";
    const params = new URLSearchParams({
      secret,
      response: token.trim(),
    });
    if (remoteIp && remoteIp !== "127.0.0.1") {
      params.set("remoteip", remoteIp);
    }

    const res = await fetch(verifyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(8000),
    });

    const data = await res.json();

    if (!data.success) {
      const errorCodes = Array.isArray(data["error-codes"])
        ? data["error-codes"].join(", ")
        : "verification_failed";
      return {
        success: false,
        error: `reCAPTCHA verification failed (${errorCodes}). Please check the box again.`,
      };
    }

    // In production with a non-localhost NEXT_PUBLIC_SITE_URL, verify returned hostname matches
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    if (
      process.env.NODE_ENV === "production" &&
      siteUrl &&
      !siteUrl.includes("localhost") &&
      !siteUrl.includes("127.0.0.1") &&
      typeof data.hostname === "string" &&
      data.hostname.trim()
    ) {
      try {
        const expectedHost = new URL(siteUrl).hostname.toLowerCase();
        const actualHost = data.hostname.trim().toLowerCase();
        if (actualHost !== expectedHost && !actualHost.endsWith(`.${expectedHost}`)) {
          return {
            success: false,
            error: "reCAPTCHA hostname mismatch. Please refresh and try again.",
          };
        }
      } catch {
        // Ignore malformed site URL
      }
    }

    return {
      success: true,
      hostname: data.hostname,
    };
  } catch (err) {
    console.error("Google reCAPTCHA verification exception:", err);
    return {
      success: false,
      error: "Unable to contact Google reCAPTCHA verification service.",
    };
  }
}
