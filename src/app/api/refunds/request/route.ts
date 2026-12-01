import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { generateUniqueRefundNumber } from "@/lib/orderNumber";
import { sendTelegramRefundAlert } from "@/lib/telegram";
import { sanitizeString } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";
import { getUserSession } from "@/lib/userAuth";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rateCheck = checkRateLimit(`refund_req_${ip}`, 5, 15 * 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many refund requests. Please try again in ${rateCheck.retryAfterSec} seconds.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { orderNumber, reason, explanation, requestedAmount, verificationContact } = body as {
      orderNumber?: unknown;
      reason?: unknown;
      explanation?: unknown;
      requestedAmount?: unknown;
      verificationContact?: unknown;
    };

    const cleanOrderNumber = sanitizeString(orderNumber, 30).toUpperCase();
    const cleanReason = sanitizeString(reason, 100);
    const cleanExplanation = sanitizeString(explanation, 1000);

    if (!cleanOrderNumber || !cleanReason || !cleanExplanation) {
      return NextResponse.json({ error: "Please provide order number, reason, and an explanation." }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { orderNumber: cleanOrderNumber },
      include: { refundRequests: true },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    // Disallow refund requests on already rejected or refunded orders
    if (["REJECTED", "REFUND_REQUESTED", "REFUND_APPROVED", "REFUNDED"].includes(order.status)) {
      return NextResponse.json(
        { error: `Refund requests cannot be submitted for orders in status ${order.status}.` },
        { status: 400 }
      );
    }

    // Ownership Verification: Active account session owning the order, or matching phone/email contact
    const sessionUser = await getUserSession();
    const isOwnerSession = Boolean(sessionUser && order.userId && order.userId === sessionUser.id);

    const contactStr = (verificationContact || "").toString().trim().toLowerCase();
    const cleanPhoneDigits = contactStr.replace(/\D/g, "");
    const orderPhoneDigits = order.customerPhone.replace(/\D/g, "");

    const isContactMatched = Boolean(
      contactStr &&
      (contactStr === order.customerEmail.toLowerCase() ||
        (cleanPhoneDigits.length >= 8 && orderPhoneDigits.endsWith(cleanPhoneDigits)))
    );

    if (!isOwnerSession && !isContactMatched) {
      return NextResponse.json(
        { error: "Verification required: Please sign in or provide the email or phone number used when placing this order." },
        { status: 403 }
      );
    }

      let refundAmount = order.totalAmount;
      if (requestedAmount !== undefined && requestedAmount !== null && requestedAmount !== "") {
        const parsedAmount = Number(requestedAmount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
          return NextResponse.json({ error: "Requested refund amount must be a positive number." }, { status: 400 });
        }
        refundAmount = parsedAmount;
      }

      if (refundAmount > order.totalAmount) {
        return NextResponse.json(
          { error: "Requested refund amount cannot exceed the total order amount." },
          { status: 400 }
        );
      }

      const refundNumber = await generateUniqueRefundNumber();

        const newRefund = await prisma.$transaction(async (tx) => {
          // Atomic inside-tx duplicate active refund check
          const existingActive = await tx.refundRequest.findFirst({
            where: {
              orderId: order.id,
              status: { in: ["PENDING", "APPROVED", "DONE"] },
            },
            select: { refundNumber: true, status: true },
          });

          if (existingActive) {
            throw new Error(
              `BUSINESS_ERROR:This order already has a refund request (${existingActive.refundNumber}) in status: ${existingActive.status}.`
            );
          }

          const refund = await tx.refundRequest.create({
            data: {
              refundNumber,
              orderId: order.id,
              customerName: order.customerName,
              customerPhone: order.customerPhone,
              customerEmail: order.customerEmail,
              reason: cleanReason,
              explanation: cleanExplanation,
              requestedAmount: refundAmount,
              status: "PENDING",
              statusHistory: {
                create: {
                  fromStatus: "NONE",
                  toStatus: "PENDING",
                  changedBy: "CUSTOMER",
                  notes: `Refund requested by customer: ${cleanReason}`,
                },
              },
            },
          });

          // Update Order status to REFUND_REQUESTED and record audit history
          await tx.order.update({
            where: { id: order.id },
            data: {
              status: "REFUND_REQUESTED",
              statusHistory: {
                create: {
                  fromStatus: order.status,
                  toStatus: "REFUND_REQUESTED",
                  changedBy: "CUSTOMER",
                  notes: `Refund requested (${refundNumber}): ${cleanReason} - ${cleanExplanation}`,
                },
              },
            },
          });

          return refund;
        });

        // Dispatch Telegram alert to store admin
        try {
          await sendTelegramRefundAlert({
            id: newRefund.id,
            refundNumber: newRefund.refundNumber,
            orderNumber: order.orderNumber,
            customerName: newRefund.customerName,
            customerPhone: newRefund.customerPhone,
            customerEmail: newRefund.customerEmail,
            requestedAmount: newRefund.requestedAmount,
            currency: order.currency,
            reason: newRefund.reason,
            explanation: newRefund.explanation,
          });
        } catch (telegramErr) {
          console.error("Telegram refund alert error:", telegramErr);
        }

        return NextResponse.json({
          success: true,
          refundNumber: newRefund.refundNumber,
          message: "Refund request submitted successfully! Our support team will review your request.",
        });
      } catch (error: unknown) {
        const errMsg = (error as { message?: string })?.message || "";
        if (errMsg.startsWith("BUSINESS_ERROR:")) {
          return NextResponse.json({ error: errMsg.replace("BUSINESS_ERROR:", "") }, { status: 400 });
        }
        console.error("Refund submission error:", error);
        return NextResponse.json({ error: "Failed to submit refund request." }, { status: 500 });
      }
    }
