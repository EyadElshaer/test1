import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import prisma from "@/lib/prisma";
import { getUserSession } from "@/lib/userAuth";
import { hasAdminPermission, requireAdmin } from "@/lib/auth";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ filename: string }> }
) {
  try {
    const { filename } = await params;
    const url = new URL(req.url);
    const orderNumber = url.searchParams.get("orderNumber");

    if (!orderNumber) {
      return new NextResponse("Unauthorized: Order number is required.", { status: 401 });
    }

    const safeFilename = path.basename(filename);
      if (!/^proof_[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(safeFilename)) {
        return new NextResponse("Invalid filename format.", { status: 400 });
      }

      const order = await prisma.order.findUnique({
        where: { orderNumber },
      });

      if (!order || !order.paymentScreenshotUrl?.includes(safeFilename)) {
        return new NextResponse("Not found or unauthorized.", { status: 404 });
      }

      // Strictly verify ownership: Admin with orders/refunds/customers permission (and changed password) OR owning customer session
      const sessionUser = await getUserSession();
      const isOwnerUser = Boolean(sessionUser && order.userId && order.userId === sessionUser.id);

        let isAuthorizedAdmin = false;
        if (!isOwnerUser) {
          const adminAuth = await requireAdmin();
          if (adminAuth.authorized) {
            isAuthorizedAdmin =
              hasAdminPermission(adminAuth.admin, "orders") ||
              hasAdminPermission(adminAuth.admin, "refunds") ||
              hasAdminPermission(adminAuth.admin, "customers");
          }
        }

        if (!isAuthorizedAdmin && !isOwnerUser) {
          return new NextResponse("Unauthorized: You do not have permission to view this receipt.", { status: 403 });
        }

        // 1. Check database storage
        try {
          const dbFile = await prisma.uploadedFile.findUnique({
            where: { filename: safeFilename },
          });
          if (dbFile && dbFile.data) {
            return new NextResponse(new Uint8Array(dbFile.data), {
              headers: {
                "Content-Type": dbFile.mimeType || "image/jpeg",
                "Cache-Control": "private, no-cache, no-store, must-revalidate",
                "Pragma": "no-cache",
                "X-Content-Type-Options": "nosniff",
              },
            });
          }
        } catch (e) {
          console.warn("DB lookup error:", e);
        }

          // 2. Fallback to local storage on disk (wrapped in try/catch for serverless/Workers)
          try {
            const filePath = path.join(process.cwd(), "storage", "screenshots", safeFilename);
            if (fs.existsSync(filePath)) {
              const fileBuffer = fs.readFileSync(filePath);
              const ext = path.extname(safeFilename).toLowerCase();
              const contentType =
                ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";

              return new NextResponse(new Uint8Array(fileBuffer), {
                headers: {
                  "Content-Type": contentType,
                  "Cache-Control": "private, no-cache, no-store, must-revalidate",
                  "Pragma": "no-cache",
                  "X-Content-Type-Options": "nosniff",
                },
              });
            }
          } catch {
            // Ignore filesystem errors in read-only/Workers runtimes
          }

          return new NextResponse("Screenshot file not found.", { status: 404 });
        } catch (error) {
          console.error("Error serving customer screenshot:", error);
          return new NextResponse("Internal server error", { status: 500 });
        }
      }
