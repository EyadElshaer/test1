import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { sanitizeString, sanitizeText, sanitizeSafeUrl } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";

const ALLOWED_DEEP_LINK_SCHEMES = ["https:", "http:", "instapay:", "binance:", "tel:"];

export async function GET() {
  try {
    const auth = await requireAdmin("payment-methods");
    if (!auth.authorized) return auth.response;

    const paymentMethods = await prisma.paymentMethod.findMany({
      orderBy: { displayOrder: "asc" },
    });

    return NextResponse.json({ success: true, paymentMethods });
  } catch (error) {
    console.error("Failed to load payment methods:", error);
    return NextResponse.json({ error: "Failed to load payment methods." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin("payment-methods");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const {
      name,
      code,
      description,
      icon,
      instructions,
      recipientName,
      accountDetails,
      currency,
      transferReferenceHint,
      deepLink,
      publicPaymentUrl,
      minAmount,
      maxAmount,
      requireScreenshot,
      displayOrder,
      isActive,
    } = await req.json();

      if (!name || typeof name !== "string" || !name.trim() || !instructions || typeof instructions !== "string" || !instructions.trim()) {
        return NextResponse.json({ error: "Name and payment instructions are required." }, { status: 400 });
      }

        if (deepLink && !sanitizeSafeUrl(deepLink, { allowedProtocols: ALLOWED_DEEP_LINK_SCHEMES })) {
          return NextResponse.json({ error: "Invalid deepLink URL scheme." }, { status: 400 });
        }
        if (publicPaymentUrl && !sanitizeSafeUrl(publicPaymentUrl, { allowedProtocols: ["https:", "http:"] })) {
          return NextResponse.json({ error: "Invalid publicPaymentUrl scheme." }, { status: 400 });
        }

        const parsedMin = minAmount !== undefined && minAmount !== null && minAmount !== "" ? Number(minAmount) : null;
        const parsedMax = maxAmount !== undefined && maxAmount !== null && maxAmount !== "" ? Number(maxAmount) : null;
        if ((parsedMin !== null && (!Number.isFinite(parsedMin) || parsedMin < 0)) || (parsedMax !== null && (!Number.isFinite(parsedMax) || parsedMax < 0))) {
          return NextResponse.json({ error: "minAmount and maxAmount must be valid non-negative numbers." }, { status: 400 });
        }
        if (parsedMin !== null && parsedMax !== null && parsedMin > parsedMax) {
          return NextResponse.json({ error: "minAmount cannot exceed maxAmount." }, { status: 400 });
        }

        const cleanCode = code?.trim()
          ? code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "")
          : name.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
        if (!cleanCode) {
          return NextResponse.json({ error: "Payment method code cannot be empty." }, { status: 400 });
        }

        const method = await prisma.paymentMethod.create({
          data: {
            name: sanitizeString(name, 100),
            code: cleanCode,
            description: description ? sanitizeString(description, 500) : null,
            icon: icon ? sanitizeString(icon, 100) : null,
            instructions: sanitizeText(instructions, 3000),
            recipientName: recipientName ? sanitizeString(recipientName, 120) : null,
            accountDetails: accountDetails ? sanitizeString(accountDetails, 200) : null,
            currency: currency ? sanitizeString(currency, 10) : "EGP",
            transferReferenceHint: transferReferenceHint ? sanitizeString(transferReferenceHint, 200) : null,
            deepLink: deepLink ? sanitizeSafeUrl(deepLink, { allowedProtocols: ALLOWED_DEEP_LINK_SCHEMES }) : null,
            publicPaymentUrl: publicPaymentUrl ? sanitizeSafeUrl(publicPaymentUrl, { allowedProtocols: ["https:", "http:"] }) : null,
            minAmount: parsedMin,
            maxAmount: parsedMax,
            requireScreenshot: requireScreenshot !== undefined ? Boolean(requireScreenshot) : true,
            displayOrder: Number.isFinite(parseInt(String(displayOrder), 10)) ? parseInt(String(displayOrder), 10) : 0,
            isActive: isActive !== undefined ? Boolean(isActive) : true,
          },
        });

        await logAdminAudit(admin.id, "PAYMENT_METHOD_CREATED", `Payment method created: ${method.name}`, getClientIp(req));

        return NextResponse.json({ success: true, paymentMethod: method });
      } catch (error: any) {
        if (error?.code === "P2002") {
          return NextResponse.json({ error: "A payment method with this code already exists." }, { status: 409 });
        }
        console.error("Failed to create payment method:", error);
        return NextResponse.json({ error: "Failed to create payment method." }, { status: 500 });
      }
    }
