import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: Request) {
  try {
    const auth = await requireAdmin("refunds");
    if (!auth.authorized) return auth.response;

    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search")?.trim() || "").slice(0, 100);
    const status = searchParams.get("status") || "ALL";
    const page = Math.min(1000, Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (status !== "ALL") {
      where.status = status;
    }

    if (search) {
      where.OR = [
        { refundNumber: { contains: search, mode: "insensitive" } },
        { customerName: { contains: search, mode: "insensitive" } },
        { customerPhone: { contains: search, mode: "insensitive" } },
        { customerEmail: { contains: search, mode: "insensitive" } },
        { order: { orderNumber: { contains: search, mode: "insensitive" } } },
      ];
    }

            const [refunds, total] = await Promise.all([
              prisma.refundRequest.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: "desc" },
                include: {
                  order: {
                    select: {
                      id: true,
                      orderNumber: true,
                      totalAmount: true,
                      currency: true,
                      paymentMethodName: true,
                      paymentScreenshotUrl: true,
                      status: true,
                      createdAt: true,
                      items: true,
                    },
                  },
                  statusHistory: { orderBy: { createdAt: "asc" } },
                },
              }),
              prisma.refundRequest.count({ where }),
            ]);

            return NextResponse.json({
              success: true,
              refunds,
              pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
              },
            });
          } catch(error) {
            console.error("Failed to fetch admin refunds:", error);
            return NextResponse.json({ error: "Failed to load refund requests." }, { status: 500 });
          }
        }
