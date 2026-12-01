import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getUserSession, isEmail, normalizePhone } from "@/lib/userAuth";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";
import { sanitizeString } from "@/lib/sanitizer";
import {
  findCountryByCode,
  detectCountryFromPhone,
  validatePhoneForCountry,
} from "@/lib/countryCodes";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  try {
    const ip = getClientIp(req);
    const sessionUser = await getUserSession();
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Rate limit: max 10 profile updates per 10 minutes per user (and per IP)
    const userRateCheck = checkRateLimit(`profile_upd_user_${sessionUser.id}`, 10, 10 * 60 * 1000);
    const ipRateCheck = checkRateLimit(`profile_upd_${ip}_${sessionUser.id}`, 10, 10 * 60 * 1000);
    const rateCheck = !userRateCheck.allowed ? userRateCheck : ipRateCheck;
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many profile update requests. Please wait ${rateCheck.retryAfterSec} seconds.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { name, email, phone, countryCode } = body as {
      name?: unknown;
      email?: unknown;
      phone?: unknown;
      countryCode?: unknown;
    };

    const updateData: { name?: string; email?: string | null; phone?: string | null } = {};

    if (name !== undefined) {
      const cleanName = sanitizeString(name, 70);
      if (!cleanName || cleanName.length < 2) {
        return NextResponse.json({ error: "Name must be at least 2 characters long." }, { status: 400 });
      }
      updateData.name = cleanName;
    }

    if (email !== undefined) {
      if (email === "" || email === null) {
        // Can only clear email if user has a phone
        const targetPhone = phone !== undefined ? phone : sessionUser.phone;
        if (!targetPhone) {
          return NextResponse.json({ error: "Cannot remove email because no phone number is linked." }, { status: 400 });
        }
        updateData.email = null;
      } else if (typeof email !== "string") {
        return NextResponse.json({ error: "Invalid email format." }, { status: 400 });
      } else {
          const cleanEmail = sanitizeString(email, 100).toLowerCase();
          if (!cleanEmail || !isEmail(cleanEmail)) {
            return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
          }

          // Check uniqueness
          const existing = await prisma.user.findFirst({
            where: {
              email: cleanEmail,
              NOT: { id: sessionUser.id },
            },
          });

          if (existing) {
            return NextResponse.json({ error: "This email address is already registered to another account." }, { status: 409 });
          }

          updateData.email = cleanEmail;
        }
      }

      if (phone !== undefined) {
        if (phone === "" || phone === null) {
          // Can only clear phone if user has an email
          const targetEmail = updateData.email !== undefined ? updateData.email : sessionUser.email;
          if (!targetEmail) {
            return NextResponse.json({ error: "Cannot remove phone number because no email address is linked." }, { status: 400 });
          }
          updateData.phone = null;
        } else if (typeof phone !== "string") {
          return NextResponse.json({ error: "Invalid phone number format." }, { status: 400 });
        } else {
          const cleanPhone = normalizePhone(phone);
          let targetCountry =
            typeof countryCode === "string" && countryCode.trim()
              ? findCountryByCode(countryCode)
              : null;
          if (!targetCountry) {
            const detected = detectCountryFromPhone(cleanPhone);
            targetCountry = detected.country;
          }

          const validation = validatePhoneForCountry(targetCountry, cleanPhone);
          if (!validation.isValid) {
            return NextResponse.json({ error: validation.error || "Please enter a valid mobile phone number." }, { status: 400 });
          }

          const finalPhone = validation.fullInternationalNumber;

          // Check uniqueness
          const existing = await prisma.user.findFirst({
            where: {
              phone: finalPhone,
              NOT: { id: sessionUser.id },
            },
          });

          if (existing) {
            return NextResponse.json({ error: "This phone number is already registered to another account." }, { status: 409 });
          }

          updateData.phone = finalPhone;
        }
      }

      if (Object.keys(updateData).length === 0) {
        return NextResponse.json({ error: "No profile changes provided." }, { status: 400 });
      }

      const updatedUser = await prisma.user.update({
        where: { id: sessionUser.id },
        data: updateData,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          avatar: true,
          authProvider: true,
          googleId: true,
          passwordHash: true,
          createdAt: true,
        },
      });

      // Security: Do NOT automatically claim unassigned guest orders (userId: null) when a user
      // updates their profile email or phone without cryptographic/OTP verification of the new contact,
      // preventing cross-account guest order and license key hijacking.

      return NextResponse.json({
        success: true,
        user: {
          id: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          phone: updatedUser.phone,
          avatar: updatedUser.avatar,
          authProvider: updatedUser.authProvider,
          googleId: updatedUser.googleId,
          hasGoogle: Boolean(updatedUser.googleId),
          hasPassword: Boolean(updatedUser.passwordHash),
          createdAt: updatedUser.createdAt,
        },
      });
    } catch (error: unknown) {
      if ((error as { code?: string })?.code === "P2002") {
        return NextResponse.json(
          { error: "This email or phone number is already registered to another account." },
          { status: 409 }
        );
      }
      console.error("Error updating user profile:", error);
      return NextResponse.json({ error: "Failed to update profile." }, { status: 500 });
    }
  }
