import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { syncOrderToGoogleSheets } from "@/lib/googleSheets";
import { isValidId, sanitizeText } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";

const VALID_ORDER_STATUSES = new Set([
  "PENDING",
  "APPROVED",
  "REJECTED",
  "DONE",
  "REFUND_REQUESTED",
  "REFUND_APPROVED",
  "REFUNDED",
]);

const VALID_PAYMENT_STATUSES = new Set([
  "AWAITING_VERIFICATION",
  "VERIFIED",
  "REJECTED",
  "REFUNDED",
]);

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("orders");
    if (!auth.authorized) return auth.response;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
    }
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
        refundRequests: {
          include: { statusHistory: { orderBy: { createdAt: "asc" } } },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true, order });
  } catch (error) {
    console.error("Failed to fetch order details:", error);
    return NextResponse.json({ error: "Failed to load order." }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("orders");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const {
      status,
      paymentStatus,
      adminCustomerNote,
      adminInternalNote,
      rejectionReason,
      purgeScreenshot,
  } = body as {
    status?: unknown;
    paymentStatus?: unknown;
    adminCustomerNote?: unknown;
    adminInternalNote?: unknown;
    rejectionReason?: unknown;
    purgeScreenshot?: unknown;
  };

    if (status !== undefined && (typeof status !== "string" || !VALID_ORDER_STATUSES.has(status))) {
      return NextResponse.json({ error: "Invalid order status value." }, { status: 400 });
    }

    if (paymentStatus !== undefined && (typeof paymentStatus !== "string" || !VALID_PAYMENT_STATUSES.has(paymentStatus))) {
      return NextResponse.json({ error: "Invalid payment status value." }, { status: 400 });
    }

    const existingOrder = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!existingOrder) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const fromStatus = existingOrder.status;
    const newStatus = typeof status === "string" ? status : fromStatus;
    const isStatusChanged = newStatus !== fromStatus;

    const sanitizedCustomerNote =
      adminCustomerNote !== undefined
        ? adminCustomerNote === null
          ? null
          : sanitizeText(adminCustomerNote, 4000)
        : existingOrder.adminCustomerNote;

    const sanitizedInternalNote =
      adminInternalNote !== undefined
        ? adminInternalNote === null
          ? null
          : sanitizeText(adminInternalNote, 4000)
        : existingOrder.adminInternalNote;

    const sanitizedRejectionReason =
      rejectionReason !== undefined
        ? rejectionReason === null
          ? null
          : sanitizeText(rejectionReason, 1000)
        : existingOrder.rejectionReason;

    // Auto-delete payment screenshot if order moves away from PENDING, or if explicitly requested
    const shouldDeleteScreenshot =
      Boolean(existingOrder.paymentScreenshotUrl) &&
      ((fromStatus === "PENDING" && newStatus !== "PENDING") || purgeScreenshot === true);

        const updatedOrder = await prisma.$transaction(async (tx) => {
          const updateData: {
            status: string;
            paymentStatus: string;
            adminCustomerNote: string | null;
            adminInternalNote: string | null;
            rejectionReason: string | null;
            paymentScreenshotUrl?: null;
          } = {
            status: newStatus,
            paymentStatus:
          typeof paymentStatus === "string"
              ? paymentStatus
              : newStatus === "APPROVED" || newStatus === "DONE"
                ? "VERIFIED"
                : newStatus === "REJECTED"
                  ? "REJECTED"
            : existingOrder.paymentStatus,
      adminCustomerNote: sanitizedCustomerNote,
        adminInternalNote: sanitizedInternalNote,
          rejectionReason: sanitizedRejectionReason,
      };

  if (shouldDeleteScreenshot) {
    updateData.paymentScreenshotUrl = null;
  }

  // Restore product stock if transitioning from active (PENDING / APPROVED) -> REJECTED
  if ((fromStatus === "PENDING" || fromStatus === "APPROVED") && newStatus === "REJECTED") {
    for (const item of existingOrder.items) {
      if (item.productId && item.quantity > 0) {
        await tx.product.updateMany({
          where: { id: item.productId },
          data: { stockQuantity: { increment: item.quantity } },
        });
      }
    }
  }

  const order = await tx.order.update({
    where: { id },
    data: updateData,
    include: {
      items: true,
      statusHistory: { orderBy: { createdAt: "asc" } },
      refundRequests: true,
    },
  });

  if (isStatusChanged) {
    await tx.orderStatusHistory.create({
      data: {
        orderId: id,
        fromStatus,
        toStatus: newStatus,
        changedBy: admin.username,
        notes:
          sanitizedCustomerNote ||
          `Status updated from ${fromStatus} to ${newStatus}${shouldDeleteScreenshot
            ? " (Payment receipt proof purged from DB storage to free space)"
            : ""
          }`,
      },
    });
  }

  return order;
});

// Delete screenshot file ONLY AFTER database transaction commits successfully
if (shouldDeleteScreenshot && existingOrder.paymentScreenshotUrl) {
  const filename = path.basename(existingOrder.paymentScreenshotUrl.split("?")[0]);
  await prisma.uploadedFile.deleteMany({ where: { filename } }).catch((fileErr) => {
    console.warn("Failed to delete screenshot from database storage:", fileErr);
  });
  try {
    const diskPath = path.join(process.cwd(), "storage", "screenshots", filename);
    if (fs.existsSync(diskPath)) {
      fs.unlinkSync(diskPath);
    }
  } catch (diskErr) {
    console.warn("Failed to delete screenshot from disk storage:", diskErr);
  }
}

await logAdminAudit(
  admin.id,
  "ORDER_UPDATED",
  `Order ${existingOrder.orderNumber} updated. Status: ${fromStatus} -> ${newStatus}${shouldDeleteScreenshot ? " (Receipt screenshot purged to free database storage)" : ""
      }`,
      getClientIp(req)
    );

    // Sync updated order state to Google Sheets
    try {
      await syncOrderToGoogleSheets(updatedOrder);
    } catch (sheetErr) {
      console.warn("Google Sheets update sync note:", sheetErr);
    }

    return NextResponse.json({ success: true, order: updatedOrder });
  } catch (error) {
    console.error("Failed to update order:", error);
    return NextResponse.json({ error: "Failed to update order." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("orders");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
    }
    const existingOrder = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!existingOrder) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      if (existingOrder.status === "PENDING") {
        for (const item of existingOrder.items) {
          if (item.productId && item.quantity > 0) {
            await tx.product.updateMany({
              where: { id: item.productId },
              data: { stockQuantity: { increment: item.quantity } },
            });
          }
        }
      }
      await tx.order.delete({
        where: { id },
      });
    });

    // Delete associated screenshot if exists (after DB delete commits)
    if (existingOrder.paymentScreenshotUrl) {
      const filename = path.basename(existingOrder.paymentScreenshotUrl.split("?")[0]);
      await prisma.uploadedFile.deleteMany({ where: { filename } }).catch(() => {});
      try {
        const diskPath = path.join(process.cwd(), "storage", "screenshots", filename);
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      } catch {}
    }

    await logAdminAudit(
      admin.id,
      "ORDER_DELETED",
      `Order ${ existingOrder.orderNumber } deleted permanently by ${ admin.username }.`,
      getClientIp(req)
    );

    return NextResponse.json({
      success: true,
      message: `Order ${ existingOrder.orderNumber } deleted successfully.`,
    });
  } catch (error) {
    console.error("Failed to delete order:", error);
    return NextResponse.json({ error: "Failed to delete order." }, { status: 500 });
  }
}
