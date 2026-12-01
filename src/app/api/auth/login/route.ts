import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { createUserSession, normalizePhone, isEmail } from "@/lib/userAuth";
import { sanitizeString } from "@/lib/sanitizer";
import { verifyGoogleRecaptcha } from "@/lib/recaptcha";
import {
  getClientIp,
  checkLoginSecurity,
  recordFailedLogin,
  recordSuccessfulLogin,
  applyTarpitDelay,
} from "@/lib/security";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { identifier, password, recaptchaToken } = body as {
      identifier?: unknown;
      password?: unknown;
      recaptchaToken?: string;
    };

    const trimmed = sanitizeString(identifier, 100);
    const normalizedIdentifier = trimmed
      ? isEmail(trimmed)
        ? trimmed.toLowerCase()
        : normalizePhone(trimmed) || trimmed
      : "";

    // 1. Check IP & Account Lockout Status
    const securityStatus = checkLoginSecurity(ip, normalizedIdentifier || undefined, "customer");
    if (securityStatus.isLocked) {
      return NextResponse.json(
        {
          error: securityStatus.message,
          isLocked: true,
          retryAfterSeconds: securityStatus.retryAfterSeconds,
          remainingAttempts: 0,
        },
        { status: 429 }
      );
    }

    // 2. Validate input fields
    if (!trimmed) {
      return NextResponse.json(
        { error: "Please enter your email address or phone number." },
        { status: 400 }
      );
    }

      if (!password || typeof password !== "string" || password.length > 128) {
        return NextResponse.json(
          { error: "Please enter a valid password." },
          { status: 400 }
        );
      }

      // 3. Official Google reCAPTCHA Verification (Required only after repeated failed attempts)
      if (securityStatus.requiresCaptcha) {
        const recaptchaCheck = await verifyGoogleRecaptcha(recaptchaToken, ip);
        if (!recaptchaCheck.success) {
          return NextResponse.json(
            {
              error: recaptchaCheck.error || "Please complete the 'I'm not a robot' verification checkbox.",
              requiresCaptcha: true,
              recaptchaFailed: true,
              remainingAttempts: securityStatus.remainingAttempts,
            },
            { status: 403 }
          );
        }
      }

      // 4. Look up user account
      let user = null;
      if (isEmail(trimmed)) {
        user = await prisma.user.findUnique({
          where: { email: trimmed.toLowerCase() },
        });
      } else {
        const normalized = normalizePhone(trimmed);
        user = await prisma.user.findFirst({
          where: {
            OR: [{ phone: normalized }, { phone: trimmed }],
          },
        });
      }

      // Constant-time cost-12 dummy bcrypt hash to prevent account enumeration via timing side-channel
      const DUMMY_BCRYPT_HASH = "$2b$12$sRMjkx6GFLZ.eSWOktyFeusV4NFxAKtkOgJDkGa6IB.WqbH368C.y";

      if (!user) {
        await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
        const failCount = 10 - securityStatus.remainingAttempts;
        await applyTarpitDelay(failCount);

        // Record failed attempt to stop blind credential stuffing
        const failResult = await recordFailedLogin(ip, normalizedIdentifier, "customer");
        const status = failResult.isLocked ? 429 : 401;

        return NextResponse.json(
          {
            error: failResult.isLocked
              ? failResult.message
              : "Invalid credentials. Please check your email/phone and password.",
            isLocked: failResult.isLocked,
            requiresCaptcha: failResult.requiresCaptcha,
            remainingAttempts: failResult.remainingAttempts,
            retryAfterSeconds: failResult.retryAfterSeconds,
          },
          { status }
        );
      }

      // 5. Verify Password
      if (!user.passwordHash) {
        await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
        const failCount = 10 - securityStatus.remainingAttempts;
        await applyTarpitDelay(failCount);

        const failResult = await recordFailedLogin(ip, normalizedIdentifier, "customer");
        const status = failResult.isLocked ? 429 : 401;

        return NextResponse.json(
          {
            error: failResult.isLocked
              ? failResult.message
            : "Invalid credentials. Please check your email/phone and password.",
            isLocked: failResult.isLocked,
            requiresCaptcha: failResult.requiresCaptcha,
            remainingAttempts: failResult.remainingAttempts,
            retryAfterSeconds: failResult.retryAfterSeconds,
          },
          { status }
        );
      }

      const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

      if (!isPasswordValid) {
        // Tarpit delay against brute-force dictionary attacks
        const failCount = 10 - securityStatus.remainingAttempts;
        await applyTarpitDelay(failCount);

        // Record failed login strike
        const failResult = await recordFailedLogin(ip, normalizedIdentifier, "customer");
        const status = failResult.isLocked ? 429 : 401;

        return NextResponse.json(
          {
            error: failResult.isLocked
              ? failResult.message
              : "Invalid credentials. Please check your email/phone and password.",
            isLocked: failResult.isLocked,
            requiresCaptcha: failResult.requiresCaptcha,
            remainingAttempts: failResult.remainingAttempts,
            retryAfterSeconds: failResult.retryAfterSeconds,
          },
          { status }
        );
      }

      // 6. Login Success -> Reset failure records immediately
      recordSuccessfulLogin(ip, normalizedIdentifier, "customer");

      // 7. Create rotated user session cookie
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
          createdAt: user.createdAt,
        },
        message: "Logged in successfully!",
      });
    } catch (error: any) {
      console.error("Login error:", error);
      return NextResponse.json(
        { error: "Failed to log in. Please try again." },
        { status: 500 }
      );
    }
  }
