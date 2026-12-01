import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import {
  isGoogleAuthConfigured,
  buildGoogleOAuthUrl,
  verifyGoogleCredential,
  syncGoogleUser,
  getSiteBaseUrl,
} from "@/lib/googleAuth";
import { createUserSession, getUserSession } from "@/lib/userAuth";
import { sanitizeRedirectPath } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/**
 * GET: Starts the Google OAuth 2.0 redirect flow (Login or Link Account)
 */
export async function GET(req: Request) {
  const baseUrl = getSiteBaseUrl(req);
  try {
    const { searchParams } = new URL(req.url);
    const redirectTarget = sanitizeRedirectPath(searchParams.get("redirect"), "/account/orders");
    const requestedAction = searchParams.get("action") === "link" ? "link" : "login";

    // 1. Check if Google OAuth credentials are set in environment
    if (!isGoogleAuthConfigured()) {
      const errorUrl = new URL(requestedAction === "link" ? "/account" : "/login", baseUrl);
      errorUrl.searchParams.set("error", "google_not_configured");
      if (redirectTarget) errorUrl.searchParams.set("redirect", redirectTarget);
      return NextResponse.redirect(errorUrl);
    }

    // Check if user is currently logged in (required for account linking)
    const currentUser = await getUserSession();
    if (requestedAction === "link" && !currentUser) {
      const loginUrl = new URL("/login", baseUrl);
      loginUrl.searchParams.set("redirect", "/account");
      return NextResponse.redirect(loginUrl);
    }

    // 2. Generate cryptographically random state & store authoritative state in HttpOnly cookie
    const randomState = crypto.randomBytes(24).toString("hex");
    const cookiePayload = JSON.stringify({
      token: randomState,
      redirect: redirectTarget,
      action: requestedAction,
      userId: requestedAction === "link" && currentUser ? currentUser.id : undefined,
    });

    // Keep state query parameter minimal (plus redirect for backwards-compatible inspection)
    const stateParam = Buffer.from(
      JSON.stringify({
        token: randomState,
        redirect: redirectTarget,
      })
    ).toString("base64url");

    // 3. Store the full authoritative state in an HTTP-only cookie
    const cookieStore = await cookies();
      cookieStore.set("premikeys_google_state", cookiePayload, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 10, // 10 minutes expiry
      });

      // 4. Redirect the user to Google's consent dialog
      const googleUrl = buildGoogleOAuthUrl(stateParam, req);
      return NextResponse.redirect(googleUrl);
    } catch (error) {
      console.error("Google OAuth initiate error:", error);
      const fallbackUrl = new URL("/login?error=google_failed", baseUrl);
      return NextResponse.redirect(fallbackUrl);
    }
  }

/**
 * POST: Handles Google ID token / GIS One-Tap credentials
 */
export async function POST(req: Request) {
    try {
      const ip = getClientIp(req);
      const rate = checkRateLimit(`google_onetap_${ip}`, 15, 10 * 60 * 1000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: "Too many authentication requests. Please try again shortly." },
          { status: 429 }
        );
      }

      if (!isGoogleAuthConfigured()) {
        return NextResponse.json(
          { error: "Google Sign-In is currently unavailable." },
          { status: 503 }
        );
      }

      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object") {
        return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
      }
      const { credential } = body as { credential?: unknown };

      if (!credential || typeof credential !== "string") {
        return NextResponse.json(
          { error: "Google credential token is missing." },
          { status: 400 }
        );
      }

      // 1. Verify credential token with Google
      const profile = await verifyGoogleCredential(credential);

      // 2. Create or sync user in database
      const user = await syncGoogleUser(profile);

      // 3. Issue persistent session cookie
      await createUserSession(user.id, req.headers);

      return NextResponse.json({
        success: true,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          avatar: user.avatar,
          authProvider: user.authProvider,
          googleId: user.googleId,
          hasGoogle: Boolean(user.googleId),
          hasPassword: Boolean(user.passwordHash),
          createdAt: user.createdAt,
        },
        message: "Logged in with Google successfully!",
      });
    } catch (error) {
      console.error("Google verify token error:", error);
      return NextResponse.json(
        { error: "Failed to authenticate with Google." },
        { status: 400 }
      );
    }
  }
