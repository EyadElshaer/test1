import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { createAdminSession, logAdminAudit } from "@/lib/auth";
import { sanitizeString } from "@/lib/sanitizer";
import { verifyGoogleRecaptcha } from "@/lib/recaptcha";
import { checkRateLimit } from "@/lib/rateLimit";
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
    const { username, password, recaptchaToken } = body as {
      username?: unknown;
      password?: unknown;
      recaptchaToken?: string;
    };

    const cleanUsername = sanitizeString(username, 50).toLowerCase();

    // 1. Initial IP & Account Lockout Check
    const securityStatus = checkLoginSecurity(ip, cleanUsername || undefined, "admin");
    if (securityStatus.isLocked) {
      const auditLimit = checkRateLimit(`admin_block_audit_${ip}`, 3, 5 * 60 * 1000);
      if (auditLimit.allowed) {
        await logAdminAudit(
          null,
          "ADMIN_LOGIN_BLOCKED",
          `Blocked attempt from restricted IP: ${ip} (Target: ${cleanUsername})`,
          ip
        );
      }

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
      if (!cleanUsername || !password || typeof password !== "string" || password.length > 128) {
        return NextResponse.json({ error: "Valid username and password are required." }, { status: 400 });
      }

      // 3. Official Google reCAPTCHA Verification (Required only after repeated failed attempts)
      if (securityStatus.requiresCaptcha) {
        const recaptchaCheck = await verifyGoogleRecaptcha(recaptchaToken, ip);
        if (!recaptchaCheck.success) {
          const auditLimit = checkRateLimit(`admin_rc_audit_${ip}`, 5, 5 * 60 * 1000);
          if (auditLimit.allowed) {
            await logAdminAudit(
              null,
              "ADMIN_RECAPTCHA_FAILED",
              recaptchaCheck.error || "Google reCAPTCHA verification failed",
              ip
            );
          }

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

      // 4. Find Admin in Database
      const admin = await prisma.admin.findUnique({
        where: { username: cleanUsername },
      });

      // Constant-time cost-12 dummy bcrypt hash to prevent username timing enumeration
      const DUMMY_BCRYPT_HASH = "$2b$12$sRMjkx6GFLZ.eSWOktyFeusV4NFxAKtkOgJDkGa6IB.WqbH368C.y";

      if (!admin) {
        await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
        const failCount = 5 - securityStatus.remainingAttempts;
        await applyTarpitDelay(failCount);

        const failResult = await recordFailedLogin(ip, cleanUsername, "admin");
        await logAdminAudit(null, "LOGIN_FAILED", `Failed admin login: user "${cleanUsername}" not found`, ip);

        const status = failResult.isLocked ? 429 : 401;
        return NextResponse.json(
          {
            error: failResult.isLocked ? failResult.message : "Invalid username or password.",
            isLocked: failResult.isLocked,
            requiresCaptcha: failResult.requiresCaptcha,
            remainingAttempts: failResult.remainingAttempts,
            retryAfterSeconds: failResult.retryAfterSeconds,
          },
          { status }
        );
      }

      // 5. Verify Password
      const isMatch = await bcrypt.compare(password, admin.passwordHash);

      if (!isMatch) {
        const failCount = 5 - securityStatus.remainingAttempts;
        await applyTarpitDelay(failCount);

        const failResult = await recordFailedLogin(ip, cleanUsername, "admin");
        await logAdminAudit(admin.id, "LOGIN_FAILED", `Incorrect password for admin user "${cleanUsername}"`, ip);

        const status = failResult.isLocked ? 429 : 401;
        return NextResponse.json(
          {
            error: failResult.isLocked ? failResult.message : "Invalid username or password.",
            isLocked: failResult.isLocked,
            requiresCaptcha: failResult.requiresCaptcha,
            remainingAttempts: failResult.remainingAttempts,
            retryAfterSeconds: failResult.retryAfterSeconds,
          },
          { status }
        );
      }

      // 6. Successful Authentication -> Clear security strikes
      recordSuccessfulLogin(ip, cleanUsername, "admin");

      // Create rotated session & set HttpOnly cookie with client metadata
      await createAdminSession(admin.id, ip, req.headers);

      return NextResponse.json({
        success: true,
        admin: {
          id: admin.id,
          username: admin.username,
          email: admin.email,
          role: admin.role,
          mustChangePassword: admin.mustChangePassword,
        },
      });
    } catch (error) {
      console.error("Admin login error:", error);
      return NextResponse.json({ error: "Authentication failed." }, { status: 500 });
    }
  }
