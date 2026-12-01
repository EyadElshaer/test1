import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { isValidId, sanitizeString } from "@/lib/sanitizer";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("promo-codes");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid promo code ID." }, { status: 400 });
    }
    const body = await req.json();

    const cleanCode = String(body.code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const numVal = Number(body.discountValue);
      if (!cleanCode || cleanCode.length < 2 || isNaN(numVal) || numVal <= 0) {
        return NextResponse.json({ error: "Valid code and positive discountValue required." }, { status: 400 });
      }
      if (body.discountType !== "FIXED" && numVal > 100) {
        return NextResponse.json({ error: "Percentage discount cannot exceed 100%." }, { status: 400 });
      }

      const parsedStart = body.startDate ? new Date(body.startDate) : null;
      const parsedEnd = body.endDate ? new Date(body.endDate) : null;
      if ((parsedStart && Number.isNaN(parsedStart.getTime())) || (parsedEnd && Number.isNaN(parsedEnd.getTime()))) {
        return NextResponse.json({ error: "Invalid startDate or endDate." }, { status: 400 });
      }
      if (parsedStart && parsedEnd && parsedStart > parsedEnd) {
        return NextResponse.json({ error: "startDate cannot be after endDate." }, { status: 400 });
      }

      const parsedMaxUses = body.maxUses !== undefined && body.maxUses !== null && body.maxUses !== "" ? parseInt(String(body.maxUses), 10) : null;
      const parsedMaxPerCust =
        body.maxUsesPerCustomer !== undefined && body.maxUsesPerCustomer !== null && body.maxUsesPerCustomer !== ""
          ? parseInt(String(body.maxUsesPerCustomer), 10)
          : 1;
      const parsedMinSubtotal = body.minSubtotal !== undefined && body.minSubtotal !== null && body.minSubtotal !== "" ? Number(body.minSubtotal) : null;
      const parsedMaxDiscount = body.maxDiscountAmount !== undefined && body.maxDiscountAmount !== null && body.maxDiscountAmount !== "" ? Number(body.maxDiscountAmount) : null;
      const parsedMinProdPrice = body.minProductPrice !== undefined && body.minProductPrice !== null && body.minProductPrice !== "" ? Number(body.minProductPrice) : null;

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

      const updated = await prisma.promoCode.update({
        where: { id },
        data: {
          code: cleanCode,
          description: body.description ? sanitizeString(body.description, 300) : null,
          discountType: body.discountType === "FIXED" ? "FIXED" : "PERCENTAGE",
          discountValue: numVal,
          startDate: parsedStart,
          endDate: parsedEnd,
          isActive: Boolean(body.isActive),
          maxUses: parsedMaxUses,
          maxUsesPerCustomer: parsedMaxPerCust,
          minSubtotal: parsedMinSubtotal,
          maxDiscountAmount: parsedMaxDiscount,
          eligibleCategoryIds: body.eligibleCategoryIds ? JSON.stringify(body.eligibleCategoryIds) : null,
          eligibleProductIds: body.eligibleProductIds ? JSON.stringify(body.eligibleProductIds) : null,
          minProductPrice: parsedMinProdPrice,
        },
      });

      await logAdminAudit(admin.id, "PROMO_UPDATED", `Promo code updated: ${updated.code}`);

      return NextResponse.json({ success: true, promoCode: updated });
    } catch (error: any) {
      if (error?.code === "P2002") {
        return NextResponse.json({ error: "Promo code already exists." }, { status: 409 });
      }
      if (error?.code === "P2025") {
        return NextResponse.json({ error: "Promo code not found." }, { status: 404 });
      }
      console.error("Failed to update promo code:", error);
      return NextResponse.json({ error: "Failed to update promo code." }, { status: 500 });
    }
  }

export async function DELETE(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
  ) {
    try {
      const auth = await requireAdmin("promo-codes");
      if (!auth.authorized) return auth.response;
      const admin = auth.admin;

      const { id } = await params;
      if (!isValidId(id)) {
        return NextResponse.json({ error: "Invalid promo code ID." }, { status: 400 });
      }
      const deleted = await prisma.promoCode.delete({ where: { id } });
      await logAdminAudit(admin.id, "PROMO_DELETED", `Promo code deleted: ${deleted.code}`);

      return NextResponse.json({ success: true, message: "Promo code deleted successfully." });
    } catch (error) {
      console.error("Failed to delete promo code:", error);
      return NextResponse.json({ error: "Failed to delete promo code." }, { status: 500 });
    }
  }
