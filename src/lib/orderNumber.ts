import crypto from "crypto";
import prisma from "@/lib/prisma";

export async function generateUniqueOrderNumber(): Promise<string> {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // Remove ambiguous 0/O, 1/I

    for (let attempt = 0; attempt < 20; attempt++) {
      let randomPart = "";
      const bytes = crypto.randomBytes(7);
      for (let i = 0; i < 7; i++) {
        randomPart += chars[bytes[i] % chars.length];
      }
      const orderNumber = `#DN${randomPart}`;

      const existing = await prisma.order.findUnique({
        where: { orderNumber },
        select: { id: true },
      });
      if (!existing) {
        return orderNumber;
      }
    }

    throw new Error("Unable to allocate a unique order number after 20 attempts.");
  }

  export async function generateUniqueRefundNumber(): Promise<string> {
    const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

      for (let attempt = 0; attempt < 20; attempt++) {
        let randomPart = "";
        const bytes = crypto.randomBytes(7);
        for (let i = 0; i < 7; i++) {
          randomPart += chars[bytes[i] % chars.length];
        }
        const refundNumber = `#RF${randomPart}`;

        const existing = await prisma.refundRequest.findUnique({
          where: { refundNumber },
          select: { id: true },
        });
        if (!existing) {
          return refundNumber;
        }
      }

      throw new Error("Unable to allocate a unique refund number after 20 attempts.");
    }
