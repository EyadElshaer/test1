import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { getUserSession, invalidateAllUserSessions, createUserSession } from "@/lib/userAuth";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const sessionUser = await getUserSession();
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Rate limit: max 5 password change attempts per 15 minutes per user & IP
    const userRate = checkRateLimit(`pwd_change_user_${sessionUser.id}`, 5, 15 * 60 * 1000);
    const ipRate = checkRateLimit(`pwd_change_${ip}_${sessionUser.id}`, 5, 15 * 60 * 1000);
    const rateCheck = !userRate.allowed ? userRate : ipRate;
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many password change attempts. Please wait ${rateCheck.retryAfterSec} seconds.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { currentPassword, newPassword } = body as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };

    if (!newPassword || typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
      return NextResponse.json(
        { error: "New password must be between 8 and 128 characters long." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: {
        id: true,
        passwordHash: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User account not found." }, { status: 404 });
    }

    // If the user already has a password set, verify their current password
    if (user.passwordHash) {
        if (!currentPassword || typeof currentPassword !== "string" || currentPassword.length > 128) {
          return NextResponse.json(
            { error: "Please enter your current password to confirm this change." },
            { status: 400 }
          );
        }
        const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
        if (!isMatch) {
          await new Promise((r) => setTimeout(r, 1000));
          return NextResponse.json(
            { error: "Current password does not match. Please try again." },
            { status: 400 }
          );
        }
      }

      const newHash = await bcrypt.hash(newPassword, 12);

      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
        },
      });

      // Invalidate all existing sessions for this user and issue a fresh rotated session
      await invalidateAllUserSessions(user.id, false);
      await createUserSession(user.id, req.headers);

      return NextResponse.json({
        success: true,
        message: user.passwordHash
          ? "Password updated successfully!"
          : "Password created successfully! You can now log in using your password.",
      });
    } catch (error) {
      console.error("Error setting/changing user password:", error);
      return NextResponse.json({ error: "Failed to update password." }, { status: 500 });
    }
  }
