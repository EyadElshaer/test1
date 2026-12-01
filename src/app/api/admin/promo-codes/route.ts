import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { sanitizeString } from "@/lib/sanitizer";

export async function GET() {
  try {
    const auth = await requireAdmin("promo-codes");
    if (!auth.authorized) return auth.response;

    const promoCodes = await prisma.promoCode.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { usages: true, orders: true } },
      },
    });

    return NextResponse.json({ success: true, promoCodes });
  } catch (error) {
    console.error("Failed to load promo codes:", error);
    return NextResponse.json({ error: "Failed to load promo codes." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin("promo-codes");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const {
      code,
      description,
      discountType,
      discountValue,
      startDate,
      endDate,
      isActive,
      maxUses,
      maxUsesPerCustomer,
      minSubtotal,
      maxDiscountAmount,
      eligibleCategoryIds,
      eligibleProductIds,
      minProductPrice,
    } = await req.json();

    if (!code || isNaN(Number(discountValue)) || Number(discountValue) <= 0) {
      return NextResponse.json({ error: "Code and a positive discount value are required." }, { status: 400 });
    }

    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (!cleanCode || cleanCode.length < 2) {
      return NextResponse.json({ error: "Promo code must contain at least 2 alphanumeric characters." }, { status: 400 });
    }

    const parsedStart = startDate ? new Date(startDate) : null;
    const parsedEnd = endDate ? new Date(endDate) : null;
    if ((parsedStart && Number.isNaN(parsedStart.getTime())) || (parsedEnd && Number.isNaN(parsedEnd.getTime()))) {
      return NextResponse.json({ error: "Invalid startDate or endDate." }, { status: 400 });
    }
    if (parsedStart && parsedEnd && parsedStart > parsedEnd) {
      return NextResponse.json({ error: "startDate cannot be after endDate." }, { status: 400 });
    }

    const parsedMaxUses = maxUses !== undefined && maxUses !== null && maxUses !== "" ? parseInt(String(maxUses), 10) : null;
    const parsedMaxPerCust =
      maxUsesPerCustomer !== undefined && maxUsesPerCustomer !== null && maxUsesPerCustomer !== ""
        ? parseInt(String(maxUsesPerCustomer), 10)
        : 1;
    const parsedMinSubtotal = minSubtotal !== undefined && minSubtotal !== null && minSubtotal !== "" ? Number(minSubtotal) : null;
    const parsedMaxDiscount = maxDiscountAmount !== undefined && maxDiscountAmount !== null && maxDiscountAmount !== "" ? Number(maxDiscountAmount) : null;
    const parsedMinProdPrice = minProductPrice !== undefined && minProductPrice !== null && minProductPrice !== "" ? Number(minProductPrice) : null;

    if (
      (parsedMaxUses !== null && (!Number.isFinite(parsedMaxUses) || parsedMaxUses < 1)) ||
      !Number.isFinite(parsedMaxPerCust) ||
      parsedMaxPerCust < 0 ||
      (parsedMinSubtotal !== null && (!Number.isFinite(parsedMinSubtotal) || parsedMinSubtotal < 0)) ||
      (parsedMaxDiscount !== null && (!Number.isFinite(parsedMaxDiscount) || parsedMaxDiscount < 0)) ||
      (parsedMinProdPrice !== null && (!Number.isFinite(parsedMinProdPrice) || parsedMinProdPrice < 0))
    ) {
      return NextResponse.json({ error: "Numeric promo limits must be valid non-negative values." }, { status: 400 });
    }

    const existing = await prisma.promoCode.findUnique({
      where: { code: cleanCode },
    });

    if (existing) {
      return NextResponse.json({ error: `Promo code '${cleanCode}' already exists.` }, { status: 409 });
    }

    const numVal = Number(discountValue);
    if (discountType !== "FIXED" && numVal > 100) {
      return NextResponse.json({ error: "Percentage discount cannot exceed 100%." }, { status: 400 });
    }

    const promo = await prisma.promoCode.create({
      data: {
        code: cleanCode,
        description: description ? sanitizeString(description, 300) : null,
        discountType: discountType === "FIXED" ? "FIXED" : "PERCENTAGE",
        discountValue: numVal,
        startDate: parsedStart,
        endDate: parsedEnd,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
        maxUses: parsedMaxUses,
        maxUsesPerCustomer: parsedMaxPerCust,
        minSubtotal: parsedMinSubtotal,
        maxDiscountAmount: parsedMaxDiscount,
        eligibleCategoryIds: eligibleCategoryIds ? JSON.stringify(eligibleCategoryIds) : null,
        eligibleProductIds: eligibleProductIds ? JSON.stringify(eligibleProductIds) : null,
        minProductPrice: parsedMinProdPrice,
      },
    });

    await logAdminAudit(admin.id, "PROMO_CREATED", `Promo code created: ${promo.code}`);

    return NextResponse.json({ success: true, promoCode: promo });
  } catch (error) {
    console.error("Failed to create promo code:", error);
    return NextResponse.json({ error: "Failed to create promo code." }, { status: 500 });
  }
}
