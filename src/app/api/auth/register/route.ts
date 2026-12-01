import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { createUserSession, normalizePhone, isEmail } from "@/lib/userAuth";
import { sanitizeString } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  findCountryByCode,
  detectCountryFromPhone,
  validatePhoneForCountry,
} from "@/lib/countryCodes";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);

    // Rate limit: max 5 account registrations per 15 minutes per IP
    const rateCheck = checkRateLimit(`register_${ip}`, 5, 15 * 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many registration attempts. Please wait ${Math.ceil(
            (rateCheck.retryAfterSec || 60) / 60
          )} minutes before trying again.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { name, identifier, email, phone, countryCode, password } = body as {
      name?: unknown;
      identifier?: unknown;
      email?: unknown;
      phone?: unknown;
      countryCode?: unknown;
      password?: unknown;
    };

    const cleanName = sanitizeString(name, 70);
    if (!cleanName || cleanName.length < 2) {
      return NextResponse.json({ error: "Please enter your full name (minimum 2 characters)." }, { status: 400 });
    }

    if (!password || typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    if (password.length > 128) {
      return NextResponse.json(
        { error: "Password exceeds maximum allowable length." },
        { status: 400 }
      );
    }

    // Determine email and phone from fields or generic identifier
    let parsedEmail =
      typeof email === "string" && email.trim() ? sanitizeString(email, 100).toLowerCase() : null;
    let parsedPhone =
      typeof phone === "string" && phone.trim() ? normalizePhone(sanitizeString(phone, 30)) : null;

    if (identifier && typeof identifier === "string" && identifier.trim()) {
      const trimmed = sanitizeString(identifier, 100);
      if (isEmail(trimmed)) {
        parsedEmail = trimmed.toLowerCase();
      } else {
        parsedPhone = normalizePhone(trimmed);
      }
    }

    if (parsedEmail && !isEmail(parsedEmail)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    if (!parsedEmail && !parsedPhone) {
      return NextResponse.json(
        { error: "Please provide either a valid email address or phone number." },
        { status: 400 }
      );
    }

    // Validate phone number format and exact digit length for the specified country
    if (parsedPhone) {
      let targetCountry =
        typeof countryCode === "string" && countryCode.trim()
          ? findCountryByCode(countryCode)
          : null;
      if (!targetCountry) {
        const detected = detectCountryFromPhone(parsedPhone);
        targetCountry = detected.country;
      }
      const phoneVal = validatePhoneForCountry(targetCountry, parsedPhone);
      if (!phoneVal.isValid) {
        return NextResponse.json(
          { error: phoneVal.error || `Please enter a valid mobile phone number for ${targetCountry.name}.` },
          { status: 400 }
        );
      }
      parsedPhone = phoneVal.fullInternationalNumber;
    }

    // Check if user already exists
    if (parsedEmail) {
      const existingByEmail = await prisma.user.findUnique({
        where: { email: parsedEmail },
      });
      if (existingByEmail) {
        return NextResponse.json(
          { error: "An account with this email address already exists. Please log in." },
          { status: 400 }
        );
      }
    }

    if (parsedPhone) {
      const existingByPhone = await prisma.user.findUnique({
        where: { phone: parsedPhone },
      });
      if (existingByPhone) {
        return NextResponse.json(
          { error: "An account with this phone number already exists. Please log in." },
          { status: 400 }
        );
      }
    }

    // Hash password securely with bcrypt (work factor 12)
    const passwordHash = await bcrypt.hash(password, 12);

    // Create the user
    const newUser = await prisma.user.create({
      data: {
        name: cleanName,
        email: parsedEmail,
        phone: parsedPhone,
        passwordHash,
        authProvider: "local",
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        avatar: true,
        authProvider: true,
        createdAt: true,
      },
    });

    // Security: Do NOT automatically claim unassigned guest orders on unverified local registration,
    // as email/phone ownership has not been cryptographically verified via OTP or OAuth.

    // Create persistent session cookie (stays logged in) with device/location meta
    await createUserSession(newUser.id, req.headers);

    return NextResponse.json({
      success: true,
      user: newUser,
      message: "Account created successfully!",
    });
  } catch (error: unknown) {
    if ((error as { code?: string })?.code === "P2002") {
      return NextResponse.json(
        { error: "An account with this email or phone number already exists. Please log in." },
        { status: 409 }
      );
    }
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Failed to create account. Please try again." },
      { status: 500 }
    );
  }
}
