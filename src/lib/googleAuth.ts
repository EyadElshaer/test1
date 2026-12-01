import prisma from "@/lib/prisma";
import { normalizePhone } from "@/lib/userAuth";

export interface GoogleProfile {
  sub: string;
  email: string;
  email_verified: boolean | string;
  name: string;
  picture?: string;
  given_name?: string;
  family_name?: string;
}

export function getGoogleClientId(): string {
  return (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
    ""
  ).trim();
}

export function getGoogleClientSecret(): string {
  return (process.env.GOOGLE_CLIENT_SECRET || "").trim();
}

export function getSiteBaseUrl(req?: Request): string {
  // 1. Prioritize explicitly configured production site URL to prevent Host Header Poisoning
  if (process.env.NEXT_PUBLIC_SITE_URL && !process.env.NEXT_PUBLIC_SITE_URL.includes("localhost")) {
    return process.env.NEXT_PUBLIC_SITE_URL.trim().replace(/\/+$/, "");
  }

  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/\/+$/, "")}`;
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL.replace(/\/+$/, "")}`;
  }

  // 2. In local development or trusted domain, validate host strictly against exact allowlist
  if (req) {
    const rawHost = (req.headers.get("host") || "").trim().toLowerCase();
    if (/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(rawHost)) {
      return `http://${rawHost}`;
    }
    if (rawHost === "premikeys.com" || rawHost === "www.premikeys.com") {
      return `https://${rawHost}`;
    }
  }

    if (process.env.NEXT_PUBLIC_SITE_URL) {
      return process.env.NEXT_PUBLIC_SITE_URL.trim().replace(/\/+$/, "");
    }

    return "http://localhost:3000";
  }

    export function getGoogleRedirectUri(req?: Request): string {
      return `${getSiteBaseUrl(req)}/api/auth/google/callback`;
    }

    export function isGoogleAuthConfigured(): boolean {
      return Boolean(getGoogleClientId() && getGoogleClientSecret());
    }

  /**
   * Builds the Google OAuth 2.0 authorization URL for redirect-based login
   */
  export function buildGoogleOAuthUrl(stateParam: string, req?: Request): string {
    const clientId = getGoogleClientId();
    const redirectUri = getGoogleRedirectUri(req);

      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        access_type: "offline",
        prompt: "select_account consent",
        state: stateParam,
      });

      return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    }

    /**
     * Exchanges the Google authorization code for access and ID tokens
     */
    export async function exchangeGoogleCode(
      code: string,
      req?: Request
    ): Promise<{ access_token: string; id_token?: string }> {
      const clientId = getGoogleClientId();
      const clientSecret = getGoogleClientSecret();
      const redirectUri = getGoogleRedirectUri(req);

      const bodyParams = new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      });

      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: bodyParams.toString(),
        signal: AbortSignal.timeout(10000),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error_description || data.error || "Failed to exchange Google authorization code"
        );
      }

        return data;
      }

      /**
       * Retrieves the user profile from Google's userinfo endpoint and enforces verified email
       */
      export async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleProfile> {
        const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          signal: AbortSignal.timeout(10000),
        });

        const data = await res.json();
        if (!res.ok || !data.sub || !data.email) {
          throw new Error("Failed to fetch verified user profile from Google");
        }

          const isVerified = data.email_verified === true || data.email_verified === "true";
          if (!isVerified) {
            throw new Error("Google email address is not verified.");
          }

          return data as GoogleProfile;
        }

        /**
         * Verifies a Google ID token / GIS One Tap credential
         */
        export async function verifyGoogleCredential(credential: string): Promise<GoogleProfile> {
          const configuredClientId = getGoogleClientId();
          if (!configuredClientId) {
            throw new Error("Google OAuth is not configured.");
          }

          const res = await fetch(
            `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
            { signal: AbortSignal.timeout(10000) }
          );

          const data = await res.json();
          if (!res.ok || data.error || !data.sub || !data.email) {
            throw new Error(data.error_description || "Invalid Google ID token");
          }

              if (data.aud !== configuredClientId) {
                throw new Error("Google ID token client audience mismatch");
              }

                const isVerified =
                  data.email_verified === true || data.email_verified === "true";
                if (!isVerified) {
                  throw new Error("Google email address is not verified.");
                }

                return {
                  sub: data.sub,
                  email: data.email,
                  email_verified: isVerified,
                  name: data.name || data.given_name || "Customer",
                  picture: data.picture,
                  given_name: data.given_name,
                  family_name: data.family_name,
                };
              }

              /**
               * Attempts to retrieve user's phone number from Google People API if accessible
               */
              export async function fetchGoogleUserPhoneNumber(accessToken: string): Promise<string | null> {
                try {
                  const res = await fetch(
                    "https://people.googleapis.com/v1/people/me?personFields=phoneNumbers",
                    {
                      headers: {
                        Authorization: `Bearer ${accessToken}`,
                      },
                      signal: AbortSignal.timeout(10000),
                    }
                  );

                  if (!res.ok) {
                    return null;
                  }

                  const data = await res.json();
                  if (Array.isArray(data.phoneNumbers) && data.phoneNumbers.length > 0) {
                    const primaryPhone =
                      data.phoneNumbers.find((p: { metadata?: { primary?: boolean } }) => p.metadata?.primary) ||
                      data.phoneNumbers[0];
                    const val = primaryPhone?.value || primaryPhone?.canonicalForm;
                    if (val && typeof val === "string") {
                      return val.trim();
                    }
                  }
                  return null;
                } catch {
                  return null;
                }
              }

                /**
                 * Looks up existing user by googleId or verified email, or creates a new user, and backlinks past orders
                 */
                export async function syncGoogleUser(
                  profile: GoogleProfile,
                  rawPhoneNumber?: string | null
                ) {
                  const isVerifiedEmail =
                    profile.email_verified === true || profile.email_verified === "true";
                  if (!isVerifiedEmail) {
                    throw new Error("Google email address is not verified.");
                  }

                    const cleanEmail = profile.email.trim().toLowerCase();
                    const displayName = profile.name?.trim() || "Customer";
                    const cleanPhone = rawPhoneNumber ? normalizePhone(rawPhoneNumber) : null;

                    // 1. Search by Google sub ID first, then by verified email
                    let user = await prisma.user.findUnique({
                      where: { googleId: profile.sub },
                    });

                    if(!user) {
                      const emailMatch = await prisma.user.findUnique({
                        where: { email: cleanEmail },
                      });
                          if (emailMatch) {
                            if (emailMatch.googleId && emailMatch.googleId !== profile.sub) {
                              throw new Error("This email address is already linked to a different Google account.");
                            }
                            user = emailMatch;
                          }
                        }

                          if (user) {
                            const updates: {
                              googleId?: string;
                              avatar?: string;
                              name?: string;
                              phone?: string;
                            } = {};
                            if (!user.googleId) {
                              updates.googleId = profile.sub;
                            }
                            if (profile.picture && (!user.avatar || user.authProvider === "google")) {
                              updates.avatar = profile.picture;
                            }
                            if (!user.name && displayName) {
                              updates.name = displayName;
                            }
                            if (!user.phone && cleanPhone) {
                              const phoneTaken = await prisma.user.findFirst({
                                where: { phone: cleanPhone, NOT: { id: user.id } },
                              });
                              if (!phoneTaken) {
                                updates.phone = cleanPhone;
                              }
                            }

                              if(Object.keys(updates).length > 0) {
                              user = await prisma.user.update({
                                where: { id: user.id },
                                data: updates,
                              });
                            }
                              } else {
                                let phoneToSet: string | null = null;
                                if (cleanPhone) {
                                  const phoneTaken = await prisma.user.findUnique({
                                    where: { phone: cleanPhone },
                                  });
                                  if (!phoneTaken) {
                                    phoneToSet = cleanPhone;
                                  }
                                }

                                user = await prisma.user.create({
                                  data: {
                                    name: displayName,
                                    email: cleanEmail,
                                    phone: phoneToSet,
                                    googleId: profile.sub,
                                    avatar: profile.picture || null,
                                    authProvider: "google",
                                    passwordHash: null,
                                  },
                                });
                              }

                              // 2. Link guest orders ONLY by Google-verified email address (never by unverified phone)
                              try {
                                await prisma.order.updateMany({
                                  where: {
                                    userId: null,
                                    customerEmail: cleanEmail,
                                  },
                                  data: {
                                    userId: user.id,
                                  },
                                });
                              } catch (linkErr) {
                                console.warn("Could not backlink guest orders to Google user:", linkErr);
                              }

                              return user;
                            }
