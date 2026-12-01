import { NextResponse } from "next/server";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { getActiveLockouts, getClientIp, unblockIp } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireAdmin("security");
    if (!auth.authorized) return auth.response;

    const lockouts = getActiveLockouts();

    return NextResponse.json({
      success: true,
      activeLockouts: lockouts,
      totalLocked: lockouts.length,
      policy: {
        customerMaxFailedAttempts: 10,
        customerLockoutMinutes: 15,
        adminMaxFailedAttempts: 5,
        adminLockoutMinutes: 30,
      },
    });
  } catch (error) {
    console.error("Error fetching security status:", error);
    return NextResponse.json({ error: "Failed to retrieve security status." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdmin("security");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { action, ip } = body as { action?: unknown; ip?: unknown };

      if (action === "unblock") {
        if (typeof ip !== "string" || ip.trim().length < 3) {
          return NextResponse.json({ error: "Valid IP address or identifier is required." }, { status: 400 });
        }
        const cleanIp = ip.trim();
        const unblocked = unblockIp(cleanIp);
        await logAdminAudit(
          admin.id,
          "SECURITY_IP_UNBLOCKED",
            `Admin unblocked restricted IP or target: ${cleanIp}`,
          getClientIp(req)
        );

        return NextResponse.json({
          success: true,
          unblocked,
          message: unblocked ? `IP/Target ${cleanIp} was successfully unblocked.` : `No active lockout found for ${cleanIp}.`,
        });
      }

      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    } catch (error) {
      console.error("Error updating security state:", error);
      return NextResponse.json({ error: "Failed to update security state." }, { status: 500 });
    }
  }
