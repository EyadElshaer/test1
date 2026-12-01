import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/security";
import { sanitizeString } from "@/lib/sanitizer";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rateCheck = checkRateLimit(`lookup_${ip}`, 15, 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many lookup attempts. Please try again in ${rateCheck.retryAfterSec} seconds.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { orderNumber, phone } = body as { orderNumber?: unknown; phone?: unknown };

    if (!orderNumber && !phone) {
      return NextResponse.json({ error: "Please provide an order number or phone number." }, { status: 400 });
    }

    const maskPhone = (raw: string): string => {
      const regexMasked = raw.replace(/(\+\d{2,3})(\d{2,4})(\d+)(\d{2})/, "$1 $2 *** $4");
      if (regexMasked !== raw) return regexMasked;
      if (raw.length <= 4) return "***";
      return `${raw.slice(0, 3)}***${raw.slice(-2)}`;
    };

    const maskEmail = (raw: string): string => {
      const atIdx = raw.indexOf("@");
      if (atIdx <= 0) return "***";
      const local = raw.slice(0, atIdx);
      const domain = raw.slice(atIdx);
      return `${local.slice(0, Math.min(2, local.length))}***${domain}`;
    };

    // 1. Order Number Lookup
    if (orderNumber && typeof orderNumber === "string") {
      const cleanOrderNumber = sanitizeString(orderNumber, 30).toUpperCase();
      const order = await prisma.order.findUnique({
        where: { orderNumber: cleanOrderNumber },
        include: {
          items: true,
          statusHistory: {
            orderBy: { createdAt: "asc" },
          },
          refundRequests: {
            orderBy: { createdAt: "desc" },
            include: {
              statusHistory: { orderBy: { createdAt: "asc" } },
            },
          },
        },
      });

      if (!order) {
        return NextResponse.json({ error: `Order ${cleanOrderNumber} was not found. Please double-check the order number.` }, { status: 404 });
      }

      // Sanitize sensitive admin notes for public customer view
      const customerSafeOrder = {
        id: order.id,
        orderNumber: order.orderNumber,
        createdAt: order.createdAt,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethodName: order.paymentMethodName,
        paymentReference: order.paymentReference,
        hasScreenshot: !!order.paymentScreenshotUrl,
        customerName: order.customerName,
        // Mask customer phone & email for privacy
        customerPhoneMasked: maskPhone(order.customerPhone),
        customerEmailMasked: maskEmail(order.customerEmail),
        subtotal: order.subtotal,
        discountAmount: order.discountAmount,
        promoCodeCode: order.promoCodeCode,
        totalAmount: order.totalAmount,
        currency: order.currency,
        adminCustomerNote: order.status !== "PENDING" ? order.adminCustomerNote : null,
        items: order.items.map((i: any) => ({
          id: i.id,
          productTitle: i.productTitle,
          productSlug: i.productSlug,
          productImage: i.productImage,
          quantity: i.quantity,
          salePrice: i.salePrice,
          originalPrice: i.originalPrice,
          discountPercent: i.discountPercent,
          lineTotal: i.lineTotal,
        })),
        statusTimeline: order.statusHistory.map((h: any) => ({
          toStatus: h.toStatus,
          notes: h.notes,
          createdAt: h.createdAt,
        })),
        refundRequests: order.refundRequests.map((r: any) => ({
          id: r.id,
          refundNumber: r.refundNumber,
          reason: r.reason,
          explanation: r.explanation,
          requestedAmount: r.requestedAmount,
          status: r.status,
          adminCustomerNote: r.adminCustomerNote,
          createdAt: r.createdAt,
          statusTimeline: r.statusHistory.map((sh: any) => ({
            toStatus: sh.toStatus,
            notes: sh.notes,
            createdAt: sh.createdAt,
          })),
        })),
      };

      return NextResponse.json({ success: true, order: customerSafeOrder });
    }

    // 2. Phone Lookup with Secure Verification
    // (Handled via phone-verify endpoints)
    return NextResponse.json({ error: "Invalid lookup request." }, { status: 400 });
  } catch (error) {
    console.error("Order lookup error:", error);
    return NextResponse.json({ error: "An error occurred during order lookup." }, { status: 500 });
  }
}
