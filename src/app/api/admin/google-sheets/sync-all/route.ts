import { NextResponse } from "next/server";
import { requireAdmin, hasAdminPermission, logAdminAudit } from "@/lib/auth";
import { syncAllOrdersToGoogleSheets } from "@/lib/googleSheets";
import { getClientIp } from "@/lib/security";
import { checkRateLimit } from "@/lib/rateLimit";

  export async function POST(req: Request) {
    try {
      const auth = await requireAdmin();
      if (!auth.authorized) return auth.response;
      const admin = auth.admin;
      if (
        !hasAdminPermission(admin, "settings") &&
        !hasAdminPermission(admin, "orders")
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      const ip = getClientIp(req);
      const rate = checkRateLimit(`gs_sync_all_${admin.id}_${ip}`, 10, 5 * 60 * 1000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: `Too many sync requests. Please try again in ${rate.retryAfterSec}s.` },
          { status: 429 }
        );
      }

      const result = await syncAllOrdersToGoogleSheets();

      if (!result.success) {
        return NextResponse.json({ error: result.error || "Batch sync failed." }, { status: 400 });
      }

      await logAdminAudit(
        admin.id,
        "GOOGLE_SHEETS_SYNC",
          `Batch synced ${result.count} orders to Google Sheets.`,
        ip
      );

      return NextResponse.json({
        success: true,
        count: result.count,
        message: `Successfully synced ${result.count} orders to Google Sheets.`,
      });
    } catch (error) {
      console.error("Google Sheets sync-all route error:", error);
      return NextResponse.json({ error: "Failed to batch sync orders to Google Sheets." }, { status: 500 });
    }
  }
