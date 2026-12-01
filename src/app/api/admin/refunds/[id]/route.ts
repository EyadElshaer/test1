import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { isValidId, sanitizeText } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";
import { syncOrderToGoogleSheets } from "@/lib/googleSheets";

const VALID_REFUND_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED", "DONE"]);
const NON_REFUND_ORDER_STATUSES = new Set(["PENDING", "APPROVED", "DONE", "REJECTED"]);

async function resolvePriorOrderStatus(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  orderId: string,
  paymentStatus: string
): Promise<string> {
  const history = await tx.orderStatusHistory.findMany({
    where: { orderId },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  for (const h of history) {
    if (NON_REFUND_ORDER_STATUSES.has(h.toStatus)) {
      return h.toStatus;
    }
  }
  return paymentStatus === "VERIFIED" ? "APPROVED" : "PENDING";
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("refunds");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid refund ID." }, { status: 400 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { status, adminCustomerNote, adminInternalNote } = body as {
      status?: unknown;
      adminCustomerNote?: unknown;
      adminInternalNote?: unknown;
    };

      if (status !== undefined && (typeof status !== "string" || !VALID_REFUND_STATUSES.has(status))) {
        return NextResponse.json({ error: "Invalid refund status value." }, { status: 400 });
      }

      const existing = await prisma.refundRequest.findUnique({
        where: { id },
        include: { order: true },
      });

      if (!existing) {
        return NextResponse.json({ error: "Refund request not found." }, { status: 404 });
      }

      const fromStatus = existing.status;
      const newStatus = typeof status === "string" ? status : fromStatus;
      const isStatusChanged = newStatus !== fromStatus;

        const sanitizedCustomerNote =
          adminCustomerNote !== undefined
            ? adminCustomerNote === null
              ? null
              : sanitizeText(adminCustomerNote, 2000)
            : existing.adminCustomerNote;

        const sanitizedInternalNote =
          adminInternalNote !== undefined
            ? adminInternalNote === null
              ? null
              : sanitizeText(adminInternalNote, 2000)
            : existing.adminInternalNote;

        const updated = await prisma.$transaction(async (tx) => {
          const refund = await tx.refundRequest.update({
            where: { id },
            data: {
              status: newStatus,
              adminCustomerNote: sanitizedCustomerNote,
              adminInternalNote: sanitizedInternalNote,
            },
            include: {
              order: true,
              statusHistory: { orderBy: { createdAt: "asc" } },
            },
          });

          if (isStatusChanged) {
            await tx.refundStatusHistory.create({
              data: {
                refundRequestId: id,
                fromStatus,
                toStatus: newStatus,
                changedBy: admin.username,
                notes: sanitizedCustomerNote || `Status changed from ${fromStatus} to ${newStatus}`,
              },
            });

            if (existing.order) {
              let targetOrderStatus: string | null = null;
              let targetPaymentStatus: string | undefined = undefined;

                        if(newStatus === "DONE") {
                  targetOrderStatus = "REFUNDED";
                  targetPaymentStatus = "REFUNDED";
                } else if (newStatus === "APPROVED") {
                  targetOrderStatus = "REFUND_APPROVED";
                  targetPaymentStatus = "REFUNDED";
                } else if (newStatus === "REJECTED") {
                  targetOrderStatus = await resolvePriorOrderStatus(
                    tx,
                    existing.order.id,
                    existing.order.paymentStatus
                  );
                }

                if (targetOrderStatus) {
                  await tx.order.update({
                    where: { id: existing.order.id },
                    data: {
                      status: targetOrderStatus,
                      ...(targetPaymentStatus ? { paymentStatus: targetPaymentStatus } : {}),
                      statusHistory: {
                        create: {
                          fromStatus: existing.order.status,
                          toStatus: targetOrderStatus,
                          changedBy: admin.username,
                          notes: `Refund ${existing.refundNumber} updated to ${newStatus}: ${sanitizedCustomerNote || "Admin processed refund request."}`,
                        },
                      },
                    },
      });
    }
  }
      }

return refund;
    });

await logAdminAudit(
  admin.id,
  "REFUND_UPDATED",
    `Refund ${existing.refundNumber} for order ${existing.order.orderNumber} updated: ${fromStatus} -> ${newStatus}`,
  getClientIp(req)
);

if (existing.order) {
  syncOrderToGoogleSheets(existing.order.id).catch((e) =>
    console.warn("Google Sheets refund sync note:", e)
  );
}

return NextResponse.json({ success: true, refund: updated });
  } catch (error) {
  console.error("Failed to update refund:", error);
  return NextResponse.json({ error: "Failed to update refund." }, { status: 500 });
}
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("refunds");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid refund ID." }, { status: 400 });
    }
    const existing = await prisma.refundRequest.findUnique({
      where: { id },
      include: { order: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Refund request not found." }, { status: 404 });
    }

      await prisma.$transaction(async (tx) => {
        await tx.refundRequest.delete({
          where: { id },
        });

        if (existing.order && existing.order.status === "REFUND_REQUESTED") {
          const priorStatus = await resolvePriorOrderStatus(
            tx,
            existing.order.id,
            existing.order.paymentStatus
          );
          await tx.order.update({
            where: { id: existing.order.id },
            data: {
              status: priorStatus,
              statusHistory: {
                create: {
                  fromStatus: existing.order.status,
                  toStatus: priorStatus,
                  changedBy: admin.username,
                  notes: `Refund request ${existing.refundNumber} deleted; order status restored to ${priorStatus}.`,
                },
              },
            },
          });
        }
      });

      await logAdminAudit(
        admin.id,
        "REFUND_DELETED",
          `Refund request ${existing.refundNumber} for order ${existing.order?.orderNumber || "unknown"} deleted permanently by ${admin.username}.`,
        getClientIp(req)
      );

      return NextResponse.json({
        success: true,
        message: `Refund request ${existing.refundNumber} deleted successfully.`,
      });
    } catch (error) {
      console.error("Failed to delete refund request:", error);
      return NextResponse.json({ error: "Failed to delete refund request." }, { status: 500 });
    }
  }
