import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import prisma from "@/lib/prisma";
import {
  exchangeGoogleCode,
  fetchGoogleUserInfo,
  fetchGoogleUserPhoneNumber,
  syncGoogleUser,
  getSiteBaseUrl,
} from "@/lib/googleAuth";
import { createUserSession, getUserSession, normalizePhone } from "@/lib/userAuth";
import { sanitizeRedirectPath } from "@/lib/sanitizer";

export const dynamic = "force-dynamic";

interface StoredOAuthState {
  token: string;
  redirect?: string;
  action?: "link" | "login";
  userId?: string;
}

/**
 * GET: Handles the callback from Google OAuth 2.0 authorization server
 */
export async function GET(req: Request) {
  const baseUrl = getSiteBaseUrl(req);
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const cookieStore = await cookies();

  const storedCookieRaw = cookieStore.get("premikeys_google_state")?.value;
  cookieStore.delete("premikeys_google_state");

    let cookieState: StoredOAuthState | null = null;
    if (storedCookieRaw) {
      try {
          const parsed = JSON.parse(storedCookieRaw);
          if (parsed && typeof parsed.token === "string") {
            cookieState = parsed;
          }
        } catch {
          // Backwards-compatibility if raw token string was stored
          cookieState = { token: storedCookieRaw, action: "login" };
        }
      }

      let decodedQueryState: { token?: string } | null = null;
      if (state) {
        try {
          decodedQueryState = JSON.parse(Buffer.from(state, "base64url").toString("utf-8"));
        } catch {
          decodedQueryState = null;
        }
      }

      // Trust ONLY the HttpOnly cookie's action, userId, and redirect target (never query-string state)
      const destination = sanitizeRedirectPath(cookieState?.redirect, "/account/orders");
      const isLinkAction = cookieState?.action === "link";
      const fallbackUrlPath = isLinkAction ? "/account" : "/login";

      // 1. Handle user cancellation or Google authorization error
      if (error) {
        console.warn("Google OAuth callback error returned by Google:", error);
        const redirectUrl = new URL(fallbackUrlPath, baseUrl);
        redirectUrl.searchParams.set(
          "error",
          error === "access_denied" ? "google_cancelled" : "google_auth_failed"
        );
        if (!isLinkAction && destination) redirectUrl.searchParams.set("redirect", destination);
        return NextResponse.redirect(redirectUrl);
      }

      if (!code) {
        const redirectUrl = new URL(fallbackUrlPath, baseUrl);
        redirectUrl.searchParams.set("error", "missing_code");
        return NextResponse.redirect(redirectUrl);
      }

      // 2. Anti-CSRF constant-time state token verification
      let stateIsValid = false;
        if (
          decodedQueryState?.token &&
          typeof decodedQueryState.token === "string" &&
          cookieState?.token &&
          typeof cookieState.token === "string"
        ) {
          const a = Buffer.from(decodedQueryState.token, "utf8");
          const b = Buffer.from(cookieState.token, "utf8");
          if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
            stateIsValid = true;
          }
        }

        if (!stateIsValid) {
          console.warn("Google OAuth state token mismatch (possible CSRF or expired session)");
          const redirectUrl = new URL(fallbackUrlPath, baseUrl);
          redirectUrl.searchParams.set("error", "invalid_state");
          return NextResponse.redirect(redirectUrl);
        }

        try {
          // 3. Exchange authorization code for tokens
          const tokens = await exchangeGoogleCode(code, req);

          // 4. Retrieve verified user profile from Google (fetchGoogleUserInfo enforces email_verified)
          const profile = await fetchGoogleUserInfo(tokens.access_token);
          const phoneNumber = await fetchGoogleUserPhoneNumber(tokens.access_token).catch(() => null);

            // 5. Account Linking flow — strictly verify active authenticated session matches cookie userId
            if (isLinkAction) {
              const sessionUser = await getUserSession();
              if (!sessionUser || !cookieState?.userId || sessionUser.id !== cookieState.userId) {
                const targetUrl = new URL("/account", baseUrl);
                targetUrl.searchParams.set("error", "session_mismatch");
                return NextResponse.redirect(targetUrl);
              }

              const linkingUserId = sessionUser.id;

              // Ensure this Google account is not already linked to ANOTHER customer
              const existingGoogleUser = await prisma.user.findFirst({
                where: {
                  googleId: profile.sub,
                  NOT: { id: linkingUserId },
                },
              });

              if (existingGoogleUser) {
                const targetUrl = new URL("/account", baseUrl);
                targetUrl.searchParams.set("error", "google_already_linked");
                return NextResponse.redirect(targetUrl);
              }

              const currentUser = await prisma.user.findUnique({
                where: { id: linkingUserId },
              });

              if (!currentUser) {
                return NextResponse.redirect(new URL("/login?error=account_not_found", baseUrl));
              }

              // Do not overwrite an existing different Google link
              if (currentUser.googleId && currentUser.googleId !== profile.sub) {
                const targetUrl = new URL("/account", baseUrl);
                targetUrl.searchParams.set("error", "google_already_linked");
                return NextResponse.redirect(targetUrl);
              }

                const updates: {
                  googleId: string;
              avatar ?: string;
              email ?: string;
              phone ?: string;
            } = {
              googleId: profile.sub,
      };

            if (!currentUser.avatar && profile.picture) {
              updates.avatar = profile.picture;
            }

              const verifiedGoogleEmail = profile.email.trim().toLowerCase();

              // If user had no email, attach verified Google email if not already taken
              if (!currentUser.email && verifiedGoogleEmail) {
                const emailTaken = await prisma.user.findFirst({
                  where: { email: verifiedGoogleEmail, NOT: { id: linkingUserId } },
                });
                if (!emailTaken) {
                  updates.email = verifiedGoogleEmail;
                }
              }

              // If user had no phone, attach Google phone if retrieved and not taken
              if (!currentUser.phone && phoneNumber) {
                const cleanPhone = normalizePhone(phoneNumber);
                if (cleanPhone) {
                  const phoneTaken = await prisma.user.findFirst({
                    where: { phone: cleanPhone, NOT: { id: linkingUserId } },
                  });
                  if (!phoneTaken) {
                    updates.phone = cleanPhone;
                  }
                }
              }

              await prisma.user.update({
                where: { id: linkingUserId },
                data: updates,
              });

              // Security: Backlink unassigned guest orders ONLY by Google's cryptographically verified email,
              // never by unverified local profile email or phone number.
              try {
                  if (
                    (profile.email_verified === true || profile.email_verified === "true") &&
                    verifiedGoogleEmail
                  ) {
                    await prisma.order.updateMany({
                      where: {
                        userId: null,
                        customerEmail: verifiedGoogleEmail,
                      },
                      data: { userId: linkingUserId },
                    });
                  }
                } catch (err) {
                  console.warn("Backlink orders error during link:", err);
                }

                const targetUrl = new URL(destination || "/account", baseUrl);
                targetUrl.searchParams.set("success", "google_linked");
                return NextResponse.redirect(targetUrl);
              }

    // 6. Normal sign-in or registration with Google
    const user = await syncGoogleUser(profile, phoneNumber);

              // 7. Create persistent user session cookie
              await createUserSession(user.id, req.headers);

              // 8. Redirect to requested destination or account dashboard
              const targetUrl = new URL(destination, baseUrl);
              return NextResponse.redirect(targetUrl);
            } catch (exchangeError) {
              console.error("Error processing Google OAuth tokens:", exchangeError);
              const redirectUrl = new URL(fallbackUrlPath, baseUrl);
              redirectUrl.searchParams.set("error", "google_exchange_failed");
              if (!isLinkAction && destination) redirectUrl.searchParams.set("redirect", destination);
              return NextResponse.redirect(redirectUrl);
            }
          }
